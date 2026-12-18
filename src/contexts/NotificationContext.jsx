import { createContext, useContext, useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { supabase } from '../lib/supabase';
import { useAuth } from './AuthContext';
import { showInfo } from '../lib/toast';
import {
  isStandaloneMode,
  isPushSupported,
  getPermissionState,
  hasActiveSubscription,
  subscribeToPush,
  ensureSubscriptionForUser,
} from '../lib/pushNotifications';

const NotificationContext = createContext(undefined);

export function NotificationProvider({ children }) {
  const { user, profile } = useAuth();
  const userId = user?.id;
  const [unreadMessages, setUnreadMessages] = useState(0);
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [activeConversationPartnerId, setActiveConversationPartnerId] = useState(null);
  const activePartnerRef = useRef(null);

  // Push notification state: 'loading' | 'not-standalone' | 'unsupported' | 'prompt' | 'subscribed' | 'denied'
  const [pushState, setPushState] = useState('loading');

  // ─── Unread messages ───────────────────────────────────────────────────────
  const fetchUnreadCount = useCallback(async () => {
    if (!userId) return;
    try {
      const { count, error } = await supabase
        .from('chat_messages')
        .select('*', { count: 'exact', head: true })
        .eq('receiver_id', userId)
        .eq('read', false);
      if (!error) setUnreadMessages(count || 0);
    } catch (err) {
      console.error('Error fetching unread count:', err);
    }
  }, [userId]);

  // eslint-disable-next-line react-hooks/set-state-in-effect -- initial fetch; moves to TanStack Query in T16
  useEffect(() => { fetchUnreadCount(); }, [fetchUnreadCount]);

  // ─── Unread notifications ──────────────────────────────────────────────────
  const fetchUnreadNotifications = useCallback(async () => {
    if (!userId) return;
    try {
      const { count, error } = await supabase
        .from('notifications')
        .select('*', { count: 'exact', head: true })
        .eq('user_id', userId)
        .is('read_at', null);
      if (!error) setUnreadNotifications(count || 0);
    } catch (err) {
      console.error('Error fetching unread notifications:', err);
    }
  }, [userId]);

  // eslint-disable-next-line react-hooks/set-state-in-effect -- initial fetch; moves to TanStack Query in T16
  useEffect(() => { fetchUnreadNotifications(); }, [fetchUnreadNotifications]);

  // Mark all notifications as read
  const markNotificationsRead = useCallback(async () => {
    if (!userId || unreadNotifications === 0) return;
    setUnreadNotifications(0); // optimistic
    await supabase
      .from('notifications')
      .update({ read_at: new Date().toISOString() })
      .eq('user_id', userId)
      .is('read_at', null);
  }, [userId, unreadNotifications]);

  // ─── Keep ref in sync ─────────────────────────────────────────────────────
  useEffect(() => {
    activePartnerRef.current = activeConversationPartnerId;
  }, [activeConversationPartnerId]);

  // ─── Realtime subscriptions ───────────────────────────────────────────────
  useEffect(() => {
    if (!userId) return;

    const channels = [];

    // New chat messages
    const msgChannel = supabase
      .channel('global-chat-notifications')
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'chat_messages', filter: `receiver_id=eq.${userId}` },
        async (payload) => {
          const senderId = payload.new.sender_id;
          if (activePartnerRef.current === senderId) return;
          setUnreadMessages((prev) => prev + 1);
          const { data: sender } = await supabase
            .from('users')
            .select('first_name, last_name')
            .eq('id', senderId)
            .single();
          const name = sender
            ? `${sender.first_name || ''} ${sender.last_name || ''}`.trim()
            : 'alguien';
          showInfo(`Nuevo mensaje de ${name}`);
        }
      )
      .subscribe();
    channels.push(msgChannel);

    // New notifications (in-app)
    const notifChannel = supabase
      .channel('global-notifications')
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${userId}` },
        (payload) => {
          setUnreadNotifications((prev) => prev + 1);
          showInfo(payload.new.title);
        }
      )
      .subscribe();
    channels.push(notifChannel);

    // Training sessions — only for athletes (kept for legacy toast behaviour)
    if (profile?.role === 'athlete') {
      const trainingChannel = supabase
        .channel('athlete-new-training')
        .on(
          'postgres_changes',
          { event: 'INSERT', schema: 'public', table: 'training_sessions', filter: `athlete_id=eq.${userId}` },
          () => {} // notification now handled via notifications table trigger
        )
        .subscribe();
      channels.push(trainingChannel);
    }

    return () => { channels.forEach((ch) => supabase.removeChannel(ch)); };
  }, [userId, profile?.role]);

  // ─── Push notification state ──────────────────────────────────────────────
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- push state reset on logout; rebuilt in T16
    if (!userId) { setPushState('loading'); return; }
    (async () => {
      if (!isStandaloneMode()) { setPushState('not-standalone'); return; }
      if (!isPushSupported()) { setPushState('unsupported'); return; }
      const permission = getPermissionState();
      if (permission === 'denied') { setPushState('denied'); return; }
      if (permission === 'granted') {
        const active = await hasActiveSubscription();
        if (active) {
          await ensureSubscriptionForUser(userId);
          setPushState('subscribed');
        } else {
          setPushState('prompt');
        }
        return;
      }
      setPushState('prompt');
    })();
  }, [userId]);

  const requestPushPermission = useCallback(async () => {
    if (!userId) return;
    const success = await subscribeToPush(userId);
    setPushState(success ? 'subscribed' : 'denied');
  }, [userId]);

  const decrementUnread = useCallback((count = 1) => {
    setUnreadMessages((prev) => Math.max(0, prev - count));
  }, []);

  const refreshUnreadCount = useCallback(() => { fetchUnreadCount(); }, [fetchUnreadCount]);

  const value = useMemo(
    () => ({
      unreadMessages,
      decrementUnread,
      refreshUnreadCount,
      setActiveConversationPartnerId,
      pushState,
      requestPushPermission,
      unreadNotifications,
      markNotificationsRead,
    }),
    [unreadMessages, decrementUnread, refreshUnreadCount, pushState, requestPushPermission, unreadNotifications, markNotificationsRead]
  );

  return (
    <NotificationContext.Provider value={value}>
      {children}
    </NotificationContext.Provider>
  );
}

export function useNotifications() {
  const context = useContext(NotificationContext);
  if (context === undefined) {
    throw new Error('useNotifications must be used within a NotificationProvider');
  }
  return context;
}
