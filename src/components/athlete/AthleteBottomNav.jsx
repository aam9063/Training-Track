import { FiCalendar, FiMessageCircle, FiUser } from 'react-icons/fi';
import { useI18n } from '../../shared/i18n';
import { AppBottomBar } from '../../shared/ui';

/** Chat, Calendario, Perfil: the same three tabs as the desktop rail (AthleteSidebar). */
function useAthleteTabs() {
  const { t } = useI18n();
  return [
    { to: '/athlete/chat', icon: FiMessageCircle, label: t('nav.chat') },
    { to: '/athlete/calendar', icon: FiCalendar, label: t('nav.calendar') },
    { to: '/athlete/profile', icon: FiUser, label: t('nav.profile') },
  ];
}

/** Mobile floating bottom tab bar of the athlete app. */
const AthleteBottomNav = () => {
  const { t } = useI18n();
  return <AppBottomBar items={useAthleteTabs()} label={t('nav.label')} />;
};

export default AthleteBottomNav;
