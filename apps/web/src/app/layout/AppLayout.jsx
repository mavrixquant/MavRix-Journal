import { useState, useEffect, useMemo, useCallback, Suspense } from 'react';
import { Link, Outlet, useLocation } from 'react-router-dom';
import { BellRing, BookOpen, Calculator, ClipboardList } from 'lucide-react';

import { useAuth } from '@/app/providers/AuthProvider';
import { useDashboardAccount } from '@/app/providers/useDashboardAccount';
import Sidebar, { SidebarContent } from './Sidebar/Sidebar';
import HeaderBar from './HeaderBar/HeaderBar';
import TopStrip from './TopStrip';
import SettingsModal from './Settings/SettingsModal';
import { SettingsModalProvider } from './Settings/SettingsModalContext';
import { PageSkeleton } from '@/shared/ui/page-skeleton';
import { TooltipProvider } from '@/shared/ui/tooltip';
import { Sheet, SheetContent, SheetTitle } from '@/shared/ui/sheet';
import { useHotkey } from '@/shared/hooks/useHotkey';
import { useSSEBridge } from '@/shared/api/sse';
import { PageHeaderProvider } from './PageHeaderProvider';
import BugReportModal from '@/features/bug-report/BugReportModal';
import NotificationsSidebar from '@/app/layout/Notifications/NotificationsSidebar';
import ChangelogModal from '@/features/changelog/ChangelogModal';
import OnboardingTour from '@/features/onboarding/OnboardingTour';
import { useSystemStatus } from '@/shared/api/systemStatus';
import { usePageAccess } from '@/app/providers/usePageAccess';
import TraderQuickToolsModal from '@/shared/components/TraderQuickToolsModal';
import AlertsCenterModal from '@/features/alerts/AlertsCenterModal';
import OfflineIndicator from '@/shared/components/OfflineIndicator';
import MobileFieldCompanion from '@/shared/pwa/MobileFieldCompanion';
import MaveOverlay from '@/features/mave/MaveOverlay';

const STORAGE_KEY = 'mavrix:sidebar:collapsed';
const LAST_PATH_KEY = 'mavrix:lastPath';

const STORABLE_PREFIXES = [
  '/journal',
  '/backtester',
  '/manage',
  '/utilities',
  '/mentor',
  '/personal',
];

