import { useCallback, useMemo } from 'react';
import {
  APP_PAGE_MAP,
  normalizePageControls,
  normalizeSiteMaintenance,
  resolveEffectivePageAccess,
} from '@mavrix/shared';
import { useAuth } from '@/app/providers/AuthProvider';
import { useSystemStatus } from '@/shared/api/systemStatus';

const DEFAULT_FALLBACK_CONTROLS = normalizePageControls({});
const DEFAULT_FALLBACK_SITE = normalizeSiteMaintenance({});

export function usePageAccess() {
  const { user, loading: authLoading } = useAuth();
  const {
    data: status,
    isLoading: statusLoading,
    isFetching: statusFetching,
    isError,
  } = useSystemStatus();

  const statusKnown = !isError && Boolean(status) && typeof status === 'object';
  const expectedUserId = user?.id || null;
  const evaluatedForUserId = statusKnown
    ? status.evaluatedForUserId || null
    : null;
  const isSyncedForUser = statusKnown && evaluatedForUserId === expectedUserId;

  const isAdmin =
    user?.role === 'admin' || user?.role === 'superadmin';

  const siteMaintenanceActive = useMemo(() => {
    if (isAdmin) return false;
    if (!statusKnown) return true;
    if (typeof status.siteMaintenanceActiveForUser === 'boolean') {
      return status.siteMaintenanceActiveForUser;
    }
    return Boolean(status.maintenanceMode);
  }, [isAdmin, statusKnown, status]);

  const effectivePages = useMemo(
    () => (isSyncedForUser && status?.effectivePages ? status.effectivePages : null),
    [isSyncedForUser, status]
  );

  const getPageAccess = useCallback(
    (pageKey) => {
      if (!pageKey) {
        return {
          pageKey: '',
          state: 'accessible',
          canVisit: true,
          showInNav: true,
          lockedPro: false,
          previewMode: false,
          adminBypass: false,
          underneathStatus: 'live',
          navTag: null,
          reason: 'ok',
          message: '',
          eta: null,
        };
      }

      if (effectivePages && effectivePages[pageKey]) {
        return effectivePages[pageKey];
      }

      // Admin keeps navigation & route access cleanly if status snapshot hasn't synced yet
      if (isAdmin) {
        const def = APP_PAGE_MAP[pageKey];
        return {
          pageKey,
          state: 'accessible',
          canVisit: true,
          showInNav: !def?.unlistedInNav,
          lockedPro: false,
          previewMode: false,
          adminBypass: false,
          underneathStatus: 'live',
          navTag: null,
          reason: 'ok',
          message: '',
          eta: null,
        };
      }

      return resolveEffectivePageAccess({
        pageKey,
        pageControls: DEFAULT_FALLBACK_CONTROLS,
        siteMaintenance: DEFAULT_FALLBACK_SITE,
        user,
      });
    },
    [effectivePages, isAdmin, user]
  );

  return {
    user,
    authLoading,
    status,
    statusLoading,
    statusFetching,
    statusError: isError,
    statusKnown,
    isSyncedForUser,
    isAdmin,
    siteMaintenanceActive,
    effectivePages,
    getPageAccess,
  };
}
