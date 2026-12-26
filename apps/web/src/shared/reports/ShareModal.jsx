import { useEffect, useMemo, useRef, useState } from 'react';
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
  ListChecks,
  Download,
  Monitor,
  Smartphone,
  Globe,
  ShieldCheck,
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
import { useTrades } from '@/shared/api/trades';
import PeriodRangePicker, { formatRangeButtonLabel } from './PeriodRangePicker';
import TradePickerPanel from './TradePickerPanel';
import ReportCardView from './ReportCardView';
import {
  exportPrivacyPngCard,
  exportReportTradesCsv,
  buildSocialShareText,
} from './reportExport';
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

function defaultTitleFor(shareType, pickedTrades) {
  if (shareType === 'trade') {
    const t = pickedTrades?.[0];
    if (t) {
      const dir = t.direction || t.dir;
      return `${t.symbol || 'Trade'}${dir ? ` · ${dir}` : ''} Breakdown`;
    }
    return 'Shared Trade Breakdown';
  }
  if (shareType === 'trades') {
    const count = pickedTrades?.length || 0;
    if (count === 0) return 'Selected Trades Report';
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
  const liveAccounts = useMemo(
    () => (accounts || []).filter((a) => a && a.type !== 'Backtest'),
    [accounts]
  );

  const initialPickIds = useMemo(() => {
    if (initialMode === 'trade') {
      const target = singleTrade || (selectedTrades?.length === 1 ? selectedTrades[0] : null);
      return target?.id ? [target.id] : [];
    }
    if (initialMode === 'trades') {
      return (selectedTrades || []).map((t) => t.id).filter(Boolean);
    }
    return [];
  }, [initialMode, singleTrade, selectedTrades]);

  const initialIsPick =
    initialMode === 'trade' || initialMode === 'trades' || initialPickIds.length > 0;

  const defaultPickerAccountId =
    account?.id ||
    singleTrade?.accountId ||
    selectedTrades?.[0]?.accountId ||
    liveAccounts[0]?.id ||
    '';

  const [tab, setTab] = useState('create'); // 'create' | 'links'
  const [previewDevice, setPreviewDevice] = useState('desktop'); // 'desktop' | 'mobile'
  const [modeChoice, setModeChoice] = useState(initialIsPick ? 'pick' : 'performance');
  const [selectedTradeIds, setSelectedTradeIds] = useState(initialPickIds);
  const [pickerAccountId, setPickerAccountId] = useState(defaultPickerAccountId);
  const [pickerOpen, setPickerOpen] = useState(initialIsPick && initialPickIds.length === 0);

  const [scope, setScope] = useState(account ? 'selected' : 'all');
  const [period, setPeriod] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [hideAmounts, setHideAmounts] = useState(false);
  const [showAccountName, setShowAccountName] = useState(true);
  const [includeTrades, setIncludeTrades] = useState(false);
  const [includeNotes, setIncludeNotes] = useState(false);
  const [includeCalendar, setIncludeCalendar] = useState(true);
  const [includeEquityCurve, setIncludeEquityCurve] = useState(true);
  const [includeBreakdowns, setIncludeBreakdowns] = useState(true);
  const [includeHeatmap, setIncludeHeatmap] = useState(true);
  const [mentorEnabled, setMentorEnabled] = useState(false);
  const [expiresInDays, setExpiresInDays] = useState('');
  const [snapshotOnly, setSnapshotOnly] = useState(initialIsPick);
  const [title, setTitle] = useState(() =>
    defaultTitleFor(
      initialIsPick
        ? initialPickIds.length === 1
          ? 'trade'
          : 'trades'
        : 'performance',
      singleTrade ? [singleTrade] : selectedTrades
    )
  );
  const [copiedId, setCopiedId] = useState(null);
  const [extraTradesById, setExtraTradesById] = useState({});
  const isPro = Boolean(user?.plan === 'pro' || user?.role === 'admin' || user?.role === 'superadmin');

  const titleEditedRef = useRef(false);
  const linkModeEditedRef = useRef(false);

  useEffect(() => {
    if (!isOpen) return;

    let nextIds = [];
    if (initialMode === 'trade') {
      const target = singleTrade || (selectedTrades?.length === 1 ? selectedTrades[0] : null);
      if (target?.id) nextIds = [target.id];
    } else if (initialMode === 'trades') {
      nextIds = (selectedTrades || []).map((t) => t.id).filter(Boolean);
    }

    const isPick = initialMode === 'trade' || initialMode === 'trades' || nextIds.length > 0;
    const nextShareType = isPick
      ? nextIds.length === 1
        ? 'trade'
        : 'trades'
      : 'performance';

    const nextPickedObjs =
      initialMode === 'trade' && singleTrade
        ? [singleTrade]
        : (selectedTrades || []).filter((t) => t?.id && nextIds.includes(t.id));

    titleEditedRef.current = false;
    linkModeEditedRef.current = false;

    setTab('create');
    setPreviewDevice('desktop');
    setModeChoice(isPick ? 'pick' : 'performance');
    setSelectedTradeIds(nextIds);
    setPickerAccountId(
      account?.id ||
        singleTrade?.accountId ||
        selectedTrades?.[0]?.accountId ||
        liveAccounts[0]?.id ||
        ''
    );
    setPickerOpen(isPick && nextIds.length === 0);
    setScope(account ? 'selected' : 'all');
    setPeriod('all');
    setDateFrom('');
    setDateTo('');
    setHideAmounts(false);
    setShowAccountName(true);
    setIncludeTrades(nextShareType === 'trades');
    setIncludeNotes(false);
    setIncludeCalendar(true);
    setIncludeEquityCurve(true);
    setIncludeBreakdowns(true);
    setIncludeHeatmap(true);
    setSnapshotOnly(isPick);
    setTitle(defaultTitleFor(nextShareType, nextPickedObjs));
    setCopiedId(null);
  }, [isOpen, initialMode, account, singleTrade, selectedTrades, liveAccounts]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const pickerQueryAccountId = isOpen && modeChoice === 'pick' ? pickerAccountId || null : null;
  const { data: queriedAccountTrades = EMPTY_LIST, isLoading: pickerTradesLoading } =
    useTrades(pickerQueryAccountId);

  useEffect(() => {
    if (!isOpen) return;
    const batch = [
      ...(trades || []),
      ...(selectedTrades || []),
      ...(singleTrade ? [singleTrade] : []),
      ...(queriedAccountTrades || []),
    ].filter((t) => t && t.id);

    if (batch.length === 0) return;

    setExtraTradesById((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const t of batch) {
        const existing = next[t.id];
        if (!existing || (t.netPnl != null && existing.netPnl == null)) {
          next[t.id] = existing ? { ...t, ...existing, ...t } : t;
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [isOpen, trades, selectedTrades, singleTrade, queriedAccountTrades]);

  const pickerTrades = useMemo(() => {
    const enrichedPassed = new Map();
    for (const t of trades || []) {
      if (t?.id) enrichedPassed.set(t.id, t);
    }
    for (const t of selectedTrades || []) {
      if (t?.id && !enrichedPassed.has(t.id)) enrichedPassed.set(t.id, t);
    }
    if (singleTrade?.id && !enrichedPassed.has(singleTrade.id)) {
      enrichedPassed.set(singleTrade.id, singleTrade);
    }

    if (queriedAccountTrades.length > 0) {
      return queriedAccountTrades.map((t) => enrichedPassed.get(t.id) || t);
    }

    if (!pickerAccountId || pickerAccountId === account?.id) {
      if (trades.length > 0) return trades;
      return [...enrichedPassed.values()];
    }

    return EMPTY_LIST;
  }, [queriedAccountTrades, pickerAccountId, account?.id, trades, selectedTrades, singleTrade]);

  const selectedTradeObjects = useMemo(() => {
    if (selectedTradeIds.length === 0) return EMPTY_LIST;
    const localLookup = new Map();
    for (const t of [
      ...Object.values(extraTradesById),
      ...(queriedAccountTrades || []),
      ...(trades || []),
      ...(selectedTrades || []),
      ...(singleTrade ? [singleTrade] : []),
    ]) {
      if (t?.id) {
        const prev = localLookup.get(t.id);
        localLookup.set(t.id, prev ? { ...prev, ...t } : t);
      }
    }
    return selectedTradeIds.map((id) => localLookup.get(id)).filter(Boolean);
  }, [selectedTradeIds, extraTradesById, queriedAccountTrades, trades, selectedTrades, singleTrade]);

  const effectiveShareType =
    modeChoice === 'performance'
      ? 'performance'
      : selectedTradeIds.length === 1
        ? 'trade'
        : 'trades';

  useEffect(() => {
    if (!isOpen || titleEditedRef.current) return;
    setTitle(defaultTitleFor(effectiveShareType, selectedTradeObjects));
  }, [isOpen, effectiveShareType, selectedTradeObjects]);

  const handleModeChoiceChange = (nextChoice) => {
    if (nextChoice === modeChoice) return;
    setModeChoice(nextChoice);
    if (nextChoice === 'pick') {
      if (selectedTradeIds.length === 0) {
        setPickerOpen(true);
      }
      if (!linkModeEditedRef.current) {
        setSnapshotOnly(true);
      }
    } else if (!linkModeEditedRef.current) {
      setSnapshotOnly(false);
    }
  };

  const activeTradeIds = modeChoice === 'pick' ? selectedTradeIds : EMPTY_LIST;

  const effectiveAccountId =
    effectiveShareType === 'performance' && scope === 'selected' ? account?.id || null : null;

  const resolvedIncludeTrades =
    effectiveShareType === 'trades'
      ? true
      : effectiveShareType === 'trade'
        ? false
        : includeTrades;

  const previewParams = useMemo(
    () => ({
      accountId: effectiveAccountId || undefined,
      shareType: effectiveShareType,
      period,
      dateFrom:
        effectiveShareType === 'performance' && period === 'custom' && dateFrom
          ? dateFrom
          : undefined,
      dateTo:
        effectiveShareType === 'performance' && period === 'custom' && dateTo ? dateTo : undefined,
      tradeIds: activeTradeIds,
      hideAmounts,
      showAccountName,
      includeTrades: resolvedIncludeTrades,
      includeNotes,
      includeCalendar,
      includeEquityCurve,
      includeBreakdowns,
      snapshotOnly,
      title,
    }),
    [
      effectiveAccountId,
      effectiveShareType,
      period,
      dateFrom,
      dateTo,
      activeTradeIds,
      hideAmounts,
      showAccountName,
      resolvedIncludeTrades,
      includeNotes,
      includeCalendar,
      includeEquityCurve,
      includeBreakdowns,
      snapshotOnly,
      title,
    ]
  );

  const canQueryPreview =
    isOpen && (effectiveShareType === 'performance' || activeTradeIds.length > 0);
  const { data: serverReport, isLoading: previewLoading } = useReportPreview(previewParams, {
    enabled: canQueryPreview,
  });
  const { data: shares = [], isLoading: sharesLoading } = useReportShares({
    enabled: isOpen,
  });
  const createShare = useCreateShareLink();
  const revokeShare = useRevokeShareLink();

  const localReport = useMemo(() => {
    if (!isOpen) return null;
    if (modeChoice === 'pick' && selectedTradeObjects.length === 0) return null;

    let selectedAcc = null;
    let scopeAccs = liveAccounts;

    if (modeChoice === 'performance') {
      selectedAcc = scope === 'selected' ? account : null;
    } else {
      const pickedAccIds = [
        ...new Set(selectedTradeObjects.map((t) => t.accountId).filter(Boolean)),
      ];
      if (pickedAccIds.length === 1) {
        selectedAcc =
          liveAccounts.find((a) => a.id === pickedAccIds[0]) ||
          (account?.id === pickedAccIds[0] ? account : null);
      } else if (pickedAccIds.length === 0 && account) {
        selectedAcc = account;
      } else if (pickedAccIds.length > 1) {
        scopeAccs = liveAccounts.filter((a) => pickedAccIds.includes(a.id));
      }
    }

    return buildReportCardPayload({
      user,
      account: selectedAcc,
      accounts: scopeAccs,
      trades: modeChoice === 'pick' ? selectedTradeObjects : trades || [],
      userTagMap,
      shareType: effectiveShareType,
      period,
      dateFrom,
      dateTo,
      tradeIds: activeTradeIds,
      hideAmounts,
      showAccountName,
      includeTrades: resolvedIncludeTrades,
      includeNotes,
      includeCalendar,
      includeEquityCurve,
      includeBreakdowns,
      snapshotOnly,
      title,
    });
  }, [
    isOpen,
    modeChoice,
    selectedTradeObjects,
    liveAccounts,
    scope,
    account,
    user,
    trades,
    userTagMap,
    effectiveShareType,
    period,
    dateFrom,
    dateTo,
    activeTradeIds,
    hideAmounts,
    showAccountName,
    resolvedIncludeTrades,
    includeNotes,
    includeCalendar,
    includeEquityCurve,
    includeBreakdowns,
    snapshotOnly,
    title,
  ]);

  const latestPickerTrade = useMemo(() => {
    if (!pickerTrades.length) return null;
    return [...pickerTrades]
      .filter((t) => t?.id)
      .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')))[0];
  }, [pickerTrades]);

  if (!isOpen) return null;

  const activeReport = serverReport || localReport;
  const shareOrigin = typeof window !== 'undefined' ? window.location.origin : '';
  const activePickerAccount =
    liveAccounts.find((a) => a.id === pickerAccountId) || account || liveAccounts[0] || null;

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

  const copySocialPost = async (shareRow) => {
    const url = `${shareOrigin}/share/${shareRow.token}`;
    const text = buildSocialShareText(
      {
        meta: {
          title: shareRow.title,
          shareType: shareRow.shareType,
          periodLabel:
            shareRow.period === 'custom'
              ? formatRangeButtonLabel(shareRow.dateFrom, shareRow.dateTo)
              : PERIOD_BADGE_LABELS[shareRow.period] || shareRow.period,
        },
        metrics: {},
      },
      url
    );
    try {
      await navigator.clipboard.writeText(text);
      toast.success('Share message & link copied');
    } catch {
      toast.info(url);
    }
  };

  const handleCreateAndCopy = async () => {
    if (modeChoice === 'pick' && activeTradeIds.length === 0) {
      toast.error('Select at least 1 trade to create a share link');
      return;
    }
    try {
      const res = await createShare.mutateAsync({
        accountId: effectiveAccountId,
        shareType: effectiveShareType,
        period,
        dateFrom:
          effectiveShareType === 'performance' && period === 'custom' && dateFrom
            ? dateFrom
            : null,
        dateTo:
          effectiveShareType === 'performance' && period === 'custom' && dateTo ? dateTo : null,
        tradeIds: activeTradeIds,
        hideAmounts,
        showAccountName,
        includeTrades: resolvedIncludeTrades,
        includeNotes,
        includeCalendar,
        includeEquityCurve,
        includeBreakdowns,
        includeHeatmap,
        mentorEnabled: isPro ? mentorEnabled : false,
        expiresInDays: expiresInDays ? Number(expiresInDays) : null,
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
    effectiveShareType === 'trade'
      ? 'Share Trade Breakdown'
      : effectiveShareType === 'trades'
        ? activeTradeIds.length > 0
          ? `Share ${activeTradeIds.length} Selected Trades`
          : 'Share Selected Trades'
        : 'Share Performance Report';

  const privacyOptions = [
    {
      id: 'hideAmounts',
      label: 'Hide dollar amounts',
      description: 'Show return % and ratios without dollar P&L',
      checked: hideAmounts,
      onChange: setHideAmounts,
    },
    {
      id: 'showAccountName',
      label: 'Display account name',
      description: 'Show portfolio name instead of account type',
      checked: showAccountName,
      onChange: setShowAccountName,
    },
    {
      id: 'mentorEnabled',
      label: `Mentor annotations ${!isPro ? '(Pro)' : ''}`,
      description: 'Allow coaches with the link to leave feedback',
      checked: mentorEnabled,
      disabled: !isPro,
      onChange: setMentorEnabled,
    },
  ];

  const sectionOptions =
    effectiveShareType === 'performance'
      ? [
          {
            id: 'includeCalendar',
            label: 'Trading P&L calendar',
            description: 'Interactive monthly calendar with daily totals',
            checked: includeCalendar,
            onChange: setIncludeCalendar,
          },
          {
            id: 'includeTrades',
            label: 'Include all trades taken',
            description: 'Append full executed trade ledger to the card',
            checked: includeTrades,
            onChange: setIncludeTrades,
          },
          {
            id: 'includeEquityCurve',
            label: 'Equity curve & snapshot',
            description: 'Show cumulative curve and execution stats',
            checked: includeEquityCurve,
            onChange: setIncludeEquityCurve,
          },
          {
            id: 'includeBreakdowns',
            label: 'Playbook, symbol & weekday edge',
            description: 'Monthly, instrument, session, playbook & weekday',
            checked: includeBreakdowns,
            onChange: setIncludeBreakdowns,
          },
          {
            id: 'includeHeatmap',
            label: 'Monthly return heatmap',
            description: 'Verified monthly tile grid on tearsheet',
            checked: includeHeatmap,
            onChange: setIncludeHeatmap,
          },
        ]
      : effectiveShareType === 'trades'
        ? [
            {
              id: 'includeCalendar',
              label: 'Trading P&L calendar',
              description: 'Interactive monthly calendar for selected trades',
              checked: includeCalendar,
              onChange: setIncludeCalendar,
            },
            {
              id: 'includeNotes',
              label: 'Include trade notes',
              description: 'Attach written trade notes to shared trades',
              checked: includeNotes,
              onChange: setIncludeNotes,
            },
            {
              id: 'includeBreakdowns',
              label: 'Playbook, symbol & weekday edge',
              description: 'Include instrument, session & playbook breakdowns',
              checked: includeBreakdowns,
              onChange: setIncludeBreakdowns,
            },
          ]
        : [
            {
              id: 'includeNotes',
              label: 'Include trade notes',
              description: 'Attach written trade notes to the shared view',
              checked: includeNotes,
              onChange: setIncludeNotes,
            },
          ];

  const isPickEmpty = modeChoice === 'pick' && activeTradeIds.length === 0;
  const hasPreviewTrades = Boolean(activeReport?.trades?.length > 0);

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
        <div className="rc-modal rc-modal-studio">
          <div className="rc-modal-head no-print">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="rc-modal-title">{modalTitle}</h2>
                <span className="rc-tag-badge is-verified">
                  <Globe size={11} aria-hidden="true" />
                  No Login Required
                </span>
              </div>
              <p className="rc-modal-sub">
                Customize exactly what appears on your public link — anyone with the link can view it instantly.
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

          <div className="rc-modal-body rc-modal-body-studio">
            {tab === 'create' ? (
              <div className="rc-studio-layout">
                {/* Left Settings Inspector */}
                <aside className="rc-studio-inspector no-print" aria-label="Share Configuration">
                  <div className="rc-inspector-scroll">
                    <div className="rc-inspector-section">
                      <span className="rc-control-label">What to Share</span>
                      <div className="rc-seg w-full" role="group" aria-label="Share Mode">
                        <button
                          type="button"
                          className={`rc-seg-btn flex-1 justify-center${modeChoice === 'performance' ? ' is-active' : ''}`}
                          aria-pressed={modeChoice === 'performance'}
                          onClick={() => handleModeChoiceChange('performance')}
                        >
                          Performance Report
                        </button>
                        <button
                          type="button"
                          className={`rc-seg-btn flex-1 justify-center${modeChoice === 'pick' ? ' is-active' : ''}`}
                          aria-pressed={modeChoice === 'pick'}
                          onClick={() => handleModeChoiceChange('pick')}
                        >
                          {selectedTradeIds.length > 0
                            ? `Pick Trades (${selectedTradeIds.length})`
                            : 'Pick Trades'}
                        </button>
                      </div>
                    </div>

                    {modeChoice === 'pick' && (
                      <TradePickerPanel
                        isOpenList={pickerOpen}
                        onToggleList={() => setPickerOpen((v) => !v)}
                        selectedIds={selectedTradeIds}
                        onChangeSelectedIds={setSelectedTradeIds}
                        accounts={liveAccounts}
                        activeAccountId={pickerAccountId}
                        onChangeAccountId={setPickerAccountId}
                        trades={pickerTrades}
                        tradesLoading={pickerTradesLoading}
                        currency={activePickerAccount?.currency || 'USD'}
                      />
                    )}

                    {modeChoice === 'performance' && (
                      <div className="rc-inspector-section">
                        <span className="rc-control-label">Account Scope</span>
                        <div className="rc-seg w-full" role="group" aria-label="Account Scope">
                          <button
                            type="button"
                            className={`rc-seg-btn flex-1 justify-center truncate${scope === 'selected' ? ' is-active' : ''}`}
                            aria-pressed={scope === 'selected'}
                            onClick={() => setScope('selected')}
                          >
                            {account ? account.name : 'Current Account'}
                          </button>
                          <button
                            type="button"
                            className={`rc-seg-btn flex-1 justify-center${scope === 'all' ? ' is-active' : ''}`}
                            aria-pressed={scope === 'all'}
                            onClick={() => setScope('all')}
                          >
                            All Live &amp; Demo
                          </button>
                        </div>

                        <span className="rc-control-label mt-2">Time Period</span>
                        <div className="rc-seg w-full" role="group" aria-label="Period">
                          {PERIODS.map((p) => (
                            <button
                              key={p.id}
                              type="button"
                              className={`rc-seg-btn flex-1 justify-center${period === p.id ? ' is-active' : ''}`}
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
                    )}

                    <div className="rc-inspector-section">
                      <label htmlFor="rc-modal-title-input" className="rc-control-label">
                        Card Label
                      </label>
                      <input
                        id="rc-modal-title-input"
                        type="text"
                        maxLength={80}
                        value={title}
                        onChange={(e) => {
                          const val = e.target.value;
                          titleEditedRef.current = val.trim().length > 0;
                          setTitle(val);
                        }}
                        placeholder="Trading Report Card"
                        className="rc-text-input w-full min-w-0"
                      />

                      <div className="mt-2 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                        <div className="rc-control-group">
                          <span className="rc-control-label">Link Mode</span>
                          <div className="rc-seg w-full" role="group" aria-label="Link Mode">
                            <button
                              type="button"
                              className={`rc-seg-btn flex-1 justify-center px-2${snapshotOnly ? ' is-active' : ''}`}
                              aria-pressed={snapshotOnly}
                              onClick={() => {
                                linkModeEditedRef.current = true;
                                setSnapshotOnly(true);
                              }}
                              title="Lock numbers as of today so future edits do not alter this link"
                            >
                              Frozen
                            </button>
                            <button
                              type="button"
                              className={`rc-seg-btn flex-1 justify-center px-2${!snapshotOnly ? ' is-active' : ''}`}
                              aria-pressed={!snapshotOnly}
                              onClick={() => {
                                linkModeEditedRef.current = true;
                                setSnapshotOnly(false);
                              }}
                              title="Reflect future trade updates automatically"
                            >
                              Live Sync
                            </button>
                          </div>
                        </div>

                        <div className="rc-control-group">
                          <label htmlFor="rc-modal-expiry" className="rc-control-label">
                            Link Expiry
                          </label>
                          <select
                            id="rc-modal-expiry"
                            value={expiresInDays}
                            onChange={(e) => setExpiresInDays(e.target.value)}
                            className="rc-text-input w-full min-w-0"
                          >
                            <option value="">Permanent</option>
                            <option value="7">7 Days</option>
                            <option value="30">30 Days</option>
                            <option value="90">90 Days</option>
                          </select>
                        </div>
                      </div>
                    </div>

                    <div className="rc-inspector-section">
                      <span className="rc-control-label">Sections to Include</span>
                      <div className="rc-options-stack" role="group" aria-label="Sections included">
                        {sectionOptions.map((opt) => (
                          <label
                            key={opt.id}
                            className={`rc-opt-card${opt.checked ? ' is-checked' : ''}${opt.disabled ? ' opacity-50' : ''}`}
                          >
                            <input
                              type="checkbox"
                              checked={opt.checked}
                              disabled={opt.disabled}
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
                    </div>

                    <div className="rc-inspector-section">
                      <span className="rc-control-label">Privacy &amp; Access</span>
                      <div className="rc-options-stack" role="group" aria-label="Share visibility options">
                        {privacyOptions.map((opt) => (
                          <label
                            key={opt.id}
                            className={`rc-opt-card${opt.checked ? ' is-checked' : ''}${opt.disabled ? ' opacity-50' : ''}`}
                          >
                            <input
                              type="checkbox"
                              checked={opt.checked}
                              disabled={opt.disabled}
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
                    </div>

                    {user?.username && (
                      <div className="rc-profile-url-box">
                        <div className="min-w-0">
                          <span className="rc-control-label">Permanent Profile Link</span>
                          <code className="block truncate font-mono text-[11px] text-[#E4B45A]">
                            {shareOrigin}/u/{user.username}/tear-sheet
                          </code>
                        </div>
                        <button
                          type="button"
                          className="rc-mini-btn shrink-0"
                          onClick={async () => {
                            try {
                              await navigator.clipboard.writeText(`${shareOrigin}/u/${user.username}/tear-sheet`);
                              toast.success('Profile tearsheet URL copied');
                            } catch {}
                          }}
                        >
                          <Copy size={12} />
                          Copy
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Sticky Action Footer */}
                  <div className="rc-inspector-footer">
                    <button
                      type="button"
                      className="rc-action-btn is-primary w-full"
                      disabled={createShare.isPending || isPickEmpty}
                      onClick={handleCreateAndCopy}
                    >
                      <Share2 size={15} />
                      <span>{createShare.isPending ? 'Creating...' : 'Create & Copy Link'}</span>
                    </button>
                    <div className="grid grid-cols-3 gap-2">
                      <button
                        type="button"
                        className="rc-mini-btn justify-center"
                        disabled={isPickEmpty || !activeReport}
                        onClick={() => {
                          if (exportPrivacyPngCard(activeReport)) {
                            toast.success('Privacy PNG downloaded (zero USD amounts)');
                          } else {
                            toast.error('Could not render PNG card');
                          }
                        }}
                      >
                        <Download size={13} />
                        <span>PNG</span>
                      </button>
                      <button
                        type="button"
                        className="rc-mini-btn justify-center"
                        disabled={isPickEmpty || !hasPreviewTrades}
                        onClick={() => exportReportTradesCsv(activeReport)}
                      >
                        <Download size={13} />
                        <span>CSV</span>
                      </button>
                      <button
                        type="button"
                        className="rc-mini-btn justify-center"
                        disabled={isPickEmpty}
                        onClick={() => window.print()}
                      >
                        <Printer size={13} />
                        <span>PDF</span>
                      </button>
                    </div>
                  </div>
                </aside>

                {/* Right Live Preview Stage */}
                <section className="rc-studio-preview" aria-label="Live Public Preview">
                  <div className="rc-preview-bar no-print">
                    <div className="flex items-center gap-2 text-xs text-[#9098A9]">
                      <ShieldCheck size={14} color="#18D49E" aria-hidden="true" />
                      <span className="font-semibold text-[#E2E7F0]">Live Public Preview</span>
                      <span className="hidden sm:inline">· Viewable without login</span>
                    </div>

                    <div className="rc-seg" role="group" aria-label="Preview device width">
                      <button
                        type="button"
                        className={`rc-seg-btn${previewDevice === 'desktop' ? ' is-active' : ''}`}
                        onClick={() => setPreviewDevice('desktop')}
                        aria-label="Desktop preview"
                      >
                        <Monitor size={13} />
                        <span>Desktop</span>
                      </button>
                      <button
                        type="button"
                        className={`rc-seg-btn${previewDevice === 'mobile' ? ' is-active' : ''}`}
                        onClick={() => setPreviewDevice('mobile')}
                        aria-label="Mobile preview"
                      >
                        <Smartphone size={13} />
                        <span>Mobile</span>
                      </button>
                    </div>
                  </div>

                  <div className={`rc-preview-canvas${previewDevice === 'mobile' ? ' is-mobile' : ''}`}>
                    {isPickEmpty ? (
                      <div className="rc-empty-preview">
                        <ListChecks size={26} color="var(--accent, #E4B45A)" aria-hidden="true" />
                        <h3 className="text-base font-semibold text-[#F2F4F8]">
                          Select trades to preview your card
                        </h3>
                        <p className="max-w-md text-xs text-[#9098A9]">
                          Select 1 trade for a breakdown card, or select 2 or more trades for a
                          multi-trade performance report.
                        </p>
                        {latestPickerTrade && (
                          <button
                            type="button"
                            className="rc-mini-btn mt-1"
                            onClick={() => setSelectedTradeIds([latestPickerTrade.id])}
                          >
                            Select latest trade ({String(latestPickerTrade.symbol || 'Trade').toUpperCase()})
                          </button>
                        )}
                      </div>
                    ) : previewLoading && !activeReport ? (
                      <div className="rc-card" aria-busy="true">
                        <div className="h-24 w-full animate-pulse rounded-xl bg-white/[0.05]" />
                        <div className="h-28 w-full animate-pulse rounded-xl bg-white/[0.04]" />
                      </div>
                    ) : (
                      <ReportCardView report={activeReport} />
                    )}
                  </div>
                </section>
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
                  <div className="rc-empty-preview py-10">
                    <Link2 size={22} color="var(--accent, #E4B45A)" aria-hidden="true" />
                    <p className="text-sm font-semibold text-[#F2F4F8]">No public links yet</p>
                    <p className="text-xs text-[#9098A9]">
                      Switch to Create &amp; Preview to generate a verified share link.
                    </p>
                  </div>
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
                              {s.expiresAt && (
                                <span className="rc-tag-badge">
                                  Exp {new Date(s.expiresAt).toLocaleDateString()}
                                </span>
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
                            <button
                              type="button"
                              className="rc-mini-btn"
                              onClick={() => copySocialPost(s)}
                              title="Copy share message with link"
                            >
                              <Share2 size={13} />
                              <span>Post</span>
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