export default function AppLayout() {
  const { user, logout } = useAuth();
  const { accountId } = useDashboardAccount();
  const location = useLocation();
  const { data: status } = useSystemStatus();
  const { getPageAccess } = usePageAccess();
  const banner = status?.announcementBanner;
  const showMobileLogs = getPageAccess('journal.logs').showInNav !== false;
  const showMobileNotebook = getPageAccess('journal.notebook').showInNav !== false;
  const mobilePocketCols =
    2 + (showMobileLogs ? 1 : 0) + (showMobileNotebook ? 1 : 0);

  const [collapsed, setCollapsed] = useState(() => {
    if (typeof window === 'undefined') return false;
    return localStorage.getItem(STORAGE_KEY) === '1';
  });

  const [mobileOpen, setMobileOpen] = useState(false);
  const [settings, setSettings] = useState({ open: false, tab: 'account' });
  const [bugReportOpen, setBugReportOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [quickToolMode, setQuickToolMode] = useState(null);
  const [alertsModal, setAlertsModal] = useState({ open: false, symbol: '', threshold: null });
  const [maveOpen, setMaveOpen] = useState(false);
  const [bannerDismissed, setBannerDismissed] = useState(true);

  const bannerId = useMemo(() => {
    if (!banner || !banner.message) return null;
    return `${banner.createdAt || ''}_${banner.message}`;
  }, [banner]);

  useEffect(() => {
    if (!bannerId) {
      setBannerDismissed(true);
      return;
    }

    try {
      const stored = localStorage.getItem('mavrix:announcement:dismissed');
      setBannerDismissed(stored === bannerId);
    } catch {
      setBannerDismissed(false);
    }
  }, [bannerId]);

  const handleBannerDismiss = () => {
    if (!bannerId) return;
    try {
      localStorage.setItem('mavrix:announcement:dismissed', bannerId);
    } catch {}
    setBannerDismissed(true);
  };

  const hasActiveBanner = !!(banner && banner.message && !bannerDismissed);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, collapsed ? '1' : '0');
  }, [collapsed]);

  useEffect(() => {
    if (!user) return;
    const path = location.pathname;
    if (STORABLE_PREFIXES.some((p) => path.startsWith(p))) {
      try {
        localStorage.setItem(LAST_PATH_KEY, path);
      } catch {
      }
    }
  }, [location.pathname, user]);

  useHotkey('mod+b', () => setCollapsed((v) => !v));
  useHotkey('alt+s', () => setQuickToolMode((m) => (m === 'sizer' ? null : 'sizer')));
  useHotkey('alt+t', () => setQuickToolMode((m) => (m === 'cooldown' ? null : 'cooldown')));

  useEffect(() => {
    const onOpenAlert = (e) => {
      const detail = e?.detail || {};
      setAlertsModal({
        open: true,
        symbol: detail.symbol || '',
        threshold: detail.threshold ?? null,
      });
    };
    window.addEventListener('mavrix:open-alert', onOpenAlert);
    return () => window.removeEventListener('mavrix:open-alert', onOpenAlert);
  }, []);

  useSSEBridge({ enabled: !!user, currentUserId: user?.id });

  const openSettings = (tab = 'account') =>
    setSettings({ open: true, tab });

  const closeSettings = () =>
    setSettings((s) => ({ ...s, open: false }));

  const openBugReport = () => setBugReportOpen(true);
  const closeBugReport = () => setBugReportOpen(false);

  const openNotifications = () => setNotificationsOpen(true);
  const closeNotifications = () => setNotificationsOpen(false);

  const handleLogout = async () => {
    await logout();
  };

  const handleTourOpenChange = useCallback((open) => {
    if (open) {
      setCollapsed(true);
      setMobileOpen(false);
    }
  }, []);

  const handleMaveOpenModal = (tool, args = {}) => {
    switch (tool) {
      case 'quick_sizer':
        setQuickToolMode('sizer');
        break;
      case 'cooldown_timer':
        setQuickToolMode('cooldown');
        break;
      case 'alerts_center':
        setAlertsModal({
          open: true,
          symbol: args.symbol || '',
          threshold: args.threshold ?? null,
        });
        break;
      case 'notifications':
        openNotifications();
        break;
      case 'settings':
        openSettings(args.settingsTab || 'account');
        break;
      case 'global_search':
        window.dispatchEvent(new CustomEvent('mavrix:open-global-search'));
        break;
      case 'bug_report':
        openBugReport();
        break;
      default:
        break;
    }
  };

  return (
    <TooltipProvider delayDuration={250}>
      <SettingsModalProvider
        openSettings={openSettings}
        closeSettings={closeSettings}
      >
        <PageHeaderProvider>
          <TopStrip
            banner={banner}
            dismissed={bannerDismissed}
            onDismiss={handleBannerDismiss}
          />

          <Sidebar
            collapsed={collapsed}
            hasActiveBanner={hasActiveBanner}
            onCollapseToggle={() => setCollapsed((v) => !v)}
            onClose={() => setCollapsed(true)}
          />

          <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
            <SheetContent
              side="left"
              className="w-[280px] max-w-[85vw] border-r border-white/[.085] bg-transparent p-0 [&>button]:hidden"
            >
              <SheetTitle className="sr-only">Navigation</SheetTitle>
              <SidebarContent
                collapsed={false}
                showCollapseButton={false}
                onNavigate={() => setMobileOpen(false)}
              />
            </SheetContent>
          </Sheet>

          <div
            className="app-shell-main min-h-screen"
            style={{ '--hb-sticky-bottom': hasActiveBanner ? '39px' : '0px' }}
          >
            <HeaderBar
              collapsed={collapsed}
              hasActiveBanner={hasActiveBanner}
              onMobileMenuClick={() => setMobileOpen(true)}
              onAccountClick={() => openSettings('account')}
              onSettingsClick={() => openSettings('preferences')}
              onReportBugClick={openBugReport}
              onNotificationsClick={openNotifications}
              onAlertsClick={() => setAlertsModal({ open: true, symbol: '', threshold: null })}
              onQuickSizerClick={() => setQuickToolMode('sizer')}
              onCooldownClick={() => setQuickToolMode('cooldown')}
              activeQuickTool={quickToolMode}
              alertsOpen={alertsModal.open}
              maveOpen={maveOpen}
              onMaveClick={() => window.dispatchEvent(new CustomEvent('mavrix:toggle-mave'))}
              onLogout={handleLogout}
            />

            <main className="app-shell-content box-border w-full px-4 py-5 pb-20 lg:px-7 lg:py-6 lg:pb-6">
              <Suspense key={location.pathname} fallback={<PageSkeleton />}><div className="page-fade-in"><Outlet /></div></Suspense>
            </main>
          </div>

          {/* Sticky Mobile Pocket Desk */}
          <nav
            aria-label="Mobile Pocket Desk"
            className={`fixed bottom-0 left-0 right-0 z-40 grid border-t border-white/10 bg-[#0B0D12]/95 px-2 py-1.5 backdrop-blur-md lg:hidden ${
              mobilePocketCols === 4
                ? 'grid-cols-4'
                : mobilePocketCols === 3
                  ? 'grid-cols-3'
                  : 'grid-cols-2'
            }`}
          >
            {showMobileLogs && (
              <Link
                to="/journal/logs"
                className={`flex flex-col items-center justify-center gap-0.5 rounded-lg py-1 text-[10px] font-semibold ${
                  location.pathname.startsWith('/journal/logs') ? 'text-[#E4B45A]' : 'text-[#9098A9]'
                }`}
              >
                <ClipboardList size={15} />
                <span>Logs</span>
              </Link>
            )}
            <button
              type="button"
              onClick={() => setQuickToolMode('sizer')}
              className="flex flex-col items-center justify-center gap-0.5 rounded-lg py-1 text-[10px] font-semibold text-[#9098A9] active:text-[#E4B45A]"
            >
              <Calculator size={15} />
              <span>Sizer</span>
            </button>
            <button
              type="button"
              onClick={() => setAlertsModal({ open: true, symbol: '', threshold: null })}
              className="flex flex-col items-center justify-center gap-0.5 rounded-lg py-1 text-[10px] font-semibold text-[#9098A9] active:text-[#E4B45A]"
            >
              <BellRing size={15} />
              <span>Alerts</span>
            </button>
            {showMobileNotebook && (
              <Link
                to="/journal/notebook"
                className={`flex flex-col items-center justify-center gap-0.5 rounded-lg py-1 text-[10px] font-semibold ${
                  location.pathname.startsWith('/journal/notebook') ? 'text-[#E4B45A]' : 'text-[#9098A9]'
                }`}
              >
                <BookOpen size={15} />
                <span>Notebook</span>
              </Link>
            )}
          </nav>

          <SettingsModal
            isOpen={settings.open}
            initialTab={settings.tab}
            onClose={closeSettings}
          />

          <BugReportModal
            isOpen={bugReportOpen}
            onClose={closeBugReport}
          />

          <NotificationsSidebar
            isOpen={notificationsOpen}
            onClose={closeNotifications}
          />

          <TraderQuickToolsModal
            mode={quickToolMode}
            accountId={accountId}
            onClose={() => setQuickToolMode(null)}
            onSwitchMode={setQuickToolMode}
          />

          <AlertsCenterModal
            isOpen={alertsModal.open}
            onClose={() => setAlertsModal((prev) => ({ ...prev, open: false }))}
            initialSymbol={alertsModal.symbol}
            initialThreshold={alertsModal.threshold}
            user={user}
          />

          <OfflineIndicator />

          <MobileFieldCompanion accountId={accountId} />

          <ChangelogModal />

          <OnboardingTour onOpenChange={handleTourOpenChange} />

          <MaveOverlay
            onOpenModal={handleMaveOpenModal}
            hasActiveBanner={hasActiveBanner}
            onOpenChange={setMaveOpen}
          />
        </PageHeaderProvider>
      </SettingsModalProvider>
    </TooltipProvider>
  );
}
