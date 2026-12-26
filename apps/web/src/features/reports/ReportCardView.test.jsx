import React from 'react';
globalThis.React = React;
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import ReportCardView from '@/shared/reports/ReportCardView';
import PublicReportCardPage from './PublicReportCardPage';
import { MaintenanceGate } from '@/app/router/MaintenanceGate';
import { AuthProvider } from '@/app/providers/AuthProvider';

const SAMPLE_REPORT = {
  trader: {
    displayName: 'Alex Mercer',
    firstName: 'Alex',
    lastName: 'Mercer',
    username: 'amercer',
    photoUrl: 'https://cdn.example.com/alex.jpg',
  },
  meta: {
    title: 'Q1 Execution Report',
    period: 'all',
    periodLabel: 'All Time',
    accountName: 'Apex 150K Eval',
    accountType: 'Live',
    currency: 'USD',
    hideAmounts: false,
    showAccountName: true,
    firstTradeDate: '2026-03-01',
    lastTradeDate: '2026-03-10',
    generatedAt: '2026-03-10T12:00:00.000Z',
  },
  metrics: {
    tradeCount: 24,
    wins: 16,
    losses: 8,
    breakeven: 0,
    winRate: 66.7,
    profitFactor: 2.35,
    isInfinitePF: false,
    payoffRatio: 1.55,
    netPnl: 4250.5,
    netPct: 4.25,
    avgWin: 380,
    avgLoss: -220,
    expectancy: 177.1,
    expectancyPct: 0.18,
    maxDrawdown: -540,
    maxDrawdownPct: -0.54,
    bestTradePnl: 1200,
    worstTradePnl: -350,
    bestWinStreak: 5,
    worstLossStreak: 2,
    avgHoldMinutes: 34,
    avgExecutionScore: 4.5,
    score: 88,
    grade: 'A',
    summary: 'High-discipline edge with strong profit factor.',
  },
  equityCurve: [
    { i: 1, date: '2026-03-01', pct: 1.0, pnl: 1000 },
    { i: 2, date: '2026-03-05', pct: 4.25, pnl: 4250.5 },
  ],
  monthlyReturns: [
    { month: '2026-03', trades: 24, wins: 16, winRate: 66.7, netPnl: 4250.5, netPct: 4.25 },
  ],
  topSymbols: [
    { symbol: 'NQ', trades: 18, wins: 12, winRate: 66.7, netPnl: 3400, netPct: 3.4 },
  ],
  sessionBreakdown: [
    { session: 'NY AM', trades: 16, wins: 11, winRate: 68.8, netPnl: 3100, netPct: 3.1 },
  ],
  recentForm: ['W', 'W', 'L', 'W'],
};

