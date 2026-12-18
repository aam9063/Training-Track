import { Link } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { useTheme } from '../../contexts/ThemeContext';
import { useNotifications } from '../../contexts/NotificationContext';
import {
  FiHome,
  FiCalendar,
  FiActivity,
  FiBarChart2,
  FiWatch,
  FiMessageSquare,
  FiSun,
  FiMoon,
  FiZap,
  FiClipboard,
  FiFlag,
  FiFileText,
  FiBookOpen,
  FiMessageCircle,
} from 'react-icons/fi';
import { AppRail, navTileClass } from '../../shared/ui';

/**
 * Desktop floating rail of the athlete app: logo on top, icon + short label
 * per item, active item on the accent tile, theme toggle at the bottom.
 */
const AthleteSidebar = () => {
  const { isIndependent } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const { unreadMessages } = useNotifications();

  const independentMenuItems = [
    { to: '/athlete/chat', icon: FiMessageCircle, label: 'Chat' },
    { to: '/athlete/dashboard', icon: FiHome, label: 'Inicio', end: true },
    { to: '/athlete/my-plan', icon: FiClipboard, label: 'Mi plan' },
    { to: '/athlete/calendar', icon: FiCalendar, label: 'Calendario' },
    { to: '/athlete/metrics', icon: FiBarChart2, label: 'Métricas' },
    { to: '/athlete/competitions', icon: FiFlag, label: 'Competiciones' },
    { to: '/athlete/library', icon: FiBookOpen, label: 'Biblioteca' },
    { to: '/athlete/analysis-history', icon: FiFileText, label: 'Análisis' },
    { to: '/athlete/devices', icon: FiWatch, label: 'Dispositivos' },
  ];

  const coachedMenuItems = [
    { to: '/athlete/chat', icon: FiMessageCircle, label: 'Chat' },
    { to: '/athlete/dashboard', icon: FiHome, label: 'Inicio', end: true },
    { to: '/athlete/training', icon: FiActivity, label: 'Entrenos' },
    { to: '/athlete/calendar', icon: FiCalendar, label: 'Calendario' },
    { to: '/athlete/metrics', icon: FiBarChart2, label: 'Métricas' },
    { to: '/athlete/my-reports', icon: FiZap, label: 'Informes IA' },
    { to: '/athlete/library', icon: FiBookOpen, label: 'Biblioteca' },
    { to: '/athlete/analysis-history', icon: FiFileText, label: 'Análisis' },
    { to: '/athlete/devices', icon: FiWatch, label: 'Dispositivos' },
    { to: '/athlete/messages', icon: FiMessageSquare, label: 'Mensajes', badge: unreadMessages },
  ];

  const isLight = theme === 'light';
  const ThemeIcon = isLight ? FiMoon : FiSun;

  return (
    <AppRail
      brand={
        <Link to="/athlete/dashboard" className="block rounded-control" aria-label="TrainingTrack, inicio">
          <img
            src={isLight ? '/img/logo-user.png' : '/img/logo-user-dark.png'}
            alt=""
            className="size-10 rounded-control object-contain"
          />
        </Link>
      }
      items={isIndependent ? independentMenuItems : coachedMenuItems}
      footer={
        <button type="button" onClick={toggleTheme} className={navTileClass(false, 'w-full px-1 py-2')}>
          <ThemeIcon className="size-5" aria-hidden />
          <span>{isLight ? 'Modo oscuro' : 'Modo claro'}</span>
        </button>
      }
    />
  );
};

export default AthleteSidebar;
