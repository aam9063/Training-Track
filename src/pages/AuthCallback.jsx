import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';
import { postAuthPath } from '../features/auth';
import { useI18n } from '../shared/i18n';

export default function AuthCallback() {
  const navigate = useNavigate();
  const { t } = useI18n();
  const { profileLoaded, user, profile, refreshProfile } = useAuth();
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
    navigate(postAuthPath(profile?.athlete?.onboarding_completed), { replace: true });
  }, [hydrationDone, profileLoaded, user, profile, navigate]);

  return (
    <main className="flex min-h-dvh items-center justify-center bg-mist px-4 text-ink">
      {error ? (
        <div role="alert" className="flex w-full max-w-md flex-col gap-2 rounded-panel bg-paper p-6 text-center shadow-scene">
          <p className="text-lg font-bold">{t('auth.callbackErrorTitle')}</p>
          <p className="text-sm text-ink-soft">{error}</p>
          <p className="text-sm text-ink-muted">{t('auth.callbackRedirect')}</p>
        </div>
      ) : (
        <div role="status" className="flex flex-col items-center gap-3">
          <span aria-hidden="true" className="size-8 animate-spin rounded-full border-2 border-line border-t-accent-strong" />
          <p className="text-sm text-ink-soft">{t('auth.callbackLoading')}</p>
        </div>
      )}
    </main>
  );
}
