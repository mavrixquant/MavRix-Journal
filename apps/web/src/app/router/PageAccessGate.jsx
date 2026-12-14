import { useState } from 'react';
import { Eye, ShieldAlert, X } from 'lucide-react';
import { APP_PAGE_MAP } from '@mavrix/shared';

import { usePageAccess } from '@/app/providers/usePageAccess';
import PlanGate from '@/features/plan/PlanGate';
import PageStatusScreen from '@/shared/components/PageStatusScreen';
import { BootLoader } from '@/shared/ui/boot-loader';

export default function PageAccessGate({
  pageKey,
  feature,
  children,
  backTo = '/journal',
}) {
  const {
    user,
    authLoading,
    statusLoading,
    statusFetching,
    statusError,
    isSyncedForUser,
    getPageAccess,
  } = usePageAccess();

  const [bannerDismissed, setBannerDismissed] = useState(false);

  // Wait for user-bound effectivePages snapshot if auth just switched user
  const waitingForUserSync =
    Boolean(user) && statusFetching && !isSyncedForUser && !statusError;

  if (authLoading || statusLoading || waitingForUserSync) {
    return <BootLoader label="Checking page access" />;
  }

  const def = APP_PAGE_MAP[pageKey];
  const access = getPageAccess(pageKey);

  if (
    access.state === 'maintenance' ||
    access.state === 'in_development' ||
    access.state === 'hidden'
  ) {
    const safeBackTo = def?.path && backTo.startsWith(def.path) ? '/' : backTo;
    const safeBackLabel =
      safeBackTo === '/' ? 'Back to Home' : 'Return to Dashboard';

    return (
      <PageStatusScreen
        state={access.state}
        pageLabel={def?.label || feature || 'This page'}
        message={access.message}
        eta={access.eta}
        backTo={safeBackTo}
        backLabel={safeBackLabel}
      />
    );
  }

  if (access.state === 'plan_required') {
    return (
      <PlanGate feature={feature || def?.label || 'This feature'}>
        {children}
      </PlanGate>
    );
  }

  const showNoticeBanner =
    !bannerDismissed && (access.adminBypass || access.previewMode);

  return (
    <>
      {showNoticeBanner && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            padding: '8px 14px',
            marginBottom: 14,
            borderRadius: 10,
            background: access.adminBypass
              ? 'rgba(244,88,102,.08)'
              : 'color-mix(in srgb, var(--accent) 10%, rgba(16,18,23,.9))',
            border: access.adminBypass
              ? '1px solid rgba(244,88,102,.28)'
              : '1px solid color-mix(in srgb, var(--accent) 32%, transparent)',
            fontFamily: "'JetBrains Mono', monospace",
            fontSize: 11,
            color: '#EEF0F5',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {access.adminBypass ? (
              <ShieldAlert size={14} style={{ color: '#F45866', flexShrink: 0 }} />
            ) : (
              <Eye size={14} style={{ color: 'var(--accent)', flexShrink: 0 }} />
            )}
            <span>
              {access.adminBypass
                ? `Admin Bypass · Page mode: ${String(access.underneathStatus || 'locked').replace('_', ' ')}`
                : 'Beta Preview · Early access while this page is in development'}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setBannerDismissed(true)}
            aria-label="Dismiss preview notice"
            style={{
              background: 'none',
              border: 'none',
              color: '#949CAB',
              cursor: 'pointer',
              padding: 2,
              display: 'inline-flex',
              alignItems: 'center',
            }}
          >
            <X size={13} />
          </button>
        </div>
      )}
      {children}
    </>
  );
}
