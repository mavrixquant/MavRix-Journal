import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes, useParams } from 'react-router-dom';

import AppLayout from '@/app/layout/AppLayout';
import { RequireAuth, RequireVerified, RequireGuest, RequireTwoFactor } from './guards';
import { useAuth } from '@/app/providers/AuthProvider';
import { useSettings } from '@/app/layout/Settings/SettingsProvider';
import { RequireAdmin, RequireSuperadmin } from '@/features/admin/guards';
import PlanGate from '@/features/plan/PlanGate';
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

  // Only redirect admins during maintenance mode
  const statusKnown = !isError && status && typeof status === 'object';
  const maintenanceOn = statusKnown ? !!status.maintenanceMode : true;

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
const CalculatorsHubPage = lazy(() => import('@/features/utilities/calculators/CalculatorsHubPage'));
const CalculatorPage = lazy(() => import('@/features/utilities/calculators/CalculatorPage'));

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
const AdminSettingsPage     = lazy(() => import('@/features/admin/pages/AdminSettingsPage'));
const AdminBroadcastPage    = lazy(() => import('@/features/admin/pages/AdminBroadcastPage'));
const AdminReleasesPage     = lazy(() => import('@/features/admin/pages/AdminReleasesPage'));
const AdminGexPage          = lazy(() => import('@/features/admin/pages/AdminGexPage'));
const AdminHealthCheckPage  = lazy(() => import('@/features/admin/pages/AdminHealthCheckPage'));
const AdminBugReportsPage   = lazy(() => import('@/features/admin/pages/AdminBugReportsPage'));
const AdminMarketDataPage   = lazy(() => import('@/features/admin/pages/AdminMarketDataPage'));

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
  const maintenanceOn = statusKnown ? !!status.maintenanceMode : true;
  const isSuperadmin = user?.role === 'superadmin';

  if (!user || (maintenanceOn && !isSuperadmin)) {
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
          <Suspense fallback={<BootLoader label="Loading shared report" />}>
            <PublicReportCardPage />
          </Suspense>
        }
      />

      <Route
        path="/report/:token"
        element={
          <Suspense fallback={<BootLoader label="Loading report card" />}>
            <PublicReportCardPage />
          </Suspense>
        }
      />

      <Route
        path="/u/:handle/tear-sheet"
        element={
          <Suspense fallback={<BootLoader label="Loading verified tearsheet" />}>
            <PublicReportCardPage />
          </Suspense>
        }
      />

      <Route path="/login" element={<RequireGuest><Login /></RequireGuest>} />
      <Route path="/signup" element={<RequireGuest><Signup /></RequireGuest>} />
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
        <Route path="calendar"  element={<AdminCalendarPage />} />
        <Route path="gex"       element={<AdminGexPage />} />
        <Route path="settings"  element={<AdminSettingsPage />} />
        <Route path="broadcast" element={<AdminBroadcastPage />} />
        <Route path="releases" element={<AdminReleasesPage />} />
        <Route
          path="health-check"
          element={<RequireSuperadmin><AdminHealthCheckPage /></RequireSuperadmin>}
        />
      </Route>

      <Route element={<RequireVerified><AppLayout /></RequireVerified>}>
        <Route path="/journal" element={<DashboardPage />} />
        <Route path="/journal/analyse" element={<AnalysePage />} />
        <Route
          path="/journal/monte-carlo"
          element={
            <PlanGate feature="Monte Carlo Simulator">
              <MonteCarloPage />
            </PlanGate>
          }
        />
        <Route path="/journal/logs" element={<TradeLogsPage />} />
        <Route path="/journal/notebook" element={<NotebookPage />} />
        <Route path="/journal/report-card" element={<Navigate to="/journal/logs?share=1" replace />} />
        <Route path="/journal/strategies" element={<Navigate to="/manage/strategies" replace />} />
        <Route path="/journal/strategies/:id" element={<JournalStrategyLegacyRedirect />} />
        <Route path="/utilities/calendar" element={<EconomicCalendarPage />} />
        <Route path="/utilities/sessions" element={<SessionsPage />} />

        <Route path="/backtester" element={<PlanGate feature="Backtester"><SessionListPage /></PlanGate>} />
        <Route path="/backtester/:sessionId" element={<PlanGate feature="Backtester"><BacktesterDashboardPage /></PlanGate>} />
        <Route path="/backtester/:sessionId/replay" element={<PlanGate feature="Backtester"><ReplayChartPage /></PlanGate>} />
        <Route path="/utilities/chart" element={<PlanGate feature="Chart"><MarketChartPage /></PlanGate>} />

        <Route path="/utilities/calculators" element={<CalculatorsHubPage />} />
        <Route path="/utilities/calculators/:calcId" element={<CalculatorPage />} />
        <Route path="/utilities/calculators/:category/:calcId" element={<CalculatorPage />} />

        <Route path="/manage/accounts" element={<AccountsPage />} />
        <Route path="/manage/strategies" element={<StrategiesPage />} />
        <Route path="/manage/strategies/:id" element={<StrategyDetailPage />} />

        <Route path="/utilities/gex" element={<PlanGate feature="GEX Levels"><GexPage /></PlanGate>} />
        <Route path="/utilities/macro" element={<MacroCorrelationsPage />} />

        <Route path="/personal/chats" element={<ChatsPage />} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}