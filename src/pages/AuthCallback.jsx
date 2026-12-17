import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';

export default function AuthCallback() {
  const navigate = useNavigate();
  const { profileLoaded, user, refreshProfile } = useAuth();
  const [error, setError] = useState(null);
  const hasHandledRef = useRef(false);
  const hydrationDoneRef = useRef(false);
  const [hydrationDone, setHydrationDone] = useState(false);

  useEffect(() => {
    let cancelled = false;

    const hydrateOAuthUser = async () => {
      try {
        const { data: { session }, error: sessionError } = await supabase.auth.getSession();
        if (sessionError) throw sessionError;

        if (!session) {
          await new Promise((r) => setTimeout(r, 1000));
          const { data: { session: retrySession } } = await supabase.auth.getSession();
          if (!retrySession) {
            if (!cancelled) navigate('/login');
            return;
          }
          await applyStoredMetadata(retrySession);
          return;
        }

        await applyStoredMetadata(session);
      } catch (err) {
        if (cancelled) return;
        setError(err.message || 'Error procesando el inicio de sesión');
        setTimeout(() => navigate('/login'), 3000);
      } finally {
        if (!cancelled) {
          hydrationDoneRef.current = true;
          setHydrationDone(true);
        }
      }
    };

    const applyStoredMetadata = async (session) => {
      const sessionUser = session.user;

      const storedMeta = localStorage.getItem('google_oauth_metadata');
      localStorage.removeItem('google_oauth_metadata');

      if (storedMeta) {
        const meta = JSON.parse(storedMeta);
        const fullName = sessionUser.user_metadata?.full_name || sessionUser.user_metadata?.name || '';
        const [firstName, ...lastParts] = fullName.split(' ');
        const lastName = lastParts.join(' ');

        await supabase.auth.updateUser({
          data: {
            role: 'athlete',
            first_name: firstName || 'Usuario',
            last_name: lastName || '',
            auth_provider: 'google',
            is_independent: true,
          },
        });

        const { data: existingUser } = await supabase
          .from('users')
          .select('id')
          .eq('id', sessionUser.id)
          .maybeSingle();

        if (existingUser) {
          const { error: updateError } = await supabase
            .from('users')
            .update({
              first_name: firstName || 'Usuario',
              last_name: lastName || '',
              auth_provider: 'google',
            })
            .eq('id', sessionUser.id);
          if (updateError) throw updateError;

          const { error: athErr } = await supabase
            .from('athletes')
            .upsert({ id: sessionUser.id }, { onConflict: 'id', ignoreDuplicates: true });
          if (athErr) throw athErr;
        }
      } else {
        const { error: provErr } = await supabase
          .from('users')
          .update({ auth_provider: 'google' })
          .eq('id', sessionUser.id)
          .is('auth_provider', null);
        if (provErr) throw provErr;
      }

      await refreshProfile();
    };

    hydrateOAuthUser();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!hydrationDoneRef.current) return;
    if (!profileLoaded || !user || hasHandledRef.current) return;
    hasHandledRef.current = true;
    navigate('/athlete/dashboard', { replace: true });
  }, [hydrationDone, profileLoaded, user, navigate]);

  if (error) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50 dark:bg-[#0A0A0A]">
        <div className="text-center">
          <p className="text-red-500 mb-2">Error al procesar el inicio de sesión</p>
          <p className="text-sm text-gray-500">{error}</p>
          <p className="text-sm text-gray-400 mt-2">Redirigiendo al login...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 dark:bg-[#0A0A0A]">
      <div className="flex flex-col items-center gap-3">
        <div className="w-8 h-8 border-3 border-blue-600 border-t-transparent rounded-full animate-spin" />
        <p className="text-sm text-gray-500 dark:text-gray-400">Completando tu registro...</p>
      </div>
    </div>
  );
}
