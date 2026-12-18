import { useState, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { FiUser, FiMessageSquare, FiLogOut, FiSun, FiMoon } from 'react-icons/fi';
import { useAuth } from '../../contexts/AuthContext';
import { useTheme } from '../../contexts/ThemeContext';
import NotificationPanel from '../common/NotificationPanel';

const menuItemClass = 'w-full flex items-center gap-2.5 px-4 py-2.5 text-sm text-ink-soft hover:bg-sunken hover:text-ink transition-colors';

/** Mobile floating header: logo, notifications and the account menu. */
const AthleteMobileHeader = () => {
  const { user, profile, signOut, isIndependent } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const [showUserMenu, setShowUserMenu] = useState(false);
  const menuRef = useRef(null);

  const displayName = profile?.first_name || user?.user_metadata?.first_name || '';
  const displayLastName = profile?.last_name || user?.user_metadata?.last_name || '';
  const initials = [
    (profile?.first_name || user?.user_metadata?.first_name || '')[0] || '',
    (profile?.last_name || user?.user_metadata?.last_name || '')[0] || '',
  ].join('').toUpperCase() || 'AT';

  const handleSignOut = () => {
    setShowUserMenu(false);
    signOut().catch(() => {});
    localStorage.clear();
    window.location.href = '/login';
  };

  return (
    <header className="lg:hidden fixed top-[calc(10px+env(safe-area-inset-top))] inset-x-[14px] z-30 h-16 rounded-panel bg-surface shadow-scene pl-3 pr-2 flex items-center justify-between">
      {/* Logo */}
      <button type="button" onClick={() => navigate('/athlete/dashboard')} className="flex items-center gap-2 rounded-control">
        <img src={theme === 'dark' ? '/img/logo-user-dark.png' : '/img/logo-user.png'} alt="" className="h-9 w-auto rounded-control" />
        <span className="text-xl font-bold tracking-tight text-ink">
          Training<span className="text-accent-strong">Track</span>
        </span>
      </button>

      <div className="flex items-center gap-2">
        <NotificationPanel accentColor="var(--color-accent)" isCoach={false} />

        {/* Avatar + account menu */}
        <div className="relative" ref={menuRef}>
          <button
            type="button"
            onClick={() => setShowUserMenu(v => !v)}
            aria-label="Menú de usuario"
            aria-expanded={showUserMenu}
            className="size-11 rounded-full flex items-center justify-center text-sm font-semibold overflow-hidden shrink-0 bg-accent-strong text-on-accent"
          >
            {profile?.profile_image
              ? <img src={profile.profile_image} alt="" className="w-full h-full object-cover" />
              : initials
            }
          </button>

          <AnimatePresence>
            {showUserMenu && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setShowUserMenu(false)} />
                <motion.div
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.15, ease: [0.16, 1, 0.3, 1] }}
                  className="absolute right-0 top-14 w-56 bg-raised rounded-nav shadow-overlay py-1.5 z-50 overflow-hidden"
                >
                  <div className="px-4 py-2.5 border-b border-line">
                    <p className="text-sm font-semibold text-ink truncate">
                      {displayName} {displayLastName}
                    </p>
                    <p className="text-xs text-ink-muted mt-0.5">Atleta</p>
                  </div>

                  <button type="button" onClick={() => { navigate('/athlete/profile'); setShowUserMenu(false); }} className={menuItemClass}>
                    <FiUser className="w-4 h-4" aria-hidden /> Mi Perfil
                  </button>
                  {!isIndependent && (
                    <button type="button" onClick={() => { navigate('/athlete/messages'); setShowUserMenu(false); }} className={menuItemClass}>
                      <FiMessageSquare className="w-4 h-4" aria-hidden /> Mis Mensajes
                    </button>
                  )}

                  <div className="border-t border-line my-1" />
                  <button type="button" onClick={toggleTheme} className={menuItemClass}>
                    {theme === 'light'
                      ? <FiMoon className="w-4 h-4" aria-hidden />
                      : <FiSun className="w-4 h-4 text-accent" aria-hidden />
                    }
                    {theme === 'light' ? 'Modo oscuro' : 'Modo claro'}
                  </button>

                  <div className="border-t border-line my-1" />
                  <button
                    type="button"
                    onClick={handleSignOut}
                    className="w-full flex items-center gap-2.5 px-4 py-2.5 text-sm text-danger hover:bg-danger-surface transition-colors"
                  >
                    <FiLogOut className="w-4 h-4" aria-hidden /> Cerrar Sesión
                  </button>
                </motion.div>
              </>
            )}
          </AnimatePresence>
        </div>
      </div>
    </header>
  );
};

export default AthleteMobileHeader;
