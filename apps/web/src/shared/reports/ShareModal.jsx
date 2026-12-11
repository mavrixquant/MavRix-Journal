import { useEffect, useMemo, useState } from 'react';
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
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { buildReportCardPayload } from '@mavrix/shared';
import Portal from '@/shared/components/Portal';
import {
  useReportPreview,
  useReportShares,
  useCreateShareLink,
  useRevokeShareLink,
} from '@/shared/api/reports';
import PeriodRangePicker, { formatRangeButtonLabel } from './PeriodRangePicker';
import ReportCardView from './ReportCardView';
import './ReportCardView.css';

const PERIODS = [
  { id: 'all', label: 'All Time' },
  { id: '30d', label: '30D' },
  { id: 'ytd', label: 'YTD' },
];

const PERIOD_BADGE_LABELS = {
  all: 'All Time',
  month: 'This Month',
  '30d': '30D',
  '90d': '90D',
  ytd: 'YTD',
};

function defaultTitleFor(mode, singleTrade, selectedTrades) {
  if (mode === 'trade' && singleTrade) {
    const dir = singleTrade.direction || singleTrade.dir;
    return `${singleTrade.symbol || 'Trade'}${dir ? ` · ${dir}` : ''} Breakdown`;
  }
  if (mode === 'trades') {
    const count = selectedTrades?.length || 0;
    return `${count} Selected ${count === 1 ? 'Trade' : 'Trades'} Report`;
  }
  return 'Trading Report Card';
}

const EMPTY_LIST = Object.freeze([]);

