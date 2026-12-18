import { useState, useRef, useEffect } from 'react';
import { Navigate, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import AthleteSidebar from '../components/athlete/AthleteSidebar';
import AthleteBottomNav from '../components/athlete/AthleteBottomNav';
import AthleteMobileHeader from '../components/athlete/AthleteMobileHeader';
import NotificationPanel from '../components/common/NotificationPanel';
import PushNotificationBanner from '../components/common/PushNotificationBanner';
import { AppShell } from '../shared/ui';
import {
  FiSearch,
  FiUser,
  FiMessageSquare,
  FiLogOut,
} from 'react-icons/fi';

const menuItemClass = 'w-full flex items-center gap-2.5 px-4 py-2.5 text-sm text-ink-soft hover:bg-sunken hover:text-ink transition-colors';

const AthleteDashboardLayout = () => {
  const { user, loading, profile, profileLoaded, signOut, isIndependent } = useAuth();
  const navigate = useNavigate();
  const [searchQuery, setSearchQuery] = useState('');
  const [showUserMenu, setShowUserMenu] = useState(false);
  const userMenuRef = useRef(null);

  const displayName = profile?.first_name || user?.user_metadata?.first_name || 'Atleta';
  const displayLastName = profile?.last_name || user?.user_metadata?.last_name || '';

  // Close dropdowns on outside click
  useEffect(() => {
    const handleClick = (e) => {
      if (userMenuRef.current && !userMenuRef.current.contains(e.target)) {
        setShowUserMenu(false);
      }
    };
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, []);

  const handleSignOut = async () => {
    setShowUserMenu(false);
    try { await signOut(); } catch { /* ignore */ }
    localStorage.clear();
    window.location.href = '/login';
  };

  if (loading && !user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-paper">
        <div className="text-center" role="status">
          <div className="animate-spin rounded-full h-12 w-12 border-2 border-line border-t-accent mx-auto" aria-hidden="true"></div>
          <p className="mt-4 text-ink-soft">Cargando...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (profileLoaded && profile?.role === 'coach') {
    return <Navigate to="/" replace />;
  }

  // Desktop bar above the content card: search in the middle, account on the right.
  const topBar = (
    <div className="flex items-center gap-3">
      <div className="flex-1 flex justify-center">
        <label className="relative w-full max-w-sm h-12 rounded-panel bg-surface shadow-scene flex items-center px-4 gap-2">
          <FiSearch className="w-4 h-4 text-ink-muted shrink-0" aria-hidden />
          <span className="sr-only">Buscar</span>
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Buscar..."
            className="flex-1 bg-transparent text-sm text-ink placeholder:text-ink-muted focus:outline-none"
          />
        </label>
      </div>

      <div className="flex items-center gap-1 h-12 rounded-panel bg-surface shadow-scene px-2">
        <NotificationPanel accentColor="var(--color-accent)" isCoach={false} />

        <div ref={userMenuRef} className="relative">
          <button
            type="button"
            onClick={() => setShowUserMenu(!showUserMenu)}
            className="size-9 rounded-full bg-accent-strong text-on-accent flex items-center justify-center hover:bg-accent-hover transition-colors overflow-hidden"
            aria-label="Menú de usuario"
            aria-expanded={showUserMenu}
          >
            {profile?.profile_image ? (
              <img
                src={profile.profile_image}
                alt=""
                className="size-9 rounded-full object-cover"
              />
            ) : (
              <span className="text-xs font-semibold">
                {displayName[0]}{displayLastName[0] || 'A'}
              </span>
            )}
          </button>

          {showUserMenu && (
            <div className="absolute right-0 top-full mt-3 w-56 bg-raised rounded-nav shadow-overlay py-1.5 z-50 overflow-hidden">
              <div className="px-4 py-3 border-b border-line">
                <p className="text-sm font-semibold text-ink truncate">
                  {displayName} {displayLastName}
                </p>
                <p className="text-xs text-ink-muted mt-0.5">Atleta</p>
              </div>
              <button
                type="button"
                onClick={() => { navigate('/athlete/profile'); setShowUserMenu(false); }}
                className={menuItemClass}
              >
                <FiUser className="w-4 h-4" aria-hidden />
                <span>Mi Perfil</span>
              </button>
              {!isIndependent && (
                <button
                  type="button"
                  onClick={() => { navigate('/athlete/messages'); setShowUserMenu(false); }}
                  className={menuItemClass}
                >
                  <FiMessageSquare className="w-4 h-4" aria-hidden />
                  <span>Mis Mensajes</span>
                </button>
              )}
              <div className="border-t border-line my-1" />
              <button
                type="button"
                onClick={handleSignOut}
                className="w-full flex items-center gap-2.5 px-4 py-2.5 text-sm text-danger hover:bg-danger-surface transition-colors"
              >
                <FiLogOut className="w-4 h-4" aria-hidden />
                <span>Cerrar Sesión</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <AppShell
      rail={<AthleteSidebar />}
      bottomBar={<AthleteBottomNav />}
      mobileHeader={<AthleteMobileHeader />}
      topBar={topBar}
    >
      <PushNotificationBanner />
      <Outlet />
    </AppShell>
  );
};

export default AthleteDashboardLayout;
