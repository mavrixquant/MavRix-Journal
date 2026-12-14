import { useEffect, useRef } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/app/providers/AuthProvider';
import { useSystemStatus } from '@/shared/api/systemStatus';
import { BootLoader } from '@/shared/ui/boot-loader';

const PUBLIC_ROUTES = new Set([
  '/',
  '/maintenance',
  '/login',
  '/forgot-password',
  '/2fa-verify',
  '/verify-email',
  '/set-username',
]);

export function MaintenanceGate({ children }) {
  const location = useLocation();
  const queryClient = useQueryClient();
  const { user, loading: authLoading } = useAuth();
  const {
    data: status,
    isLoading: statusLoading,
    isFetching: statusFetching,
    isError,
  } = useSystemStatus();

  // Re-fetch user-scoped /api/system/status immediately whenever authenticated user changes
  const userSignature = user ? `${user.id}:${user.role}:${user.plan}` : 'anon';
  const prevSigRef = useRef(null);
  useEffect(() => {
    if (authLoading) return;
    if (prevSigRef.current === null) {
      prevSigRef.current = userSignature;
      return;
    }
    if (prevSigRef.current !== userSignature) {
      prevSigRef.current = userSignature;
      queryClient.invalidateQueries({ queryKey: ['system-status'] });
    }
  }, [authLoading, userSignature, queryClient]);

  const isPublicReport =
    location.pathname.startsWith('/report/') ||
    location.pathname.startsWith('/share/') ||
    location.pathname.startsWith('/u/');

  // Public shared report links skip global site maintenance bounce
  // and enforce their own public.reports page rule inside PageAccessGate.
  if (isPublicReport) {
    return children;
  }

  const waitingForUserSync =
    !authLoading &&
    Boolean(user) &&
    statusFetching &&
    !isError &&
    (status?.evaluatedForUserId || null) !== (user?.id || null);

  if (statusLoading || authLoading || waitingForUserSync) {
    return <BootLoader label="Loading" />;
  }

  const isAdmin = user?.role === 'superadmin' || user?.role === 'admin';
  const statusKnown = !isError && Boolean(status) && typeof status === 'object';

  const maintenanceOn = isAdmin
    ? false
    : statusKnown
      ? typeof status.siteMaintenanceActiveForUser === 'boolean'
        ? status.siteMaintenanceActiveForUser
        : Boolean(status.maintenanceMode)
      : true;

  // Left maintenance while user is on /maintenance -> restore original path or send home.
  if ((statusKnown || isAdmin) && !maintenanceOn && location.pathname === '/maintenance') {
    const returnTo =
      typeof location.state?.from === 'string' &&
      location.state.from.startsWith('/') &&
      !location.state.from.startsWith('/maintenance')
        ? location.state.from
        : '/';
    return <Navigate to={returnTo} replace />;
  }

  if (isAdmin) return children;
  if (statusKnown && !maintenanceOn) return children;
  if (PUBLIC_ROUTES.has(location.pathname)) return children;

  const from = `${location.pathname}${location.search || ''}${location.hash || ''}`;
  return (
    <Navigate
      to="/maintenance"
      replace
      state={from && from !== '/' ? { from } : undefined}
    />
  );
}