export default function ShareModal({
  isOpen,
  onClose,
  initialMode = 'performance',
  account = null,
  accounts = EMPTY_LIST,
  trades = EMPTY_LIST,
  selectedTrades = EMPTY_LIST,
  singleTrade = null,
  user = null,
  userTagMap = null,
}) {
  const resolvedInitialMode =
    initialMode === 'trades' && selectedTrades?.length === 1
      ? 'trade'
      : initialMode;

  const resolvedSingle =
    resolvedInitialMode === 'trade'
      ? singleTrade || (selectedTrades?.length === 1 ? selectedTrades[0] : null)
      : null;

  const [tab, setTab] = useState('create'); // 'create' | 'links'
  const [mode, setMode] = useState(resolvedInitialMode);
  const [scope, setScope] = useState(account ? 'selected' : 'all');
  const [period, setPeriod] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [hideAmounts, setHideAmounts] = useState(false);
  const [showAccountName, setShowAccountName] = useState(true);
  const [includeTrades, setIncludeTrades] = useState(false);
  const [includeNotes, setIncludeNotes] = useState(false);
  const [snapshotOnly, setSnapshotOnly] = useState(resolvedInitialMode !== 'performance');
  const [title, setTitle] = useState(() =>
    defaultTitleFor(resolvedInitialMode, resolvedSingle, selectedTrades)
  );
  const [copiedId, setCopiedId] = useState(null);

  useEffect(() => {
    if (!isOpen) return;
    const nextMode =
      initialMode === 'trades' && selectedTrades?.length === 1
        ? 'trade'
        : initialMode;
    const nextSingle =
      nextMode === 'trade'
        ? singleTrade || (selectedTrades?.length === 1 ? selectedTrades[0] : null)
        : null;

    setTab('create');
    setMode(nextMode);
    setScope(account ? 'selected' : 'all');
    setPeriod('all');
    setDateFrom('');
    setDateTo('');
    setHideAmounts(false);
    setShowAccountName(true);
    setIncludeTrades(nextMode === 'trades');
    setIncludeNotes(false);
    setSnapshotOnly(nextMode !== 'performance');
    setTitle(defaultTitleFor(nextMode, nextSingle, selectedTrades));
    setCopiedId(null);
  }, [isOpen, initialMode, account, singleTrade, selectedTrades]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const activeTradeIds = useMemo(() => {
    if (mode === 'trade') {
      return resolvedSingle?.id ? [resolvedSingle.id] : [];
    }
    if (mode === 'trades') {
      return (selectedTrades || []).map((t) => t.id).filter(Boolean);
    }
    return [];
  }, [mode, resolvedSingle, selectedTrades]);

  const effectiveAccountId =
    mode === 'performance' && scope === 'selected' ? account?.id || null : null;

  const previewParams = useMemo(
    () => ({
      accountId: effectiveAccountId || undefined,
      shareType: mode,
      period,
      dateFrom: mode === 'performance' && period === 'custom' && dateFrom ? dateFrom : undefined,
      dateTo: mode === 'performance' && period === 'custom' && dateTo ? dateTo : undefined,
      tradeIds: activeTradeIds,
      hideAmounts,
      showAccountName,
      includeTrades: mode === 'trades' ? true : mode === 'trade' ? false : includeTrades,
      includeNotes,
      snapshotOnly,
      title,
    }),
    [
      effectiveAccountId,
      mode,
      period,
      dateFrom,
      dateTo,
      activeTradeIds,
      hideAmounts,
      showAccountName,
      includeTrades,
      includeNotes,
      snapshotOnly,
      title,
    ]
  );

  const canQueryPreview = isOpen && (mode === 'performance' || activeTradeIds.length > 0);
  const { data: serverReport, isLoading: previewLoading } = useReportPreview(previewParams, {
    enabled: canQueryPreview,
  });
  const { data: shares = [], isLoading: sharesLoading } = useReportShares({
    enabled: isOpen,
  });
  const createShare = useCreateShareLink();
  const revokeShare = useRevokeShareLink();

  const localTradesSource = useMemo(() => {
    if (mode === 'trade' && resolvedSingle) return [resolvedSingle];
    if (mode === 'trades' && selectedTrades?.length) return selectedTrades;
    return trades || [];
  }, [mode, resolvedSingle, selectedTrades, trades]);

  const localReport = useMemo(() => {
    if (!isOpen) return null;
    const liveAccounts = (accounts || []).filter((a) => a.type !== 'Backtest');
    const selectedAcc =
      mode === 'performance' && scope === 'selected' ? account : null;
    return buildReportCardPayload({
      user,
      account: selectedAcc,
      accounts: liveAccounts,
      trades: localTradesSource,
      userTagMap,
      shareType: mode,
      period,
      dateFrom,
      dateTo,
      tradeIds: activeTradeIds,
      hideAmounts,
      showAccountName,
      includeTrades: mode === 'trades' ? true : mode === 'trade' ? false : includeTrades,
      includeNotes,
      snapshotOnly,
      title,
    });
  }, [
    isOpen,
    accounts,
    account,
    mode,
    scope,
    user,
    localTradesSource,
    userTagMap,
    period,
    dateFrom,
    dateTo,
    activeTradeIds,
    hideAmounts,
    showAccountName,
    includeTrades,
    includeNotes,
    snapshotOnly,
    title,
  ]);

  if (!isOpen) return null;

  const activeReport = serverReport || localReport;
  const shareOrigin = typeof window !== 'undefined' ? window.location.origin : '';

  const copyShareUrl = async (token, id = 'latest') => {
    const url = `${shareOrigin}/share/${token}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(id);
      toast.success('Public share link copied — anyone with the link can view it');
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      toast.info(`Share link ready: ${url}`);
    }
  };

  const handleCreateAndCopy = async () => {
    if ((mode === 'trade' || mode === 'trades') && activeTradeIds.length === 0) {
      toast.error('No persisted trades selected to share');
      return;
    }
    try {
      const res = await createShare.mutateAsync({
        accountId: effectiveAccountId,
        shareType: mode,
        period,
        dateFrom: mode === 'performance' && period === 'custom' && dateFrom ? dateFrom : null,
        dateTo: mode === 'performance' && period === 'custom' && dateTo ? dateTo : null,
        tradeIds: activeTradeIds,
        hideAmounts,
        showAccountName,
        includeTrades: mode === 'trades' ? true : mode === 'trade' ? false : includeTrades,
        includeNotes,
        snapshotOnly,
        title: title.trim(),
      });
      if (res?.share?.token) {
        await copyShareUrl(res.share.token, res.share.id);
      }
    } catch (err) {
      toast.error(err?.message || 'Failed to create public share link');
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

  const modalTitle =
    mode === 'trade'
      ? 'Share Trade Breakdown'
      : mode === 'trades'
        ? `Share ${activeTradeIds.length} Selected Trades`
        : 'Share Performance Report';

  const cardOptions =
    mode === 'performance'
      ? [
          {
            id: 'includeTrades',
            label: 'Include all trades taken',
            description: 'Append full executed trade ledger to the card',
            checked: includeTrades,
            onChange: setIncludeTrades,
          },
          {
            id: 'hideAmounts',
            label: 'Hide dollar amounts',
            description: 'Share return % and ratios without P&L figures',
            checked: hideAmounts,
            onChange: setHideAmounts,
          },
          {
            id: 'showAccountName',
            label: 'Display account name',
            description: 'Show portfolio name instead of generic account type',
            checked: showAccountName,
            onChange: setShowAccountName,
          },
        ]
      : [
          {
            id: 'hideAmounts',
            label: 'Hide dollar amounts',
            description: 'Show R-multiples and return % without dollar P&L',
            checked: hideAmounts,
            onChange: setHideAmounts,
          },
          {
            id: 'showAccountName',
            label: 'Display account name',
            description: 'Show portfolio name instead of generic account type',
            checked: showAccountName,
            onChange: setShowAccountName,
          },
          {
            id: 'includeNotes',
            label: 'Include trade notes',
            description: 'Attach written trade notes to the shared view',
            checked: includeNotes,
            onChange: setIncludeNotes,
          },
        ];

  return (
    <Portal>
      <div
        className="rc-modal-overlay"
        role="dialog"
        aria-modal="true"
        aria-label={modalTitle}
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose?.();
        }}
      >
        <div className="rc-modal">
          <div className="rc-modal-head no-print">
            <div className="min-w-0">
              <h2 className="rc-modal-title">{modalTitle}</h2>
              <p className="rc-modal-sub">
                Create a verified public link anyone can view without logging in.
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <div className="rc-seg" role="tablist" aria-label="Share studio view">
                <button
                  type="button"
                  role="tab"
                  aria-selected={tab === 'create'}
                  className={`rc-seg-btn${tab === 'create' ? ' is-active' : ''}`}
                  onClick={() => setTab('create')}
                >
                  Create &amp; Preview
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={tab === 'links'}
                  className={`rc-seg-btn${tab === 'links' ? ' is-active' : ''}`}
                  onClick={() => setTab('links')}
                >
                  Active Links ({shares.length})
                </button>
              </div>
              <button
                type="button"
                className="rc-modal-close"
                onClick={onClose}
                aria-label="Close share dialog"
              >
                <X size={16} />
              </button>
            </div>
          </div>

          <div className="rc-modal-body">
            {tab === 'create' ? (
              <div className="rc-shell" style={{ maxWidth: '100%' }}>
                <section className="rc-studio-bar no-print" aria-label="Share Configuration">
                  <div className="rc-controls-row">
                    <div className="rc-controls-inputs">
                      {mode === 'performance' && (
                        <>
                          <div className="rc-control-group">
                            <span className="rc-control-label">Account Scope</span>
                            <div className="rc-seg" role="group" aria-label="Account Scope">
                              <button
                                type="button"
                                className={`rc-seg-btn${scope === 'selected' ? ' is-active' : ''}`}
                                aria-pressed={scope === 'selected'}
                                onClick={() => setScope('selected')}
                              >
                                {account ? account.name : 'Current Account'}
                              </button>
                              <button
                                type="button"
                                className={`rc-seg-btn${scope === 'all' ? ' is-active' : ''}`}
                                aria-pressed={scope === 'all'}
                                onClick={() => setScope('all')}
                              >
                                All Live &amp; Demo
                              </button>
                            </div>
                          </div>

                          <div className="rc-control-group">
                            <span className="rc-control-label">Period</span>
                            <div className="rc-seg" role="group" aria-label="Period">
                              {PERIODS.map((p) => (
                                <button
                                  key={p.id}
                                  type="button"
                                  className={`rc-seg-btn${period === p.id ? ' is-active' : ''}`}
                                  aria-pressed={period === p.id}
                                  onClick={() => setPeriod(p.id)}
                                >
                                  {p.label}
                                </button>
                              ))}
                              <PeriodRangePicker
                                active={period === 'custom'}
                                dateFrom={dateFrom}
                                dateTo={dateTo}
                                onApply={(f, t) => {
                                  setDateFrom(f || '');
                                  setDateTo(t || '');
                                  setPeriod('custom');
                                }}
                                onClear={() => {
                                  setDateFrom('');
                                  setDateTo('');
                                  setPeriod('all');
                                }}
                              />
                            </div>
                          </div>
                        </>
                      )}

                      <div className="rc-control-group">
                        <span className="rc-control-label">Link Mode</span>
                        <div className="rc-seg" role="group" aria-label="Link Mode">
                          <button
                            type="button"
                            className={`rc-seg-btn${snapshotOnly ? ' is-active' : ''}`}
                            aria-pressed={snapshotOnly}
                            onClick={() => setSnapshotOnly(true)}
                            title="Lock numbers as of today so future edits do not alter this link"
                          >
                            Frozen Snapshot
                          </button>
                          <button
                            type="button"
                            className={`rc-seg-btn${!snapshotOnly ? ' is-active' : ''}`}
                            aria-pressed={!snapshotOnly}
                            onClick={() => setSnapshotOnly(false)}
                            title="Reflect future trade updates automatically"
                          >
                            Live Sync
                          </button>
                        </div>
                      </div>

                      <div className="rc-control-group">
                        <label htmlFor="rc-modal-title-input" className="rc-control-label">
                          Card Label
                        </label>
                        <input
                          id="rc-modal-title-input"
                          type="text"
                          maxLength={80}
                          value={title}
                          onChange={(e) => setTitle(e.target.value)}
                          placeholder="Trading Report Card"
                          className="rc-text-input"
                        />
                      </div>
                    </div>

                    <div className="rc-controls-actions">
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
                        <span>{createShare.isPending ? 'Creating...' : 'Create & Copy Link'}</span>
                      </button>
                    </div>
                  </div>

                  <div className="rc-options-divider" />

                  <div className="rc-options-grid" role="group" aria-label="Share visibility options">
                    {cardOptions.map((opt) => (
                      <label
                        key={opt.id}
                        className={`rc-opt-card${opt.checked ? ' is-checked' : ''}`}
                      >
                        <input
                          type="checkbox"
                          checked={opt.checked}
                          onChange={(e) => opt.onChange(e.target.checked)}
                          className="rc-opt-input"
                        />
                        <span className="rc-opt-box" aria-hidden="true">
                          {opt.checked && <Check size={12} strokeWidth={3} />}
                        </span>
                        <span className="rc-opt-copy">
                          <span className="rc-opt-title">{opt.label}</span>
                          <span className="rc-opt-desc">{opt.description}</span>
                        </span>
                      </label>
                    ))}
                  </div>
                </section>

                {previewLoading && !activeReport ? (
                  <div className="rc-card" aria-busy="true">
                    <div className="h-24 w-full animate-pulse rounded-xl bg-white/[0.05]" />
                    <div className="h-28 w-full animate-pulse rounded-xl bg-white/[0.04]" />
                  </div>
                ) : (
                  <ReportCardView report={activeReport} />
                )}
              </div>
            ) : (
              <section className="rc-studio-bar" aria-label="Active Public Links">
                <div className="rc-panel-head">
                  <div className="flex items-center gap-2">
                    <Link2 size={16} color="var(--accent, #E4B45A)" />
                    <h3 className="rc-panel-title">Active Public Links</h3>
                  </div>
                  <span className="rc-panel-note">
                    Anyone with a link can view without logging in
                  </span>
                </div>

                {sharesLoading ? (
                  <span className="rc-panel-note">Loading shared links...</span>
                ) : shares.length === 0 ? (
                  <span className="rc-panel-note">
                    No public links yet. Switch to Create &amp; Preview to generate one.
                  </span>
                ) : (
                  <div className="rc-share-list">
                    {shares.map((s) => {
                      const url = `${shareOrigin}/share/${s.token}`;
                      const typeBadge =
                        s.shareType === 'trade'
                          ? 'Single Trade'
                          : s.shareType === 'trades'
                            ? `${s.tradeCount || s.tradeIds?.length || 0} Trades`
                            : s.period === 'custom'
                              ? formatRangeButtonLabel(s.dateFrom, s.dateTo)
                              : PERIOD_BADGE_LABELS[s.period] || s.period;

                      return (
                        <div key={s.id} className="rc-share-row">
                          <div className="rc-share-meta">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-sm font-semibold text-[#F2F4F8]">{s.title}</span>
                              <span className="rc-tag-badge">{typeBadge}</span>
                              <span className="rc-tag-badge">
                                {s.snapshotOnly ? 'Snapshot' : 'Live'}
                              </span>
                              {s.includeTrades && s.shareType === 'performance' && (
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
                              {copiedId === s.id ? (
                                <Check size={13} color="#18D49E" />
                              ) : (
                                <Copy size={13} />
                              )}
                              <span>{copiedId === s.id ? 'Copied' : 'Copy'}</span>
                            </button>
                            <Link
                              to={`/share/${s.token}`}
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
            )}
          </div>
        </div>
      </div>
    </Portal>
  );
}
