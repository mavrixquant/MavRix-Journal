import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes, useParams } from 'react-router-dom';

import AppLayout from '@/app/layout/AppLayout';
import { RequireAuth, RequireVerified, RequireGuest, RequireTwoFactor } from './guards';
import { useAuth } from '@/app/providers/AuthProvider';
import { useSettings } from '@/app/layout/Settings/SettingsProvider';
import { RequireAdmin, RequireSuperadmin } from '@/features/admin/guards';
import PageAccessGate from './PageAccessGate';
import { BootLoader } from '@/shared/ui/boot-loader';
import { useSystemStatus } from '@/shared/api/systemStatus';

const LandingPage = lazy(() => import('@/features/landing/LandingPage'));
// FIXED 2026-11-15 — full-page maintenance screen.
const MaintenancePage = lazy(() => import('@/features/maintenance/MaintenancePage'));

// FIXED 2026-11-26 — guard to prevent admins from accessing /maintenance.
// During maintenance mode, admins should go to /admin to manage it.
function MaintenanceGuard({ children }) {
  const { user, loading } = useAuth();
  const { data: status, isLoading: statusLoading, isError } = useSystemStatus();

  // Wait for both auth and status to be ready (same pattern as other guards)
  if (loading || statusLoading) return <BootLoader label="Checking access" />;

  const statusKnown = !isError && status && typeof status === 'object';
  const maintenanceOn = statusKnown
    ? typeof status.siteMaintenanceActiveForUser === 'boolean'
      ? status.siteMaintenanceActiveForUser
      : !!status.maintenanceMode
    : true;

  if (maintenanceOn && (user?.role === 'admin' || user?.role === 'superadmin')) {
    return <Navigate to="/admin" replace />;
  }

  return children;
}

const Login = lazy(() => import('@/features/auth/pages/LoginPage'));
const Signup = lazy(() => import('@/features/auth/pages/SignupPage'));
const VerifyEmail = lazy(() => import('@/features/auth/pages/VerifyEmailPage'));
const SetUsername = lazy(() => import('@/features/auth/pages/SetUsernamePage'));
const ForgotPassword = lazy(() => import('@/features/auth/pages/ForgotPasswordPage'));
const TwoFactorVerifyPage = lazy(() => import('@/features/auth/pages/TwoFactorVerifyPage'));

const DashboardPage = lazy(() => import('@/features/journal/dashboard/DashboardPage'));
const AnalysePage = lazy(() => import('@/features/journal/analyse/AnalysePage'));
const MonteCarloPage = lazy(() => import('@/features/journal/monte-carlo/MonteCarloPage'));
const TradeLogsPage = lazy(() => import('@/features/journal/trade-logs/TradeLogsPage'));
const NotebookPage = lazy(() => import('@/features/journal/notebook/NotebookPage'));
const EconomicCalendarPage = lazy(() =>
  import('@/features/journal/economic-calendar/EconomicCalendarPage')
);
const PublicReportCardPage = lazy(() =>
  import('@/features/reports/PublicReportCardPage')
);

const SessionListPage = lazy(() => import('@/features/backtester/list/SessionListPage'));
const BacktesterDashboardPage = lazy(() =>
  import('@/features/backtester/dashboard/BacktesterDashboardPage')
);
const ReplayChartPage = lazy(() => import('@/features/backtester/replay/ReplayChartPage'));
const MarketChartPage = lazy(() => import('@/features/charts/MarketChartPage'));

const AccountsPage = lazy(() => import('@/features/manage/accounts/AccountsPage'));
const StrategiesPage = lazy(() => import('@/features/manage/strategies/StrategiesPage'));
const StrategyDetailPage = lazy(() => import('@/features/manage/strategies/StrategyDetailPage'));

function JournalStrategyLegacyRedirect() {
  const { id } = useParams();
  return <Navigate to={id ? `/manage/strategies/${id}` : '/manage/strategies'} replace />;
}

const GexPage = lazy(() => import('@/features/utilities/gex/GexPage'));
const SessionsPage = lazy(() => import('@/features/utilities/sessions/SessionsPage'));
const MacroCorrelationsPage = lazy(() => import('@/features/utilities/macro/MacroCorrelationsPage'));
const MarketNewsPage = lazy(() => import('@/features/utilities/news/MarketNewsPage'));
const CalculatorsHubPage = lazy(() => import('@/features/utilities/calculators/CalculatorsHubPage'));
const CalculatorPage = lazy(() => import('@/features/utilities/calculators/CalculatorPage'));
const PaperDeskPage = lazy(() => import('@/features/utilities/paper/PaperDeskPage'));
const TaxAccountingPage = lazy(() => import('@/features/journal/tax/TaxAccountingPage'));
const PublicTraderProfilePage = lazy(() => import('@/features/public/PublicTraderProfilePage'));
const CoachCohortsPage = lazy(() => import('@/features/mentor/CoachCohortsPage'));

