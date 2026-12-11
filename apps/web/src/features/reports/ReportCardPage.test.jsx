import React from 'react';
globalThis.React = React;
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const mockCreateShare = vi.fn();
const previewCalls = [];

vi.mock('@/app/providers/AuthProvider', () => ({
  useAuth: () => ({
    user: {
      firstName: 'Alex',
      lastName: 'Mercer',
      username: 'amercer',
    },
  }),
}));

vi.mock('@/app/providers/AppProvider', () => ({
  useAppContext: () => ({
    state: {
      accounts: [{ id: 'acc-1', name: 'Apex 150K', type: 'Live', currency: 'USD', balance: 100000 }],
    },
  }),
}));

vi.mock('@/app/providers/useDashboardAccount', () => ({
  useDashboardAccount: () => ({ accountId: 'acc-1' }),
}));

vi.mock('@/app/layout/PageHeaderProvider', () => ({
  usePageHeader: () => {},
}));

vi.mock('@/shared/api', () => ({
  useReportPreview: (params) => {
    previewCalls.push(params);
    return { data: null, isLoading: false, isError: true };
  },
  useReportShares: () => ({ data: [], isLoading: false }),
  useCreateShareLink: () => ({ mutateAsync: mockCreateShare, isPending: false }),
  useRevokeShareLink: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useTrades: () => ({
    data: [
      { date: '2026-03-02', symbol: 'NQ', pnl: 500, commission: 0 },
      { date: '2026-03-10', symbol: 'ES', pnl: 250, commission: 0 },
    ],
  }),
}));

const { default: ReportCardPage } = await import('./ReportCardPage');

describe('ReportCardPage studio controls', () => {
  afterEach(() => {
    cleanup();
    previewCalls.length = 0;
    mockCreateShare.mockReset();
  });

  it('renders trimmed period presets without Month/90D and opens selectable Date Range picker', () => {
    render(
      <MemoryRouter>
        <ReportCardPage />
      </MemoryRouter>
    );

    expect(screen.getByRole('button', { name: 'All Time' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '30D' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'YTD' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'This Month' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Last 90 Days' })).not.toBeInTheDocument();

    const rangeBtn = screen.getByRole('button', { name: /Date Range/i });
    fireEvent.click(rangeBtn);

    const fromInput = screen.getByLabelText('From');
    const toInput = screen.getByLabelText('To');
    fireEvent.change(fromInput, { target: { value: '2026-03-05' } });
    fireEvent.change(toInput, { target: { value: '2026-03-12' } });
    fireEvent.click(screen.getByRole('button', { name: 'Apply Range' }));

    const latestPreview = previewCalls[previewCalls.length - 1];
    expect(latestPreview.period).toBe('custom');
    expect(latestPreview.dateFrom).toBe('2026-03-05');
    expect(latestPreview.dateTo).toBe('2026-03-12');
    expect(screen.getByRole('button', { name: /Mar 5 – Mar 12, 2026/i })).toBeInTheDocument();
  });

  it('renders the 3 option cards with working accessible checkboxes', () => {
    render(
      <MemoryRouter>
        <ReportCardPage />
      </MemoryRouter>
    );

    const includeTradesCheckbox = screen.getByRole('checkbox', { name: /Include all trades taken/i });
    const hideAmountsCheckbox = screen.getByRole('checkbox', { name: /Hide dollar amounts/i });
    const showAccountCheckbox = screen.getByRole('checkbox', { name: /Display account name/i });

    expect(includeTradesCheckbox).not.toBeChecked();
    expect(hideAmountsCheckbox).not.toBeChecked();
    expect(showAccountCheckbox).toBeChecked();

    fireEvent.click(includeTradesCheckbox);
    expect(includeTradesCheckbox).toBeChecked();
    expect(screen.getByRole('heading', { level: 2, name: 'All Trades Taken' })).toBeInTheDocument();

    fireEvent.click(hideAmountsCheckbox);
    expect(hideAmountsCheckbox).toBeChecked();
    expect(screen.getByText('Amounts Hidden')).toBeInTheDocument();
  });
});
