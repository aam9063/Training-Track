import { lazy, Suspense } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { Toaster } from 'sileo';
import { useAuth, AuthProvider } from './contexts/AuthContext';
import { ThemeProvider } from './contexts/ThemeContext';
import AthleteDashboardLayout, { AthleteGuard } from './layouts/AthleteDashboardLayout';
import InstallPrompt from './features/pwa';
import { LocaleProvider, useI18n } from './shared/i18n';
import './index.css';

// Public pages
const Landing = lazy(() => import('./features/landing'));
const Login = lazy(() => import('./pages/Login'));
const Register = lazy(() => import('./pages/Register'));
const ForgotPassword = lazy(() => import('./pages/ForgotPassword'));
const ResetPassword = lazy(() => import('./pages/ResetPassword'));
const AuthCallback = lazy(() => import('./pages/AuthCallback'));
const PrivacyPolicy = lazy(() => import('./pages/PrivacyPolicy'));
const TermsConditions = lazy(() => import('./pages/TermsConditions'));
const Blog = lazy(() => import('./pages/blog/Blog'));
const BlogPost = lazy(() => import('./pages/blog/BlogPost'));
const NotFound = lazy(() => import('./pages/NotFound'));

// Athlete app
const Onboarding = lazy(() => import('./features/onboarding'));
const ChatTab = lazy(() => import('./features/chat'));
const CalendarTab = lazy(() => import('./features/calendar'));
const ActivityTab = lazy(() => import('./features/activity'));
const ProfileTab = lazy(() => import('./features/profile'));

// Paths of the pre-pivot athlete app, kept as redirects to the tab that replaces them.
const LEGACY_ATHLETE_REDIRECTS = [
  ['dashboard', 'calendar'],
  ['training', 'calendar'],
  ['metrics', 'calendar'],
  ['my-reports', 'calendar'],
  ['analysis-history', 'calendar'],
  ['my-plan', 'calendar'],
  ['my-plan/activity/:activityId', 'calendar'],
  ['competitions', 'calendar'],
  ['devices', 'profile'],
  ['messages', 'chat'],
  ['gym-files', 'chat'],
  ['library', 'chat'],
  ['ai-assistant', 'chat'],
];

// Locale for the app: saved choice, else the athlete profile (athletes.locale), else Spanish.
const LocaleFromProfile = ({ children }) => {
  const { profile } = useAuth();
  return <LocaleProvider profileLocale={profile?.athlete?.locale}>{children}</LocaleProvider>;
};

const PageLoader = () => {
  const { t } = useI18n();
  return (
    <div className="flex min-h-dvh items-center justify-center bg-mist">
      <div role="status" className="flex flex-col items-center gap-3">
        <span aria-hidden="true" className="size-8 animate-spin rounded-full border-2 border-line border-t-accent-strong" />
        <p className="text-sm text-ink-soft">{t('common.loading')}</p>
      </div>
    </div>
  );
};

function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <LocaleFromProfile>
          <Router>
            <InstallPrompt />
            <Suspense fallback={<PageLoader />}>
              <Routes>
                <Route path="/" element={<Landing />} />
                <Route path="/login" element={<Login />} />
                <Route path="/register" element={<Register />} />
                <Route path="/forgot-password" element={<ForgotPassword />} />
                <Route path="/reset-password" element={<ResetPassword />} />
                <Route path="/auth/callback" element={<AuthCallback />} />
                <Route path="/privacidad" element={<PrivacyPolicy />} />
                <Route path="/terminos-y-condiciones" element={<TermsConditions />} />
                <Route path="/blog" element={<Blog />} />
                <Route path="/blog/:slug" element={<BlogPost />} />

                <Route path="/athlete" element={<AthleteGuard />}>
                  <Route path="welcome" element={<Onboarding />} />
                  <Route element={<AthleteDashboardLayout />}>
                    <Route index element={<Navigate to="/athlete/calendar" replace />} />
                    <Route path="chat" element={<ChatTab />} />
                    <Route path="calendar" element={<CalendarTab />} />
                    <Route path="activity/:activityId" element={<ActivityTab />} />
                    <Route path="profile" element={<ProfileTab />} />
                    {LEGACY_ATHLETE_REDIRECTS.map(([from, to]) => (
                      <Route key={from} path={from} element={<Navigate to={`/athlete/${to}`} replace />} />
                    ))}
                  </Route>
                </Route>

                <Route path="*" element={<NotFound />} />
              </Routes>
            </Suspense>
          </Router>
        </LocaleFromProfile>
        {/* Mobile: bottom-center above the tab bar */}
        <div className="lg:hidden">
          <Toaster position="bottom-center" offset={96} />
        </div>
        {/* Desktop: bottom-right */}
        <div className="hidden lg:block">
          <Toaster position="bottom-right" />
        </div>
      </AuthProvider>
    </ThemeProvider>
  );
}

export default App;
