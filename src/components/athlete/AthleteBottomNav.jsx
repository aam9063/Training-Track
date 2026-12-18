import { FiHome, FiActivity, FiCalendar, FiBarChart2, FiMessageSquare, FiClipboard, FiZap } from 'react-icons/fi';
import { useNotifications } from '../../contexts/NotificationContext';
import { useAuth } from '../../contexts/AuthContext';
import { AppBottomBar } from '../../shared/ui';

const coachedTabs = [
  { to: '/athlete/dashboard', icon: FiHome, label: 'Inicio', end: true },
  { to: '/athlete/training', icon: FiActivity, label: 'Entrenos' },
  { to: '/athlete/calendar', icon: FiCalendar, label: 'Calendario' },
  { to: '/athlete/metrics', icon: FiBarChart2, label: 'Métricas' },
  { to: '/athlete/messages', icon: FiMessageSquare, label: 'Mensajes' },
];

const independentTabs = [
  { to: '/athlete/dashboard', icon: FiHome, label: 'Inicio', end: true },
  { to: '/athlete/my-plan', icon: FiClipboard, label: 'Mi plan' },
  { to: '/athlete/metrics', icon: FiBarChart2, label: 'Métricas' },
  { to: '/athlete/ai-assistant', icon: FiZap, label: 'Hermes IA' },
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