const ChatsPage = lazy(() => import('@/features/personal/chats/ChatsPage'));

const AdminLayout = lazy(() => import('@/features/admin/layout/AdminLayout'));
const AdminDashboardPage    = lazy(() => import('@/features/admin/pages/AdminDashboardPage'));
const AdminUsersPage        = lazy(() => import('@/features/admin/pages/AdminUsersPage'));
const AdminUserDetailPage   = lazy(() => import('@/features/admin/pages/AdminUserDetailPage'));
const AdminAccountsPage     = lazy(() => import('@/features/admin/pages/AdminAccountsPage'));
const AdminTradesPage       = lazy(() => import('@/features/admin/pages/AdminTradesPage'));
const AdminStrategiesPage   = lazy(() => import('@/features/admin/pages/AdminStrategiesPage'));
const AdminGroupsPage       = lazy(() => import('@/features/admin/pages/AdminGroupsPage'));
const AdminAuditPage        = lazy(() => import('@/features/admin/pages/AdminAuditPage'));
const AdminSessionsPage     = lazy(() => import('@/features/admin/pages/AdminSessionsPage'));
const AdminSystemPage       = lazy(() => import('@/features/admin/pages/AdminSystemPage'));
const AdminCalendarPage     = lazy(() => import('@/features/admin/pages/AdminCalendarPage'));
const AdminPageControlsPage = lazy(() => import('@/features/admin/pages/AdminPageControlsPage'));
const AdminSettingsPage     = lazy(() => import('@/features/admin/pages/AdminSettingsPage'));
const AdminBroadcastPage    = lazy(() => import('@/features/admin/pages/AdminBroadcastPage'));
const AdminReleasesPage     = lazy(() => import('@/features/admin/pages/AdminReleasesPage'));
const AdminGexPage          = lazy(() => import('@/features/admin/pages/AdminGexPage'));
const AdminHealthCheckPage  = lazy(() => import('@/features/admin/pages/AdminHealthCheckPage'));
const AdminBugReportsPage   = lazy(() => import('@/features/admin/pages/AdminBugReportsPage'));
const AdminMarketDataPage   = lazy(() => import('@/features/admin/pages/AdminMarketDataPage'));
const AdminPromosPage       = lazy(() => import('@/features/admin/pages/AdminPromosPage'));
const PricingPage           = lazy(() => import('@/features/plan/PricingPage'));

const LAST_PATH_KEY = 'mavrix:lastPath';

