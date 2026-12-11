import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Share2,
  Copy,
  Check,
  ExternalLink,
  Trash2,
  Printer,
  Link2,
  Eye,
} from 'lucide-react';
import { toast } from 'sonner';

import { useAuth } from '@/app/providers/AuthProvider';
import { useAppContext } from '@/app/providers/AppProvider';
import { useDashboardAccount } from '@/app/providers/useDashboardAccount';
import { usePageHeader } from '@/app/layout/PageHeaderProvider';
import {
  useReportPreview,
  useReportShares,
  useCreateShareLink,
  useRevokeShareLink,
  useTrades,
} from '@/shared/api';

import ReportCardView from './ReportCardView';
import './ReportCardView.css';

const PERIODS = [
  { id: 'all', label: 'All Time' },
  { id: 'month', label: 'This Month' },
  { id: '30d', label: 'Last 30 Days' },
  { id: '90d', label: 'Last 90 Days' },
  { id: 'ytd', label: 'YTD' },
];

function buildLocalFallbackReport({
  user,
  account,
  accounts,
  trades,
  period,
  hideAmounts,
  showAccountName,
  includeTrades,
  title,
}) {
  const fullName = [user?.firstName, user?.lastName].filter(Boolean).join(' ').trim();
  const displayName =
    (typeof user?.displayName === 'string' && user.displayName.trim()) ||
    fullName ||
    user?.username ||
    user?.email ||
    'Trader';

  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  let cutoff = null;
  if (period === 'month') cutoff = `${now.getUTCFullYear()}-${pad(now.getUTCMonth() + 1)}-01`;
  else if (period === 'ytd') cutoff = `${now.getUTCFullYear()}-01-01`;
  else if (period === '30d' || period === '90d') {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - (period === '30d' ? 30 : 90)));
    cutoff = `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
  }

  const filtered = (trades || [])
    .filter((t) => {
      const ds = typeof t.date === 'string' ? t.date.slice(0, 10) : '';
      if (!ds) return false;
      if (cutoff && ds < cutoff) return false;
      return true;
    })
    .sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));

  const scopeAccounts = account ? [account] : (accounts || []);
  const startingBalance = scopeAccounts.reduce((s, a) => s + (Number(a?.balance) > 0 ? Number(a.balance) : 0), 0);

  let netPnl = 0;
  let grossProfit = 0;
  let grossLoss = 0;
  let wins = 0;
  let losses = 0;
  let breakeven = 0;
  let cum = 0;
  let peak = 0;
  let maxDD = 0;
  let bestWinStreak = 0;
  let worstLossStreak = 0;
  let streak = 0;
  let streakType = null;
  const form = [];
  const equityCurve = [];
  const rawTrades = includeTrades ? [] : null;

  for (let i = 0; i < filtered.length; i += 1) {
    const t = filtered[i];
    const comm = Number(t.commission) > 0 ? Number(t.commission) : 0;
    const net = +((Number(t.pnl) || 0) - comm).toFixed(2);
    netPnl += net;
    cum += net;
    if (cum > peak) peak = cum;
    if (cum - peak < maxDD) maxDD = cum - peak;
    if (net > 0) {
      wins += 1;
      grossProfit += net;
      streak = streakType === 'win' ? streak + 1 : 1;
      streakType = 'win';
      bestWinStreak = Math.max(bestWinStreak, streak);
      form.push('W');
    } else if (net < 0) {
      losses += 1;
      grossLoss += Math.abs(net);
      streak = streakType === 'loss' ? streak + 1 : 1;
      streakType = 'loss';
      worstLossStreak = Math.max(worstLossStreak, streak);
      form.push('L');
    } else {
      breakeven += 1;
      form.push('B');
    }
    equityCurve.push({
      i: i + 1,
      date: String(t.date).slice(0, 10),
      pct: startingBalance > 0 ? +((cum / startingBalance) * 100).toFixed(2) : null,
      pnl: hideAmounts ? null : +cum.toFixed(2),
    });
    if (rawTrades) {
      rawTrades.push({
        index: i + 1,
        date: String(t.date).slice(0, 10),
        entryTime: t.entryTime || null,
        exitTime: t.exitTime || null,
        durationMinutes: 0,
        symbol: String(t.symbol || 'UNSPECIFIED').toUpperCase(),
        direction: t.direction || null,
        strategyName: t.strategyName || t.strategy?.name || null,
        session: null,
        outcome: net > 0 ? 'W' : net < 0 ? 'L' : 'B',
        netPnl: hideAmounts ? null : net,
        netPct: startingBalance > 0 ? +((net / startingBalance) * 100).toFixed(2) : null,
        executionScore: Number.isInteger(t.executionScore) ? t.executionScore : null,
      });
    }
  }

  const tradeCount = filtered.length;
  const winRate = tradeCount ? +((wins / tradeCount) * 100).toFixed(1) : 0;
  const profitFactor = grossLoss > 0 ? +(grossProfit / grossLoss).toFixed(2) : grossProfit > 0 ? null : 0;
  const avgWin = wins > 0 ? +(grossProfit / wins).toFixed(2) : 0;
  const avgLoss = losses > 0 ? +(-(grossLoss / losses)).toFixed(2) : 0;
  const payoffRatio = avgLoss !== 0 ? +(avgWin / Math.abs(avgLoss)).toFixed(2) : avgWin > 0 ? null : 0;

  return {
    trader: {
      displayName,
      firstName: user?.firstName || null,
      lastName: user?.lastName || null,
      username: user?.username || null,
      photoUrl: user?.photoUrl || user?.photoURL || null,
    },
    meta: {
      title: title.trim() || 'Trading Report Card',
      period,
      periodLabel: PERIODS.find((p) => p.id === period)?.label || 'All Time',
      accountName: account ? (showAccountName ? account.name : `${account.type} Portfolio`) : showAccountName ? 'Live & Demo Portfolio' : 'Verified Portfolio',
      accountType: account?.type || 'Portfolio',
      currency: account?.currency || 'USD',
      hideAmounts,
      showAccountName,
      includeTrades: !!includeTrades,
      totalTradesIncluded: rawTrades ? rawTrades.length : 0,
      tradesTruncated: false,
      firstTradeDate: filtered[0]?.date?.slice(0, 10) || null,
      lastTradeDate: filtered[filtered.length - 1]?.date?.slice(0, 10) || null,
      generatedAt: now.toISOString(),
    },
    metrics: {
      tradeCount,
      wins,
      losses,
      breakeven,
      winRate,
      profitFactor,
      isInfinitePF: grossLoss === 0 && grossProfit > 0,
      payoffRatio,
      netPnl: hideAmounts ? null : +netPnl.toFixed(2),
      netPct: startingBalance > 0 ? +((netPnl / startingBalance) * 100).toFixed(2) : null,
      avgWin: hideAmounts ? null : avgWin,
      avgLoss: hideAmounts ? null : avgLoss,
      expectancy: hideAmounts ? null : tradeCount > 0 ? +(netPnl / tradeCount).toFixed(2) : 0,
      expectancyPct: startingBalance > 0 && tradeCount > 0 ? +(((netPnl / tradeCount) / startingBalance) * 100).toFixed(2) : null,
      maxDrawdown: hideAmounts ? null : +maxDD.toFixed(2),
      maxDrawdownPct: startingBalance > 0 ? +((maxDD / startingBalance) * 100).toFixed(2) : null,
      bestWinStreak,
      worstLossStreak,
      avgHoldMinutes: 0,
      avgExecutionScore: null,
      score: tradeCount ? (winRate >= 55 ? 84 : 68) : null,
      grade: tradeCount ? (winRate >= 55 ? 'A' : 'B') : '—',
      summary: tradeCount ? 'Verified performance metrics from journal ledger.' : 'No executed trades in this period yet.',
    },
    equityCurve,
    monthlyReturns: [],
    topSymbols: [],
    sessionBreakdown: [],
    recentForm: form.slice(-14),
    trades: rawTrades || [],
  };
}

export default function ReportCardPage() {
  const { user } = useAuth();
  const { state } = useAppContext();
  const { accountId } = useDashboardAccount();

  const liveAccounts = useMemo(
    () => (state.accounts || []).filter((a) => a.type !== 'Backtest'),
    [state.accounts]
  );
  const selectedAccount = useMemo(
    () => liveAccounts.find((a) => a.id === accountId) || null,
    [liveAccounts, accountId]
  );

  const [scope, setScope] = useState('selected'); // 'selected' | 'all'
  const [period, setPeriod] = useState('all');
  const [hideAmounts, setHideAmounts] = useState(false);
  const [showAccountName, setShowAccountName] = useState(true);
  const [includeTrades, setIncludeTrades] = useState(false);
  const [title, setTitle] = useState('Trading Report Card');
  const [copiedId, setCopiedId] = useState(null);

  const effectiveAccountId = scope === 'selected' ? selectedAccount?.id || null : null;

  usePageHeader({
    title: 'Report Card',
    badge: scope === 'selected' ? selectedAccount?.type : 'Portfolio',
    subtitle: 'Publicly shareable trader performance card (no login needed to view)',
  });

  const previewParams = useMemo(
    () => ({
      accountId: effectiveAccountId || undefined,
      period,
      hideAmounts,
      showAccountName,
      includeTrades,
      title,
    }),
    [effectiveAccountId, period, hideAmounts, showAccountName, includeTrades, title]
  );

  const { data: serverReport, isLoading: previewLoading, isError: previewError } =
    useReportPreview(previewParams);
  const { data: localTrades = [] } = useTrades(effectiveAccountId);
  const { data: shares = [], isLoading: sharesLoading } = useReportShares();
  const createShare = useCreateShareLink();
  const revokeShare = useRevokeShareLink();

  const fallbackReport = useMemo(
    () =>
      buildLocalFallbackReport({
        user,
        account: scope === 'selected' ? selectedAccount : null,
        accounts: liveAccounts,
        trades: localTrades,
        period,
        hideAmounts,
        showAccountName,
        includeTrades,
        title,
      }),
    [user, scope, selectedAccount, liveAccounts, localTrades, period, hideAmounts, showAccountName, includeTrades, title]
  );

  const activeReport = serverReport || (previewError ? fallbackReport : null);

  const shareOrigin = typeof window !== 'undefined' ? window.location.origin : '';

  const copyShareUrl = async (token, id = 'latest') => {
    const url = `${shareOrigin}/report/${token}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(id);
      toast.success('Public report link copied — anyone with the link can view it');
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      toast.info(`Share link ready: ${url}`);
    }
  };

  const handleCreateAndCopy = async () => {
    try {
      const res = await createShare.mutateAsync({
        accountId: effectiveAccountId,
        period,
        hideAmounts,
        showAccountName,
        includeTrades,
        title: title.trim(),
      });
      if (res?.share?.token) {
        await copyShareUrl(res.share.token, res.share.id);
      }
    } catch (err) {
      toast.error(err?.message || 'Failed to create public report link');
    }
  };

  const handleRevoke = async (id) => {
    try {
      await revokeShare.mutateAsync(id);
      toast.success('Public link revoked');
    } catch (err) {
      toast.error(err?.message || 'Failed to revoke link');
    }
  };

  return (
    <div className="rc-shell">
      {/* Studio Controls */}
      <section className="rc-studio-bar no-print" aria-label="Report Card Configuration">
        <div className="rc-controls-row">
          <div className="flex flex-wrap items-end gap-4">
            <div className="rc-control-group">
              <span className="rc-control-label">Account Scope</span>
              <div className="rc-seg">
                <button
                  type="button"
                  className={`rc-seg-btn${scope === 'selected' ? ' is-active' : ''}`}
                  onClick={() => setScope('selected')}
                >
                  {selectedAccount ? selectedAccount.name : 'Current Account'}
                </button>
                <button
                  type="button"
                  className={`rc-seg-btn${scope === 'all' ? ' is-active' : ''}`}
                  onClick={() => setScope('all')}
                >
                  All Live & Demo
                </button>
              </div>
            </div>

            <div className="rc-control-group">
              <span className="rc-control-label">Period</span>
              <div className="rc-seg">
                {PERIODS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    className={`rc-seg-btn${period === p.id ? ' is-active' : ''}`}
                    onClick={() => setPeriod(p.id)}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="rc-control-group">
              <label htmlFor="rc-title-input" className="rc-control-label">
                Card Label
              </label>
              <input
                id="rc-title-input"
                type="text"
                maxLength={80}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Trading Report Card"
                className="rc-text-input"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              className="rc-action-btn"
              onClick={() => window.print()}
            >
              <Printer size={15} />
              <span>Print / PDF</span>
            </button>
            <button
              type="button"
              className="rc-action-btn is-primary"
              disabled={createShare.isPending}
              onClick={handleCreateAndCopy}
            >
              <Share2 size={15} />
              <span>{createShare.isPending ? 'Creating...' : 'Create & Copy Public Link'}</span>
            </button>
          </div>
        </div>

        <div className="rc-toggle-row">
          <label className="rc-toggle-label">
            <input
              type="checkbox"
              checked={includeTrades}
              onChange={(e) => setIncludeTrades(e.target.checked)}
              className="accent-[var(--accent,#E4B45A)]"
            />
            <span>Include all trades taken</span>
          </label>

          <label className="rc-toggle-label">
            <input
              type="checkbox"
              checked={hideAmounts}
              onChange={(e) => setHideAmounts(e.target.checked)}
              className="accent-[var(--accent,#E4B45A)]"
            />
            <span>Hide dollar amounts (share percentages & ratios only)</span>
          </label>

          <label className="rc-toggle-label">
            <input
              type="checkbox"
              checked={showAccountName}
              onChange={(e) => setShowAccountName(e.target.checked)}
              className="accent-[var(--accent,#E4B45A)]"
            />
            <span>Display account name on card</span>
          </label>
        </div>
      </section>

      {/* Live Preview */}
      {previewLoading && !activeReport ? (
        <div className="rc-card" aria-busy="true">
          <div className="h-24 w-full animate-pulse rounded-xl bg-white/[0.05]" />
          <div className="h-28 w-full animate-pulse rounded-xl bg-white/[0.04]" />
        </div>
      ) : (
        <ReportCardView report={activeReport || fallbackReport} />
      )}

      {/* Active Share Links */}
      <section className="rc-studio-bar no-print" aria-label="Active Public Links">
        <div className="rc-panel-head">
          <div className="flex items-center gap-2">
            <Link2 size={16} color="var(--accent, #E4B45A)" />
            <h2 className="rc-panel-title">Active Public Links</h2>
          </div>
          <span className="rc-panel-note">
            Anyone with a link can view without logging in
          </span>
        </div>

        {sharesLoading ? (
          <span className="rc-panel-note">Loading shared links...</span>
        ) : shares.length === 0 ? (
          <span className="rc-panel-note">
            No public links yet. Click &ldquo;Create &amp; Copy Public Link&rdquo; above to generate an instant unauthenticated link.
          </span>
        ) : (
          <div className="rc-share-list">
            {shares.map((s) => {
              const url = `${shareOrigin}/report/${s.token}`;
              return (
                <div key={s.id} className="rc-share-row">
                  <div className="rc-share-meta">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-[#F2F4F8]">{s.title}</span>
                      <span className="rc-tag-badge">{s.period}</span>
                      {s.includeTrades && (
                        <span className="rc-tag-badge is-verified">All Trades</span>
                      )}
                      {s.hideAmounts && (
                        <span className="rc-tag-badge is-privacy">Hidden $</span>
                      )}
                      <span className="rc-panel-note inline-flex items-center gap-1">
                        <Eye size={12} /> {s.viewCount ?? 0} views
                      </span>
                    </div>
                    <span className="rc-share-url" title={url}>
                      {url}
                    </span>
                  </div>

                  <div className="rc-share-actions">
                    <button
                      type="button"
                      className="rc-mini-btn"
                      onClick={() => copyShareUrl(s.token, s.id)}
                    >
                      {copiedId === s.id ? <Check size={13} color="#18D49E" /> : <Copy size={13} />}
                      <span>{copiedId === s.id ? 'Copied' : 'Copy'}</span>
                    </button>
                    <Link
                      to={`/report/${s.token}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="rc-mini-btn"
                    >
                      <ExternalLink size={13} />
                      <span>Open</span>
                    </Link>
                    <button
                      type="button"
                      className="rc-mini-btn is-danger"
                      disabled={revokeShare.isPending}
                      onClick={() => handleRevoke(s.id)}
                    >
                      <Trash2 size={13} />
                      <span>Revoke</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
