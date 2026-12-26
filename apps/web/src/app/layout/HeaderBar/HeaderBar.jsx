import { useEffect, useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  Menu as MenuIcon,
  LogOut,
  Settings,
  Bug,
  Shield,
  Bell,
  Radar,
  Calculator,
  Timer,
  Sparkles,
  HelpCircle,
} from 'lucide-react';
import { START_TOUR_EVENT } from '@/features/onboarding/OnboardingTour';

import { useAuth } from '@/app/providers/AuthProvider';
import { useAppContext } from '@/app/providers/AppProvider';
import { useDashboardAccount } from '@/app/providers/useDashboardAccount';
import { useAccounts } from '@/shared/api/accounts';
import { AccountSelect } from './AccountSelect';
import { IconButton, HBTooltip } from './IconButton';
import { usePageHeaderContext } from '../PageHeaderProvider';
import { useUnreadNotificationCount } from '@/shared/api/notifications';
import GlobalSearch from './GlobalSearch';

import { buildAccountSelectOptions, resolveActiveAccount } from '@/shared/trading/portfolio';

import './HeaderBar.css';

export const HEADER_HEIGHT = 68;

function PageTitleBlock() {
  const { config } = usePageHeaderContext();

  const title = config?.title || 'MavRix Journal';
  const badge = config?.badge;
  const badgeVariant = config?.badgeVariant || 'is-default';
  const subtitle = config?.subtitle;

  return (
    <div className="hb-page-title-block">
      <div className="hb-page-title-row">
        <h1 className="hb-page-title" title={title}>
          {title}
        </h1>
        {badge && (
          <span className={`hb-page-badge ${badgeVariant}`}>
            {badge}
          </span>
        )}
      </div>
      {subtitle && (
        <p className="hb-page-sub" title={subtitle}>
          {subtitle}
        </p>
      )}
    </div>
  );
}

