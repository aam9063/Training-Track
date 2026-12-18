import { Link } from 'react-router-dom';
import { FiCalendar, FiMessageCircle, FiMoon, FiSun, FiUser } from 'react-icons/fi';
import { useTheme } from '../../contexts/ThemeContext';
import { useI18n } from '../../shared/i18n';
import { AppRail, BrandMark, navTileClass } from '../../shared/ui';

/**
 * Desktop floating rail of the athlete app: green logo tile on top, Chat / Calendario / Perfil,
 * moon/sun theme toggle pinned at the bottom.
 */
const AthleteSidebar = () => {
  const { t } = useI18n();
  const { theme, toggleTheme } = useTheme();
  const tabs = [
    { to: '/athlete/chat', icon: FiMessageCircle, label: t('nav.chat') },
    { to: '/athlete/calendar', icon: FiCalendar, label: t('nav.calendar') },
    { to: '/athlete/profile', icon: FiUser, label: t('nav.profile') },
  ];
  const isLight = theme === 'light';
  const ThemeIcon = isLight ? FiMoon : FiSun;
  const themeLabel = isLight ? t('nav.themeDark') : t('nav.themeLight');

  return (
    <AppRail
      label={t('nav.label')}
      brand={
        <Link to="/athlete/calendar" className="block rounded-control" aria-label={t('nav.home')}>
          <BrandMark className="size-11" />
        </Link>
      }
      items={tabs}
      footer={
        <button type="button" onClick={toggleTheme} aria-label={themeLabel} title={themeLabel} className={navTileClass(false, 'size-12 justify-center')}>
          <ThemeIcon className="size-5" aria-hidden />
        </button>
      }
    />
  );
};

export default AthleteSidebar;
