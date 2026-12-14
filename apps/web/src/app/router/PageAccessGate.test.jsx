import React from 'react';
globalThis.React = React;
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const mockUsePageAccess = vi.fn();

vi.mock('@/app/providers/usePageAccess', () => ({
  usePageAccess: () => mockUsePageAccess(),
}));

vi.mock('@/app/providers/AuthProvider', () => ({
  useAuth: () => ({
    user: mockUsePageAccess().user,
    loading: false,
  }),
}));

import PageAccessGate from './PageAccessGate';

function renderGate(pageKey, feature = 'Feature') {
  return render(
    <MemoryRouter>
      <PageAccessGate pageKey={pageKey} feature={feature}>
        <div>Live Protected Content</div>
      </PageAccessGate>
    </MemoryRouter>
  );
}

describe('PageAccessGate', () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('renders custom maintenance status screen when page is in maintenance', () => {
    mockUsePageAccess.mockReturnValue({
      user: { id: 'u1', role: 'user', plan: 'pro' },
      authLoading: false,
      statusLoading: false,
      statusFetching: false,
      statusError: false,
      isSyncedForUser: true,
      getPageAccess: () => ({
        state: 'maintenance',
        canVisit: false,
        message: 'Upgrading trade database indices',
        eta: '2026-12-20T15:30:00.000Z',
      }),
    });

    renderGate('journal.logs', 'Trade Logs');
    expect(screen.getByText('Trade Logs is under maintenance')).toBeInTheDocument();
    expect(screen.getByText('Upgrading trade database indices')).toBeInTheDocument();
    expect(screen.getByText(/Estimated return:/i)).toBeInTheDocument();
    expect(screen.queryByText('Live Protected Content')).not.toBeInTheDocument();
  });

  it('renders in-development status screen when page is locked in development', () => {
    mockUsePageAccess.mockReturnValue({
      user: { id: 'u1', role: 'user', plan: 'pro' },
      authLoading: false,
      statusLoading: false,
      statusFetching: false,
      statusError: false,
      isSyncedForUser: true,
      getPageAccess: () => ({
        state: 'in_development',
        canVisit: false,
        message: 'Monte Carlo v2 coming next sprint',
        eta: null,
      }),
    });

    renderGate('quant.monteCarlo', 'Monte Carlo');
    expect(screen.getByText('Monte Carlo is in development')).toBeInTheDocument();
    expect(screen.getByText('Monte Carlo v2 coming next sprint')).toBeInTheDocument();
    expect(screen.queryByText('Live Protected Content')).not.toBeInTheDocument();
  });

  it('renders unavailable screen when page is disabled or blocked for user', () => {
    mockUsePageAccess.mockReturnValue({
      user: { id: 'u1', role: 'user', plan: 'pro' },
      authLoading: false,
      statusLoading: false,
      statusFetching: false,
      statusError: false,
      isSyncedForUser: true,
      getPageAccess: () => ({
        state: 'hidden',
        canVisit: false,
        message: '',
        eta: null,
      }),
    });

    renderGate('journal.notebook', 'Notebook');
    expect(screen.getByText('Notebook is currently unavailable')).toBeInTheDocument();
    expect(screen.queryByText('Live Protected Content')).not.toBeInTheDocument();
  });

  it('renders PlanGate fallback when page requires PRO plan', () => {
    mockUsePageAccess.mockReturnValue({
      user: { id: 'u1', role: 'user', plan: 'free' },
      authLoading: false,
      statusLoading: false,
      statusFetching: false,
      statusError: false,
      isSyncedForUser: true,
      getPageAccess: () => ({
        state: 'plan_required',
        canVisit: false,
        lockedPro: true,
      }),
    });

    renderGate('quant.backtester', 'Backtester');
    expect(screen.getByText('Backtester requires PRO')).toBeInTheDocument();
    expect(screen.queryByText('Live Protected Content')).not.toBeInTheDocument();
  });

  it('renders children and preview notice for allowlisted beta tester', () => {
    mockUsePageAccess.mockReturnValue({
      user: { id: 'u-beta', role: 'user', plan: 'free' },
      authLoading: false,
      statusLoading: false,
      statusFetching: false,
      statusError: false,
      isSyncedForUser: true,
      getPageAccess: () => ({
        state: 'accessible',
        canVisit: true,
        previewMode: true,
        adminBypass: false,
        underneathStatus: 'in_development',
      }),
    });

    renderGate('journal.notebook', 'Notebook');
    expect(screen.getByText(/Beta Preview/i)).toBeInTheDocument();
    expect(screen.getByText('Live Protected Content')).toBeInTheDocument();
  });
});
