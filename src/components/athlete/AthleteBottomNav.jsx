import { FiHome, FiActivity, FiCalendar, FiBarChart2, FiMessageSquare, FiClipboard, FiMessageCircle } from 'react-icons/fi';
import { useNotifications } from '../../contexts/NotificationContext';
import { useAuth } from '../../contexts/AuthContext';
import { AppBottomBar } from '../../shared/ui';

const chatTab = { to: '/athlete/chat', icon: FiMessageCircle, label: 'Chat' };

const coachedTabs = [
  chatTab,
  { to: '/athlete/dashboard', icon: FiHome, label: 'Inicio', end: true },
  { to: '/athlete/training', icon: FiActivity, label: 'Entrenos' },
  { to: '/athlete/calendar', icon: FiCalendar, label: 'Calendario' },
  { to: '/athlete/metrics', icon: FiBarChart2, label: 'Métricas' },
  { to: '/athlete/messages', icon: FiMessageSquare, label: 'Mensajes' },
];

const independentTabs = [
  chatTab,
  { to: '/athlete/dashboard', icon: FiHome, label: 'Inicio', end: true },
  { to: '/athlete/my-plan', icon: FiClipboard, label: 'Mi plan' },
  { to: '/athlete/metrics', icon: FiBarChart2, label: 'Métricas' },
  { to: '/athlete/calendar', icon: FiCalendar, label: 'Calendario' },
];

/** Mobile floating bottom tab bar of the athlete app (icon + label, accent tile when active). */
const AthleteBottomNav = () => {
  const { unreadMessages } = useNotifications();
  const { isIndependent } = useAuth();

  const tabs = isIndependent
    ? independentTabs
    : coachedTabs.map((tab) => (tab.to === '/athlete/messages' ? { ...tab, badge: unreadMessages } : tab));

  return <AppBottomBar items={tabs} />;
};

export default AthleteBottomNav;