function HomeRoute() {
  const { user, loading } = useAuth();
  const { settings } = useSettings();
  const { data: status, isError } = useSystemStatus();

  if (loading) return <BootLoader label="Loading" />;

  // FIXED 2026-11-15 (round 3) — during maintenance, everyone except a
  // superadmin sees the landing page at "/" (even when logged in), so the
  // "Back to landing page" button on /maintenance doesn't loop through
  // /journal -> /maintenance. Fail-closed: unknown status counts as ON.
  const statusKnown = !isError && status && typeof status === 'object';
  const maintenanceOn = statusKnown
    ? typeof status.siteMaintenanceActiveForUser === 'boolean'
      ? status.siteMaintenanceActiveForUser
      : !!status.maintenanceMode
    : true;
  const isAdminRole = user?.role === 'admin' || user?.role === 'superadmin';

  if (!user || (maintenanceOn && !isAdminRole)) {
    return (
      <Suspense fallback={<BootLoader label="Loading" />}>
        <LandingPage />
      </Suspense>
    );
  }

  if (!user.emailVerified) return <Navigate to="/verify-email" replace />;
  if (!user.username) return <Navigate to="/set-username" replace />;

  if (user.role === 'admin' || user.role === 'superadmin') {
    return <Navigate to="/admin" replace />;
  }

  const landing = settings.preferences.defaultLanding;

  if (landing === 'backtester') return <Navigate to="/backtester" replace />;

  if (landing === 'last') {
    let last = null;
    try {
      last = localStorage.getItem(LAST_PATH_KEY);
    } catch {}
    if (last && last.startsWith('/') && last !== '/') {
      return <Navigate to={last} replace />;
    }
  }

  return <Navigate to="/journal" replace />;
}

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<HomeRoute />} />

      {/* FIXED 2026-11-15 — maintenance page is a top-level route so it can
          render even when no AppLayout wraps it (i.e. when the user has no
          valid session). */}
      <Route
        path="/maintenance"
        element={
          <MaintenanceGuard>
            <Suspense fallback={<BootLoader label="Loading" />}>
              <MaintenancePage />
            </Suspense>
          </MaintenanceGuard>
        }
      />

      <Route
        path="/share/:token"
        element={
          <PageAccessGate pageKey="public.reports" feature="Shared Reports" backTo="/">
            <Suspense fallback={<BootLoader label="Loading shared report" />}>
              <PublicReportCardPage />
            </Suspense>
          </PageAccessGate>
        }
      />

      <Route
        path="/report/:token"
        element={
          <PageAccessGate pageKey="public.reports" feature="Shared Reports" backTo="/">
            <Suspense fallback={<BootLoader label="Loading report card" />}>
              <PublicReportCardPage />
            </Suspense>
          </PageAccessGate>
        }
      />

      <Route
        path="/u/:handle/tear-sheet"
        element={
          <PageAccessGate pageKey="public.reports" feature="Shared Reports" backTo="/">
            <Suspense fallback={<BootLoader label="Loading verified tearsheet" />}>
              <PublicReportCardPage />
            </Suspense>
          </PageAccessGate>
        }
      />

      <Route
        path="/trader/:handle"
        element={
          <PageAccessGate pageKey="public.reports" feature="Verified Public Profile" backTo="/">
            <Suspense fallback={<BootLoader label="Loading verified trader profile" />}>
              <PublicTraderProfilePage />
            </Suspense>
          </PageAccessGate>
        }
      />

      <Route
        path="/pricing"
        element={
          <Suspense fallback={<BootLoader label="Loading plans" />}>
            <PricingPage />
          </Suspense>
        }
      />

      <Route path="/login" element={<RequireGuest><Login /></RequireGuest>} />
      <Route
        path="/signup"
        element={
          <RequireGuest>
            <PageAccessGate pageKey="public.signup" feature="User Registration" backTo="/">
              <Signup />
            </PageAccessGate>
          </RequireGuest>
        }
      />
      <Route path="/forgot-password" element={<RequireGuest><ForgotPassword /></RequireGuest>} />
      <Route path="/reset-password" element={<Navigate to="/forgot-password" replace />} />

      <Route
        path="/2fa-verify"
        element={<RequireTwoFactor><TwoFactorVerifyPage /></RequireTwoFactor>}
      />

      <Route path="/verify-email" element={<RequireAuth><VerifyEmail /></RequireAuth>} />
      <Route path="/set-username" element={<RequireAuth><SetUsername /></RequireAuth>} />

      <Route
        path="/admin"
        element={
          <RequireAdmin>
            <AdminLayout />
          </RequireAdmin>
        }
      >
        <Route index            element={<AdminDashboardPage />} />
        <Route path="users"     element={<AdminUsersPage />} />
        <Route path="users/:id" element={<AdminUserDetailPage />} />
        <Route path="accounts"  element={<AdminAccountsPage />} />
        <Route path="trades"    element={<AdminTradesPage />} />
        <Route path="strategies" element={<AdminStrategiesPage />} />
        <Route path="groups"    element={<AdminGroupsPage />} />
        <Route path="audit"     element={<AdminAuditPage />} />
        <Route path="bug-reports" element={<AdminBugReportsPage />} />
        <Route path="market-data" element={<AdminMarketDataPage />} />
        <Route path="sessions"  element={<AdminSessionsPage />} />
        <Route path="system"    element={<AdminSystemPage />} />
        <Route path="calendar"      element={<AdminCalendarPage />} />
        <Route path="gex"           element={<AdminGexPage />} />
        <Route path="promos"        element={<AdminPromosPage />} />
        <Route path="page-controls" element={<AdminPageControlsPage />} />
        <Route path="settings"      element={<AdminSettingsPage />} />
        <Route path="broadcast"     element={<AdminBroadcastPage />} />
        <Route path="releases"      element={<AdminReleasesPage />} />
        <Route
          path="health-check"
          element={<RequireSuperadmin><AdminHealthCheckPage /></RequireSuperadmin>}
        />
      </Route>

      <Route element={<RequireVerified><AppLayout /></RequireVerified>}>
        <Route
          path="/journal"
          element={
            <PageAccessGate pageKey="journal.dashboard" feature="Dashboard" backTo="/">
              <DashboardPage />
            </PageAccessGate>
          }
        />
        <Route
          path="/journal/analyse"
          element={
            <PageAccessGate pageKey="journal.analyse" feature="Analyse">
              <AnalysePage />
            </PageAccessGate>
          }
        />
        <Route
          path="/journal/monte-carlo"
          element={
            <PageAccessGate pageKey="quant.monteCarlo" feature="Monte Carlo Simulator">
              <MonteCarloPage />
            </PageAccessGate>
          }
        />
        <Route
          path="/journal/logs"
          element={
            <PageAccessGate pageKey="journal.logs" feature="Trade Logs">
              <TradeLogsPage />
            </PageAccessGate>
          }
        />
        <Route
          path="/journal/notebook"
          element={
            <PageAccessGate pageKey="journal.notebook" feature="Notebook">
              <NotebookPage />
            </PageAccessGate>
          }
        />
        <Route
          path="/journal/tax"
          element={
            <PageAccessGate pageKey="journal.tax" feature="Tax Lots & Splits">
              <TaxAccountingPage />
            </PageAccessGate>
          }
        />
        <Route path="/journal/report-card" element={<Navigate to="/journal/logs?share=1" replace />} />
        <Route path="/journal/strategies" element={<Navigate to="/manage/strategies" replace />} />
        <Route path="/journal/strategies/:id" element={<JournalStrategyLegacyRedirect />} />
        <Route
          path="/utilities/calendar"
          element={
            <PageAccessGate pageKey="markets.calendar" feature="Economic Calendar">
              <EconomicCalendarPage />
            </PageAccessGate>
          }
        />
        <Route
          path="/utilities/sessions"
          element={
            <PageAccessGate pageKey="markets.sessions" feature="Sessions">
              <SessionsPage />
            </PageAccessGate>
          }
        />

        <Route
          path="/backtester"
          element={
            <PageAccessGate pageKey="quant.backtester" feature="Backtester">
              <SessionListPage />
            </PageAccessGate>
          }
        />
        <Route
          path="/backtester/:sessionId"
          element={
            <PageAccessGate pageKey="quant.backtester" feature="Backtester">
              <BacktesterDashboardPage />
            </PageAccessGate>
          }
        />
        <Route
          path="/backtester/:sessionId/replay"
          element={
            <PageAccessGate pageKey="quant.backtester" feature="Backtester">
              <ReplayChartPage />
            </PageAccessGate>
          }
        />
        <Route
          path="/utilities/chart"
          element={
            <PageAccessGate pageKey="markets.chart" feature="Chart">
              <MarketChartPage />
            </PageAccessGate>
          }
        />

        <Route
          path="/utilities/calculators"
          element={
            <PageAccessGate pageKey="quant.calculators" feature="Calculators">
              <CalculatorsHubPage />
            </PageAccessGate>
          }
        />
        <Route
          path="/utilities/calculators/:calcId"
          element={
            <PageAccessGate pageKey="quant.calculators" feature="Calculators">
              <CalculatorPage />
            </PageAccessGate>
          }
        />
        <Route
          path="/utilities/calculators/:category/:calcId"
          element={
            <PageAccessGate pageKey="quant.calculators" feature="Calculators">
              <CalculatorPage />
            </PageAccessGate>
          }
        />

        <Route
          path="/manage/accounts"
          element={
            <PageAccessGate pageKey="workspace.accounts" feature="Accounts">
              <AccountsPage />
            </PageAccessGate>
          }
        />
        <Route
          path="/manage/strategies"
          element={
            <PageAccessGate pageKey="workspace.strategies" feature="Playbooks">
              <StrategiesPage />
            </PageAccessGate>
          }
        />
        <Route
          path="/manage/strategies/:id"
          element={
            <PageAccessGate pageKey="workspace.strategies" feature="Playbooks">
              <StrategyDetailPage />
            </PageAccessGate>
          }
        />

        <Route
          path="/utilities/gex"
          element={
            <PageAccessGate pageKey="quant.gex" feature="GEX Levels">
              <GexPage />
            </PageAccessGate>
          }
        />
        <Route
          path="/utilities/macro"
          element={
            <PageAccessGate pageKey="markets.macro" feature="Currency & Macro">
              <MacroCorrelationsPage />
            </PageAccessGate>
          }
        />
        <Route
          path="/utilities/news"
          element={
            <PageAccessGate pageKey="markets.news" feature="Market News">
              <MarketNewsPage />
            </PageAccessGate>
          }
        />
        <Route
          path="/utilities/paper"
          element={
            <PageAccessGate pageKey="markets.paper" feature="Live Paper Desk">
              <PaperDeskPage />
            </PageAccessGate>
          }
        />

        <Route
          path="/mentor/cohorts"
          element={
            <PageAccessGate pageKey="workspace.cohorts" feature="Mentor Coach Hub">
              <CoachCohortsPage />
            </PageAccessGate>
          }
        />

        <Route
          path="/personal/chats"
          element={
            <PageAccessGate pageKey="workspace.chats" feature="Chats">
              <ChatsPage />
            </PageAccessGate>
          }
        />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}