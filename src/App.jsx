import { lazy, Suspense } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { useAuth } from './contexts/AuthContext';
import { ThemeProvider } from './contexts/ThemeContext';
import { AuthProvider } from './contexts/AuthContext';
import { NotificationProvider } from './contexts/NotificationContext';
import { Toaster } from 'sileo';
import AthleteDashboardLayout from './layouts/AthleteDashboardLayout';
import PWAInstallPrompt from './components/common/PWAInstallPrompt';
import { LocaleProvider } from './shared/i18n';
import './index.css';

// Lazy-loaded pages for code splitting
const Landing = lazy(() => import('./pages/Landing'));
const Login = lazy(() => import('./pages/Login'));
const Register = lazy(() => import('./pages/Register'));
const ForgotPassword = lazy(() => import('./pages/ForgotPassword'));
const ResetPassword = lazy(() => import('./pages/ResetPassword'));
const NotFound = lazy(() => import('./pages/NotFound'));
const UseCases = lazy(() => import('./pages/UseCases'));
const PrivacyPolicy = lazy(() => import('./pages/PrivacyPolicy'));
const Blog = lazy(() => import('./pages/blog/Blog'));
const BlogPost = lazy(() => import('./pages/blog/BlogPost'));
const AuthCallback = lazy(() => import('./pages/AuthCallback'));
const TermsConditions = lazy(() => import('./pages/TermsConditions'));



// Athlete pages
const Profile = lazy(() => import('./pages/athlete/Profile'));
const AthleteDashboard = lazy(() => import('./pages/athlete/Dashboard'));
const Training = lazy(() => import('./pages/athlete/Training'));
const AthleteCalendar = lazy(() => import('./pages/athlete/AthleteCalendar'));
const AthleteMetrics = lazy(() => import('./pages/athlete/Metrics'));
const Devices = lazy(() => import('./pages/athlete/Devices'));
const AthleteMessages = lazy(() => import('./pages/athlete/Messages'));
const GymFiles = lazy(() => import('./pages/athlete/GymFiles'));
const AthleteLibrary = lazy(() => import('./pages/athlete/AthleteLibrary'));
const MyReports = lazy(() => import('./pages/athlete/MyReports'));
const AnalysisHistory = lazy(() => import('./pages/athlete/AnalysisHistory'));
const ActivityDetailPage = lazy(() => import('./pages/athlete/ActivityDetailPage'));
const IndependentActivityDetailPage = lazy(() => import('./pages/athlete/IndependentActivityDetailPage'));

// Independent athlete pages
const MyPlan = lazy(() => import('./pages/athlete/MyPlan'));
const Competitions = lazy(() => import('./pages/athlete/Competitions'));

// Rebuilt tabs (src/features)
const ChatTab = lazy(() => import('./features/chat'));

// Guard: only renders children when isIndependent is true, else redirects to dashboard.
// IMPORTANT: wait for profileLoaded before deciding — otherwise on F5 / tab return
// the profile is momentarily null and isIndependent evaluates to false, causing
// a redirect away from the current route.
const IndependentRoute = ({ children }) => {
  const { isIndependent, loading, profileLoaded, profile } = useAuth();
  if (loading) return null;
  // Still hydrating the profile — render children (child routes can show their
  // own loading state) instead of redirecting away.
  if (!profileLoaded && !profile) return children;
  return isIndependent ? children : <Navigate to="/athlete/dashboard" replace />;
};

// Locale for the app: saved choice, else the athlete profile (athletes.locale), else Spanish.
const LocaleFromProfile = ({ children }) => {
  const { profile } = useAuth();
  return <LocaleProvider profileLocale={profile?.athlete?.locale}>{children}</LocaleProvider>;
};

// Loading fallback
const PageLoader = () => (
  <div className="flex items-center justify-center min-h-screen bg-gray-50 dark:bg-[#0A0A0A]">
    <div className="flex flex-col items-center gap-3">
      <div className="w-8 h-8 border-3 border-blue-600 border-t-transparent rounded-full animate-spin" />
      <p className="text-sm text-gray-500 dark:text-gray-400">Cargando...</p>
    </div>
  </div>
);

function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <NotificationProvider>
          <LocaleFromProfile>
            <Router>
              <PWAInstallPrompt />
              <Suspense fallback={<PageLoader />}>
                <Routes>
                  {/* Public Routes */}
                  <Route path="/" element={<Landing />} />
                  <Route path="/login" element={<Login />} />
                  <Route path="/register" element={<Register />} />
                  <Route path="/forgot-password" element={<ForgotPassword />} />
                  <Route path="/reset-password" element={<ResetPassword />} />
                  <Route path="/casos-de-uso" element={<UseCases />} />
                  <Route path="/privacidad" element={<PrivacyPolicy />} />
                  <Route path="/terminos-y-condiciones" element={<TermsConditions />} />
                  <Route path="/blog" element={<Blog />} />
                  <Route path="/blog/:slug" element={<BlogPost />} />
                  <Route path="/auth/callback" element={<AuthCallback />} />

                  {/* Protected Athlete Dashboard Routes */}
                  <Route path="/athlete" element={<AthleteDashboardLayout />}>
                    <Route path="chat" element={<ChatTab />} />
                    <Route path="dashboard" element={<AthleteDashboard />} />
                    <Route path="training" element={<Training />} />
                    <Route path="calendar" element={<AthleteCalendar />} />
                    <Route path="metrics" element={<AthleteMetrics />} />
                    <Route path="devices" element={<Devices />} />
                    <Route path="messages" element={<AthleteMessages />} />
                    <Route path="gym-files" element={<GymFiles />} />
                    <Route path="library" element={<AthleteLibrary />} />
                    <Route path="my-reports" element={<MyReports />} />
                    <Route path="analysis-history" element={<AnalysisHistory />} />
                    <Route path="profile" element={<Profile />} />
                    <Route path="activity/:activityId" element={<ActivityDetailPage />} />
                    {/* Independent athlete routes */}
                    <Route path="my-plan" element={<IndependentRoute><MyPlan /></IndependentRoute>} />
                    <Route path="my-plan/activity/:activityId" element={<IndependentRoute><IndependentActivityDetailPage /></IndependentRoute>} />
                    <Route path="competitions" element={<IndependentRoute><Competitions /></IndependentRoute>} />
                    <Route path="ai-assistant" element={<Navigate to="/athlete/chat" replace />} />
                  </Route>

                  {/* 404 */}
                  <Route path="*" element={<NotFound />} />
                </Routes>
              </Suspense>
            </Router>
          </LocaleFromProfile>
          {/* Mobile: bottom-center por encima del bottom nav */}
          <div className="lg:hidden">
            <Toaster position="bottom-center" offset={90} />
          </div>
          {/* Desktop: bottom-right */}
          <div className="hidden lg:block">
            <Toaster position="bottom-right" />
          </div>
        </NotificationProvider>
      </AuthProvider>
    </ThemeProvider>
  );
}

export default App;
