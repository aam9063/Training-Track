import { Navigate, Outlet } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import AthleteSidebar from '../components/athlete/AthleteSidebar';
import AthleteBottomNav from '../components/athlete/AthleteBottomNav';
import { useI18n } from '../shared/i18n';
import { AppShell } from '../shared/ui';

/**
 * Guard for every `/athlete/*` route: loading screen while the session resolves,
 * `/login` without a session, `/` for coach accounts.
 */
export function AthleteGuard() {
  const { t } = useI18n();
  const { user, loading, profile, profileLoaded } = useAuth();

  if (loading && !user) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-mist">
        <div role="status" className="flex flex-col items-center gap-3">
          <span aria-hidden="true" className="size-8 animate-spin rounded-full border-2 border-line border-t-accent-strong" />
          <p className="text-sm text-ink-soft">{t('common.loading')}</p>
        </div>
      </div>
    );
  }

  if (!user) return <Navigate to="/login" replace />;
  if (profileLoaded && profile?.role === 'coach') return <Navigate to="/" replace />;

  return <Outlet />;
}

/** Athlete app frame: floating rail (desktop) and bottom tab bar (mobile); each screen owns its title. */
const AthleteDashboardLayout = () => (
  <AppShell rail={<AthleteSidebar />} bottomBar={<AthleteBottomNav />}>
    <Outlet />
  </AppShell>
);

export default AthleteDashboardLayout;