export default function HeaderBar({
  hasActiveBanner = false,
  onMobileMenuClick,
  onAccountClick,
  onSettingsClick,
  onReportBugClick,
  onNotificationsClick,
  onAlertsClick,
  onQuickSizerClick,
  onCooldownClick,
  activeQuickTool = null,
  alertsOpen = false,
  maveOpen = false,
  onMaveClick,
  onLogout,
}) {
  const { dispatch } = useAppContext();
  const { user } = useAuth();
  const { data: notifUnread = 0 } = useUnreadNotificationCount({ enabled: !!user });
  const { data: accountsData } = useAccounts();

  const accounts = useMemo(() => accountsData ?? [], [accountsData]);

  const {
    allowedTypes,
    showAccountSelect,
    accountId,
    setAccountId,
  } = useDashboardAccount();

  useEffect(() => {
    if (accountsData) {
      dispatch({ type: 'SET_ACCOUNTS', payload: accountsData });
    }
  }, [accountsData, dispatch]);

  const filteredAccounts = useMemo(() => {
    if (!allowedTypes) return accounts;
    return accounts.filter((a) => allowedTypes.includes(a.type || 'Backtest'));
  }, [accounts, allowedTypes]);

  const accountOptions = useMemo(
    () => buildAccountSelectOptions(accounts, allowedTypes),
    [accounts, allowedTypes]
  );

  useEffect(() => {
    if (!showAccountSelect) return;

    if (filteredAccounts.length === 0) {
      if (accountId !== null) {
        setAccountId(null);
      }
      return;
    }

    const currentValid =
      accountOptions.some((a) => a.id === accountId) ||
      Boolean(resolveActiveAccount(filteredAccounts, accountId));
    if (!currentValid) {
      setAccountId(filteredAccounts[0].id);
    }
  }, [filteredAccounts, accountOptions, accountId, showAccountSelect, setAccountId]);

  const displayName = useMemo(() => {
    if (!user) return 'User';
    const fromParts = [user.firstName, user.lastName]
      .filter(Boolean)
      .join(' ')
      .trim();
    return (
      (typeof user.displayName === 'string' && user.displayName.trim()) ||
      fromParts ||
      user.username ||
      user.email ||
      'User'
    );
  }, [user]);

  const initials = useMemo(() => {
    const m = displayName.match(/\b[A-Za-z]/g) || [];
    return m.slice(0, 2).join('').toUpperCase() || 'U';
  }, [displayName]);

  const handleAccountChange = (id) => {
    setAccountId(id);
  };

  const isAdmin = user?.role === 'admin' || user?.role === 'superadmin';

  return (
    <header
      className={`hb-root${hasActiveBanner ? ' is-below-banner' : ''}`}
      style={hasActiveBanner ? { marginTop: '39px' } : undefined}
    >
      <div className="hb-left">
        <button
          type="button"
          className="hb-mobile-menu"
          onClick={onMobileMenuClick}
          aria-label="Open navigation"
        >
          <MenuIcon size={16} />
        </button>

        <PageTitleBlock />

        {showAccountSelect && (
          <div className="hb-account-root" data-tour="account-select">
            <AccountSelect
              accounts={accountOptions}
              value={accountId}
              onChange={handleAccountChange}
            />
          </div>
        )}
      </div>

      <div className="hb-center" data-tour="global-search">
        <GlobalSearch />
      </div>
      {(onQuickSizerClick || onCooldownClick || onAlertsClick) && (
          <div className="hb-desk-dock" data-tour="desk-dock" role="group" aria-label="Trader quick desk tools">
            {onQuickSizerClick && (
              <HBTooltip label="Quick Position Sizer (Alt+S)">
                <button
                  type="button"
                  onClick={onQuickSizerClick}
                  aria-label="Quick Position Sizer (Alt+S)"
                  aria-pressed={activeQuickTool === 'sizer'}
                  className={`hb-dock-btn is-sizer${activeQuickTool === 'sizer' ? ' is-open' : ''}`}
                >
                  <Calculator size={15} />
                </button>
              </HBTooltip>
            )}

            {onCooldownClick && (
              <HBTooltip label="Cool-Down Reset Timer (Alt+T)">
                <button
                  type="button"
                  onClick={onCooldownClick}
                  aria-label="Cool-Down Reset Timer (Alt+T)"
                  aria-pressed={activeQuickTool === 'cooldown'}
                  className={`hb-dock-btn is-cooldown${activeQuickTool === 'cooldown' ? ' is-open' : ''}`}
                >
                  <Timer size={15} />
                </button>
              </HBTooltip>
            )}

            {onAlertsClick && (
              <HBTooltip label="Price & Indicator Alerts">
                <button
                  type="button"
                  onClick={onAlertsClick}
                  aria-label="Price & Indicator Alerts"
                  aria-pressed={alertsOpen}
                  className={`hb-dock-btn is-alerts${alertsOpen ? ' is-open' : ''}`}
                >
                  <Radar size={15} />
                </button>
              </HBTooltip>
            )}

            <HBTooltip label="Mave AI Copilot (Alt+M)">
              <button
                type="button"
                onClick={onMaveClick || (() => window.dispatchEvent(new CustomEvent('mavrix:toggle-mave')))}
                aria-label="Mave AI Copilot (Alt+M)"
                aria-pressed={maveOpen}
                className={`hb-dock-btn is-sizer${maveOpen ? ' is-open' : ''}`}
              >
                <Sparkles size={15} />
              </button>
            </HBTooltip>
          </div>
        )}

      <div className="hb-right">
        {isAdmin && (
          <HBTooltip label="Admin panel">
            <Link
              to="/admin"
              className="hb-icon-btn is-accent"
              aria-label="Admin panel"
            >
              <Shield size={16} />
            </Link>
          </HBTooltip>
        )}

        

        <IconButton
          icon={<Bell size={16} />}
          label="Notifications"
          onClick={onNotificationsClick}
          badge={notifUnread}
        />

        <span data-tour="header-settings" style={{ display: 'inline-flex', alignItems: 'center' }}>
          <IconButton
            icon={<Settings size={16} />}
            label="Settings"
            onClick={onSettingsClick}
          />
        </span>

        <IconButton
          icon={<HelpCircle size={16} />}
          label="Page walkthrough"
          onClick={() => window.dispatchEvent(new CustomEvent(START_TOUR_EVENT, { detail: { scope: 'page' } }))}
        />

        <IconButton
          icon={<Bug size={16} />}
          label="Report a bug"
          onClick={onReportBugClick}
        />

        <span className="hb-divider" aria-hidden />

        <HBTooltip label={displayName}>
          <button
            type="button"
            className="hb-user-pill"
            onClick={onAccountClick}
            aria-label="Account settings"
          >
            <span className="hb-user-avatar">
              {user?.photoUrl ? (
                <img
                  src={user.photoUrl}
                  alt={displayName}
                  referrerPolicy="no-referrer"
                  className="hb-user-avatar-img"
                  onError={(e) => {
                    e.currentTarget.style.display = 'none';
                    if (e.currentTarget.nextSibling) {
                      e.currentTarget.nextSibling.style.display = 'inline';
                    }
                  }}
                />
              ) : null}
              <span style={user?.photoUrl ? { display: 'none' } : undefined}>{initials}</span>
            </span>
            <span className="hb-user-name">{displayName}</span>
          </button>
        </HBTooltip>

        <IconButton
          icon={<LogOut size={16} />}
          label="Logout"
          onClick={onLogout}
          variant="danger"
        />
      </div>
    </header>
  );
}