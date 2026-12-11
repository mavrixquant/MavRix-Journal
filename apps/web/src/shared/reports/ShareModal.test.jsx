import React from 'react';
globalThis.React = React;
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

vi.mock('@/shared/api/reports', () => ({
  useReportPreview: () => ({ data: null, isLoading: false }),
  useReportShares: () => ({
    data: [
      {
        id: 'share-1',
        token: 'DemoToken1234567890abcdef',
        shareType: 'trade',
        title: 'NQ · Long Breakdown',
        period: 'all',
        snapshotOnly: true,
        includeTrades: false,
        hideAmounts: false,
        viewCount: 3,
      },
    ],
    isLoading: false,
  }),
  useCreateShareLink: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useRevokeShareLink: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));

const { default: ShareModal } = await import('./ShareModal');

const ACCOUNT = {
  id: 'acc-1',
  name: 'Apex 150K',
  type: 'Live',
  currency: 'USD',
  balance: 100000,
};

const TRADES = [
  {
    id: 't-1',
    date: '2026-03-08',
    entry: '09:40',
    exit: '10:10',
    symbol: 'NQ',
    dir: 'Long',
    entryPrice: 20100,
    exitPrice: 20150,
    stopLoss: 20075,
    takeProfit: 20150,
    pnl: 1000,
    commission: 10,
    notes: 'Clean opening drive.',
  },
  {
    id: 't-2',
    date: '2026-03-09',
    entry: '10:00',
    exit: '10:30',
    symbol: 'ES',
    dir: 'Short',
    pnl: -300,
    commission: 8,
  },
];

function renderModal(props) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <ShareModal
          isOpen={true}
          onClose={vi.fn()}
          account={ACCOUNT}
          accounts={[ACCOUNT]}
          trades={TRADES}
          user={{ firstName: 'Alex', lastName: 'Mercer', username: 'amercer' }}
          {...props}
        />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

describe('ShareModal', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('renders performance mode with custom period picker and 3 option cards', () => {
    renderModal({ initialMode: 'performance' });

    expect(screen.getByRole('heading', { level: 2, name: 'Share Performance Report' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'All Time' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '30D' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'YTD' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Date Range' })).toBeInTheDocument();
    expect(screen.getByText('Include all trades taken')).toBeInTheDocument();
    expect(screen.getByText('Hide dollar amounts')).toBeInTheDocument();
    expect(screen.getByText('Display account name')).toBeInTheDocument();
  });

  it('renders single-trade breakdown mode and switches to Active Links tab', () => {
    renderModal({ initialMode: 'trade', singleTrade: TRADES[0] });

    expect(screen.getByRole('heading', { level: 2, name: 'Share Trade Breakdown' })).toBeInTheDocument();
    expect(screen.getByText('Include trade notes')).toBeInTheDocument();
    expect(screen.getByText('Order Execution Levels')).toBeInTheDocument();
    expect(screen.getByText('Private trade notes hidden.')).toBeInTheDocument();

    fireEvent.click(screen.getByLabelText(/Include trade notes/i));
    expect(screen.getByText('Clean opening drive.')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: /Active Links \(1\)/i }));
    expect(screen.getByText('NQ · Long Breakdown')).toBeInTheDocument();
    expect(screen.getByText('Single Trade')).toBeInTheDocument();
  });

  it('renders multi-trade selection mode with selected trade count', () => {
    renderModal({ initialMode: 'trades', selectedTrades: TRADES });

    expect(screen.getByRole('heading', { level: 2, name: 'Share 2 Selected Trades' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'All Trades Taken' })).toBeInTheDocument();
  });
});