describe('ReportCardView & PublicReportCardPage', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('displays trader profile picture and full name prominently as the main heading', () => {
    render(<ReportCardView report={SAMPLE_REPORT} />);

    const heading = screen.getByRole('heading', { level: 1, name: 'Alex Mercer' });
    expect(heading).toBeInTheDocument();
    expect(screen.getByText('@amercer')).toBeInTheDocument();

    const img = screen.getByRole('img', { name: 'Alex Mercer' });
    expect(img).toHaveAttribute('src', 'https://cdn.example.com/alex.jpg');
    expect(img).toHaveAttribute('referrerpolicy', 'no-referrer');

    // Graceful fallback to initials if the profile image fails to load
    fireEvent.error(img);
    expect(screen.queryByRole('img', { name: 'Alex Mercer' })).not.toBeInTheDocument();
    expect(screen.getByText('AM')).toBeInTheDocument();
  });

  it('masks dollar fields cleanly when hideAmounts is true', () => {
    render(
      <ReportCardView
        report={{
          ...SAMPLE_REPORT,
          meta: { ...SAMPLE_REPORT.meta, hideAmounts: true },
          metrics: {
            ...SAMPLE_REPORT.metrics,
            netPnl: null,
            avgWin: null,
            avgLoss: null,
            maxDrawdown: null,
            expectancy: null,
          },
        }}
      />
    );

    expect(screen.getByText('Amounts Hidden')).toBeInTheDocument();
    expect(screen.getAllByText('+4.25%').length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByText(/\+\$4,250\.50/)).not.toBeInTheDocument();
  });

  it('allows anyone with the public link token to load and view the report card without login', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ report: SAMPLE_REPORT }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    );
    const qc = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/report/PublicShareToken123456']}>
          <Routes>
            <Route path="/report/:token" element={<PublicReportCardPage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );

    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 1, name: 'Alex Mercer' })).toBeInTheDocument();
    });
    expect(screen.getByText(/No Login Required/i)).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Alex Mercer' })).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/api/reports/public/PublicShareToken123456'),
      expect.objectContaining({ credentials: 'omit' })
    );
  });

  it('renders an informative unavailable card when a shared link is revoked or 404', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ error: 'Report card not found or link has been revoked' }), {
        status: 404,
        headers: { 'Content-Type': 'application/json' },
      })
    );
    const qc = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/report/RevokedShareToken123456']}>
          <Routes>
            <Route path="/report/:token" element={<PublicReportCardPage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );

    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 1, name: 'Report Card Unavailable' })).toBeInTheDocument();
    });
  });

  it('renders the All Trades Taken ledger when includeTrades is enabled and filters wins/losses', () => {
    render(
      <ReportCardView
        report={{
          ...SAMPLE_REPORT,
          meta: { ...SAMPLE_REPORT.meta, includeTrades: true },
          trades: [
            {
              index: 1,
              date: '2026-03-01',
              entryTime: '09:35',
              exitTime: '10:05',
              durationMinutes: 30,
              symbol: 'NQ',
              direction: 'Long',
              strategyName: 'ORB Reclaim',
              session: 'NY AM',
              outcome: 'W',
              netPnl: 1200,
              netPct: 1.2,
              executionScore: 5,
            },
            {
              index: 2,
              date: '2026-03-02',
              entryTime: '10:15',
              exitTime: '10:30',
              durationMinutes: 15,
              symbol: 'ES',
              direction: 'Short',
              strategyName: 'VWAP Fade',
              session: 'NY AM',
              outcome: 'L',
              netPnl: -350,
              netPct: -0.35,
              executionScore: 3,
            },
          ],
        }}
      />
    );

    expect(screen.getByRole('heading', { level: 2, name: 'All Trades Taken' })).toBeInTheDocument();
    expect(screen.getByText('ORB Reclaim')).toBeInTheDocument();
    expect(screen.getByText('VWAP Fade')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Wins (1)' }));
    expect(screen.getByText('ORB Reclaim')).toBeInTheDocument();
    expect(screen.queryByText('VWAP Fade')).not.toBeInTheDocument();
  });

  it('never redirects first-visit public /report/:token links to /maintenance or landing page even if status check fails', async () => {
    sessionStorage.clear();
    vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const url = String(input);
      if (url.includes('/api/system/status') || url.includes('/api/auth/refresh')) {
        return Promise.resolve(new Response(JSON.stringify({ error: 'Cold start' }), { status: 503 }));
      }
      if (url.includes('/api/reports/public/YP_DSQyc1QsXnQx0ZHEHe3izK0t27Erg')) {
        return Promise.resolve(
          new Response(JSON.stringify({ report: SAMPLE_REPORT }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          })
        );
      }
      return Promise.resolve(new Response('{}', { status: 404 }));
    });

    const qc = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <QueryClientProvider client={qc}>
        <AuthProvider>
          <MemoryRouter initialEntries={['/report/YP_DSQyc1QsXnQx0ZHEHe3izK0t27Erg']}>
            <MaintenanceGate>
              <Routes>
                <Route path="/" element={<div>Landing Page</div>} />
                <Route path="/maintenance" element={<div>Maintenance Screen</div>} />
                <Route path="/report/:token" element={<PublicReportCardPage />} />
              </Routes>
            </MaintenanceGate>
          </MemoryRouter>
        </AuthProvider>
      </QueryClientProvider>
    );

    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 1, name: 'Alex Mercer' })).toBeInTheDocument();
    });
    expect(screen.queryByText('Maintenance Screen')).not.toBeInTheDocument();
    expect(screen.queryByText('Landing Page')).not.toBeInTheDocument();
  });

  it('bypasses MaintenanceGate for /share/:token public routes on cold-start failure', async () => {
    sessionStorage.clear();
    vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const url = String(input);
      if (url.includes('/api/system/status') || url.includes('/api/auth/refresh')) {
        return Promise.resolve(new Response(JSON.stringify({ error: 'Cold start' }), { status: 503 }));
      }
      if (url.includes('/api/reports/public/ShareRouteToken1234567890abcd')) {
        return Promise.resolve(
          new Response(JSON.stringify({ report: SAMPLE_REPORT }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          })
        );
      }
      return Promise.resolve(new Response('{}', { status: 404 }));
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    render(
      <QueryClientProvider client={qc}>
        <AuthProvider>
          <MemoryRouter initialEntries={['/share/ShareRouteToken1234567890abcd']}>
            <MaintenanceGate>
              <Routes>
                <Route path="/" element={<div>Landing Page</div>} />
                <Route path="/maintenance" element={<div>Maintenance Screen</div>} />
                <Route path="/share/:token" element={<PublicReportCardPage />} />
              </Routes>
            </MaintenanceGate>
          </MemoryRouter>
        </AuthProvider>
      </QueryClientProvider>
    );

    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 1, name: 'Alex Mercer' })).toBeInTheDocument();
    });
    expect(screen.queryByText('Maintenance Screen')).not.toBeInTheDocument();
  });

  it('renders single-trade breakdown view with order levels, R-multiple, and opt-in notes', () => {
    render(
      <ReportCardView
        report={{
          ...SAMPLE_REPORT,
          meta: {
            ...SAMPLE_REPORT.meta,
            shareType: 'trade',
            title: 'NQ · Long Breakdown',
            includeNotes: true,
          },
          singleTrade: {
            date: '2026-03-08',
            entryTime: '09:40',
            exitTime: '10:10',
            durationMinutes: 30,
            symbol: 'NQ',
            direction: 'Long',
            strategyName: 'ORB Reclaim',
            session: 'NY AM',
            outcome: 'W',
            entryPrice: 20100,
            exitPrice: 20160,
            stopLoss: 20080,
            takeProfit: 20160,
            quantity: 2,
            realizedR: 3,
            netPnl: 2388,
            netPct: 2.39,
            executionScore: 5,
            adherencePct: 100,
            adherenceSummary: '2/2 rules',
            behaviorTags: ['Followed Plan'],
            customTags: ['NY Open'],
            notes: 'Clean retest hold above VWAP.',
          },
        }}
      />
    );

    expect(screen.getByText('Order Execution Levels')).toBeInTheDocument();
    expect(screen.getByText('+3.00R')).toBeInTheDocument();
    expect(screen.getByText('ORB Reclaim')).toBeInTheDocument();
    expect(screen.getByText('Clean retest hold above VWAP.')).toBeInTheDocument();
  });

  it('renders the interactive Trading P&L Calendar, drills down on day click, and respects hideAmounts', () => {
    const calendarReport = {
      ...SAMPLE_REPORT,
      meta: { ...SAMPLE_REPORT.meta, includeCalendar: true, includeTrades: true },
      dailyReturns: [
        {
          date: '2026-03-03',
          trades: 2,
          wins: 2,
          losses: 0,
          breakeven: 0,
          winRate: 100,
          netPnl: 1250,
          netPct: 1.25,
          symbols: ['NQ'],
        },
        {
          date: '2026-03-04',
          trades: 1,
          wins: 0,
          losses: 1,
          breakeven: 0,
          winRate: 0,
          netPnl: -300,
          netPct: -0.3,
          symbols: ['ES'],
        },
      ],
      trades: [
        {
          index: 1,
          date: '2026-03-03',
          entryTime: '09:35',
          symbol: 'NQ',
          direction: 'Long',
          strategyName: 'ORB Reclaim',
          outcome: 'W',
          netPnl: 1250,
          netPct: 1.25,
        },
      ],
    };

    const { rerender } = render(<ReportCardView report={calendarReport} />);

    expect(screen.getByRole('heading', { level: 2, name: 'Trading P&L Calendar' })).toBeInTheDocument();
    const dayBtn = screen.getByRole('button', { name: /Mar 3, 2026/i });
    fireEvent.click(dayBtn);
    expect(screen.getByRole('region', { name: /Details for 2026-03-03/i })).toBeInTheDocument();

    rerender(
      <ReportCardView
        report={{
          ...calendarReport,
          meta: { ...calendarReport.meta, hideAmounts: true },
          dailyReturns: calendarReport.dailyReturns.map((d) => ({ ...d, netPnl: null })),
        }}
      />
    );
    expect(screen.queryByText(/\+\$1,250\.00/)).not.toBeInTheDocument();
    expect(screen.getAllByText(/\+1\.25%/).length).toBeGreaterThanOrEqual(1);

    rerender(
      <ReportCardView
        report={{
          ...calendarReport,
          meta: { ...calendarReport.meta, includeCalendar: false },
        }}
      />
    );
    expect(screen.queryByRole('heading', { level: 2, name: 'Trading P&L Calendar' })).not.toBeInTheDocument();
  });
});
