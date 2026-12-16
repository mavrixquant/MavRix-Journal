import { useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  Globe2,
  AlertTriangle,
  Lock,
  BookmarkPlus,
  RefreshCw,
  ArrowLeftRight,
  RotateCcw,
} from 'lucide-react';
import { toast } from 'sonner';
import { computeCurrencyStrength } from '@mavrix/shared';

import { usePageHeader } from '@/app/layout/PageHeaderProvider';
import { useAuth } from '@/app/providers/AuthProvider';
import { isProUser } from '@/features/plan/PlanGate';
import {
  getLiveFxStrength,
  pushLevelsToDailyNotebook,
  useLiveFxStrength,
  useMacroCorrelations,
} from '@/shared/api/proFeatures';
import { useMavePageController } from '@/features/mave/lib/mavePageBridge';

import './MacroCorrelationsPage.css';

const CURRENCY_LABELS = {
  USD: 'US Dollar',
  EUR: 'Euro',
  GBP: 'British Pound',
  JPY: 'Japanese Yen',
  CHF: 'Swiss Franc',
  CAD: 'Canadian Dollar',
  AUD: 'Australian Dollar',
  NZD: 'New Zealand Dollar',
};

const PAIR_PRESETS = {
  default: [
    { pair: 'EURUSD', changePct: 0.38 },
    { pair: 'GBPUSD', changePct: 0.52 },
    { pair: 'USDJPY', changePct: -0.45 },
    { pair: 'AUDUSD', changePct: 0.29 },
    { pair: 'USDCAD', changePct: -0.22 },
    { pair: 'USDCHF', changePct: -0.18 },
    { pair: 'NZDUSD', changePct: 0.16 },
    { pair: 'EURJPY', changePct: -0.07 },
    { pair: 'GBPJPY', changePct: 0.08 },
    { pair: 'EURGBP', changePct: -0.14 },
  ],
  usd_bid: [
    { pair: 'EURUSD', changePct: -0.72 },
    { pair: 'GBPUSD', changePct: -0.64 },
    { pair: 'USDJPY', changePct: 0.85 },
    { pair: 'AUDUSD', changePct: -0.91 },
    { pair: 'USDCAD', changePct: 0.58 },
    { pair: 'USDCHF', changePct: 0.62 },
    { pair: 'NZDUSD', changePct: -0.84 },
    { pair: 'EURJPY', changePct: 0.12 },
    { pair: 'GBPJPY', changePct: 0.20 },
    { pair: 'EURGBP', changePct: -0.08 },
  ],
  risk_on: [
    { pair: 'EURUSD', changePct: 0.44 },
    { pair: 'GBPUSD', changePct: 0.49 },
    { pair: 'USDJPY', changePct: 0.34 },
    { pair: 'AUDUSD', changePct: 0.94 },
    { pair: 'USDCAD', changePct: -0.61 },
    { pair: 'USDCHF', changePct: 0.22 },
    { pair: 'NZDUSD', changePct: 0.82 },
    { pair: 'EURJPY', changePct: 0.78 },
    { pair: 'GBPJPY', changePct: 0.83 },
    { pair: 'EURGBP', changePct: -0.05 },
  ],
  flat: [
    { pair: 'EURUSD', changePct: 0 },
    { pair: 'GBPUSD', changePct: 0 },
    { pair: 'USDJPY', changePct: 0 },
    { pair: 'AUDUSD', changePct: 0 },
    { pair: 'USDCAD', changePct: 0 },
    { pair: 'USDCHF', changePct: 0 },
    { pair: 'NZDUSD', changePct: 0 },
    { pair: 'EURJPY', changePct: 0 },
    { pair: 'GBPJPY', changePct: 0 },
    { pair: 'EURGBP', changePct: 0 },
  ],
};

// Standard institutional FX quotation priority (higher = base currency)
const FX_PRIORITY = { EUR: 8, GBP: 7, AUD: 6, NZD: 5, USD: 4, CAD: 3, CHF: 2, JPY: 1 };

function formatCanonicalFxPair(strongCur, weakCur) {
  if (!strongCur || !weakCur || strongCur === weakCur) return null;
  if ((FX_PRIORITY[strongCur] || 0) >= (FX_PRIORITY[weakCur] || 0)) {
    return { pair: `${strongCur}${weakCur}`, bias: 'Long' };
  }
  return { pair: `${weakCur}${strongCur}`, bias: 'Short' };
}

const CATALOG_TICKERS = [
  'NQ',
  'ES',
  'YM',
  'RTY',
  'DXY',
  'EURUSD',
  'GBPUSD',
  'USDJPY',
  'GC',
  'CL',
  'BTCUSD',
  'ETHUSD',
];

// Empirical multi-year cross-asset daily return baseline for instant reference & overlap math
const BENCHMARK_CORR = {
  'NQ|ES': 0.92,
  'NQ|YM': 0.78,
  'NQ|RTY': 0.74,
  'ES|YM': 0.89,
  'ES|RTY': 0.82,
  'YM|RTY': 0.79,
  'NQ|DXY': -0.44,
  'ES|DXY': -0.47,
  'YM|DXY': -0.39,
  'RTY|DXY': -0.42,
  'EURUSD|DXY': -0.94,
  'GBPUSD|DXY': -0.86,
  'USDJPY|DXY': 0.72,
  'GC|DXY': -0.58,
  'CL|DXY': -0.31,
  'BTCUSD|DXY': -0.36,
  'ETHUSD|DXY': -0.34,
  'EURUSD|GBPUSD': 0.81,
  'EURUSD|USDJPY': -0.64,
  'GBPUSD|USDJPY': -0.55,
  'EURUSD|GC': 0.56,
  'GBPUSD|GC': 0.48,
  'USDJPY|GC': -0.51,
  'EURUSD|NQ': 0.41,
  'EURUSD|ES': 0.45,
  'USDJPY|NQ': -0.18,
  'USDJPY|ES': -0.14,
  'GC|NQ': 0.24,
  'GC|ES': 0.26,
  'GC|CL': 0.22,
  'CL|ES': 0.34,
  'CL|NQ': 0.25,
  'BTCUSD|ETHUSD': 0.88,
  'BTCUSD|NQ': 0.48,
  'BTCUSD|ES': 0.44,
  'ETHUSD|NQ': 0.46,
  'ETHUSD|ES': 0.42,
};

function lookupBenchmarkCorr(a, b) {
  if (a === b) return 1;
  const k1 = `${a}|${b}`;
  const k2 = `${b}|${a}`;
  if (BENCHMARK_CORR[k1] != null) return BENCHMARK_CORR[k1];
  if (BENCHMARK_CORR[k2] != null) return BENCHMARK_CORR[k2];
  return 0.08;
}

function buildBenchmarkMatrix(symbols) {
  const matrix = symbols.map((rowSym) =>
    symbols.map((colSym) => lookupBenchmarkCorr(rowSym, colSym))
  );
  const highCorrelations = [];
  for (let i = 0; i < symbols.length; i++) {
    for (let j = i + 1; j < symbols.length; j++) {
      const r = matrix[i][j];
      if (Math.abs(r) >= 0.75) {
        highCorrelations.push({
          pairA: symbols[i],
          pairB: symbols[j],
          correlation: r,
          direction: r > 0 ? 'positive' : 'inverse',
        });
      }
    }
  }
  return {
    symbols,
    matrix,
    highCorrelations: highCorrelations.sort((a, b) => Math.abs(b.correlation) - Math.abs(a.correlation)),
  };
}

function classifyCorr(r) {
  if (r == null) return { label: 'Insufficient Data', note: 'Not enough overlapping bars.', tone: '#9098A9' };
  const abs = Math.abs(r);
  if (abs >= 0.75) {
    return r > 0
      ? {
          label: 'Extreme Positive Overlap',
          note: 'Entering the same direction on both tickers effectively doubles your beta risk.',
          tone: '#18D49E',
        }
      : {
          label: 'Strong Inverse Mirror',
          note: 'Same-direction entries act as partial natural hedges; opposite directions double exposure.',
          tone: '#F45866',
        };
  }
  if (abs >= 0.4) {
    return r > 0
      ? {
          label: 'Moderate Positive Coupling',
          note: 'Meaningful shared macro driver; size down combined exposure during high-volatility sessions.',
          tone: '#18D49E',
        }
      : {
          label: 'Moderate Inverse Coupling',
          note: 'Tends to move opposite over multi-week swings; watch USD or rates correlation.',
          tone: '#F45866',
        };
  }
  return {
    label: 'Low / Uncorrelated',
    note: 'Independent return streams providing real portfolio diversification.',
    tone: '#4DA6FF',
  };
}

function formatSpotPrice(pair, price) {
  const num = Number(price);
  if (price == null || !Number.isFinite(num)) return '—';
  return num.toFixed(String(pair).endsWith('JPY') ? 3 : 5);
}

function formatClockTime(iso) {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export default function MacroCorrelationsPage() {
  const { user } = useAuth();
  const isPro = isProUser(user);
  const queryClient = useQueryClient();

  usePageHeader({
    title: 'Currency Strength & Macro Matrix',
    subtitle: 'Automated 8-currency relative momentum & cross-asset Pearson correlations',
  });

  // Suite A.5: Currency Strength controls (automated live feed by default + optional simulator)
  const [fxMode, setFxMode] = useState('live');
  const [refreshingFx, setRefreshingFx] = useState(false);
  const [presetKey, setPresetKey] = useState('default');
  const [manualPairs, setManualPairs] = useState(PAIR_PRESETS.default);
  const [selectedCurrency, setSelectedCurrency] = useState(null);
  const [savingNotebook, setSavingNotebook] = useState(false);

  // Correlation Matrix controls
  const [lookbackDays, setLookbackDays] = useState(60);
  const [activeSyms, setActiveSyms] = useState(['NQ', 'ES', 'DXY', 'EURUSD', 'USDJPY', 'GC', 'CL', 'BTCUSD']);
  const [customSymInput, setCustomSymInput] = useState('');
  const [matrixMode, setMatrixMode] = useState('auto'); // 'auto' | 'benchmark'
  const [selectedCell, setSelectedCell] = useState({ row: 'NQ', col: 'ES' });

  // Double-Risk Overlap Checker
  const [legA, setLegA] = useState({ symbol: 'NQ', dir: 'Long' });
  const [legB, setLegB] = useState({ symbol: 'ES', dir: 'Long' });

  const fxQuery = useLiveFxStrength({ enabled: fxMode === 'live' });

  const macroQuery = useMacroCorrelations({
    symbols: activeSyms,
    lookbackDays,
    enabled: isPro,
  });

  const liveFxPairs = fxQuery.data?.pairs || [];
  const liveFxAvailable = Boolean(
    fxMode === 'live' && liveFxPairs.length > 0 && fxQuery.data?.source !== 'unavailable'
  );
  const fxLoading = fxMode === 'live' && fxQuery.isLoading && !fxQuery.data;
  const fxUpdatedLabel = formatClockTime(fxQuery.data?.updatedAt);

  const strengthRows = useMemo(() => {
    if (fxMode === 'live') {
      return liveFxAvailable ? fxQuery.data?.currencyStrength || [] : [];
    }
    return computeCurrencyStrength(manualPairs);
  }, [fxMode, liveFxAvailable, fxQuery.data, manualPairs]);

  const strongest = strengthRows[0];
  const weakest = strengthRows[strengthRows.length - 1];

  const topDivergences = useMemo(() => {
    if (strengthRows.length < 2) return [];
    const combos = [
      [strengthRows[0], strengthRows[strengthRows.length - 1]],
      [strengthRows[0], strengthRows[strengthRows.length - 2]],
      [strengthRows[1], strengthRows[strengthRows.length - 1]],
    ];
    return combos
      .map(([strong, weak]) => {
        const formatted = formatCanonicalFxPair(strong?.currency, weak?.currency);
        if (!formatted) return null;
        return {
          ...formatted,
          strong: strong.currency,
          weak: weak.currency,
          spread: Number((strong.strengthScore - weak.strengthScore).toFixed(1)),
        };
      })
      .filter(Boolean);
  }, [strengthRows]);

  const liveCorr = macroQuery.data?.correlation;
  const hasLiveMatrix = Boolean(isPro && liveCorr?.symbols?.length >= 2);
  const showingLiveMatrix = hasLiveMatrix && matrixMode !== 'benchmark';

  const activeMatrix = useMemo(() => {
    if (showingLiveMatrix) return liveCorr;
    return buildBenchmarkMatrix(activeSyms);
  }, [showingLiveMatrix, liveCorr, activeSyms]);

  const activeSymbolsList = activeMatrix?.symbols || activeSyms;

  const resolvedCellRow = activeSymbolsList.includes(selectedCell.row)
    ? selectedCell.row
    : activeSymbolsList[0] || 'NQ';
  const resolvedCellCol =
    activeSymbolsList.includes(selectedCell.col) && selectedCell.col !== resolvedCellRow
      ? selectedCell.col
      : activeSymbolsList.find((s) => s !== resolvedCellRow) || resolvedCellRow;

  const resolvedLegASym = activeSymbolsList.includes(legA.symbol)
    ? legA.symbol
    : activeSymbolsList[0] || 'NQ';
  const resolvedLegBSym = activeSymbolsList.includes(legB.symbol)
    ? legB.symbol
    : activeSymbolsList.find((s) => s !== resolvedLegASym) || resolvedLegASym;

  // Keep overlap checker symbols valid when symbols change
  const corrValueFor = (symA, symB) => {
    const i = activeSymbolsList.indexOf(symA);
    const j = activeSymbolsList.indexOf(symB);
    if (i >= 0 && j >= 0 && activeMatrix?.matrix?.[i]?.[j] != null) {
      return activeMatrix.matrix[i][j];
    }
    return lookupBenchmarkCorr(symA, symB);
  };

  const inspectedCorr = corrValueFor(resolvedCellRow, resolvedCellCol);
  const inspectedInfo = classifyCorr(inspectedCorr);

  const overlapPairCorr = corrValueFor(resolvedLegASym, resolvedLegBSym);
  const dirSign = (legA.dir === legB.dir ? 1 : -1) * overlapPairCorr;
  const effectiveMultiplier = Math.max(0, Math.sqrt(Math.max(0, 2 + 2 * dirSign)));

  const handleRefreshFx = async () => {
    if (refreshingFx) return;
    setRefreshingFx(true);
    try {
      const fresh = await getLiveFxStrength({ refresh: true });
      queryClient.setQueryData(['quant', 'fx-strength'], fresh);
      if (fresh?.source === 'unavailable' || !fresh?.pairs?.length) {
        toast.info('Live FX feed returned no quotes right now.');
      }
    } catch (err) {
      toast.error(err?.message || 'Failed to refresh live FX feed');
    } finally {
      setRefreshingFx(false);
    }
  };

  const applyPreset = (key) => {
    setPresetKey(key);
    setManualPairs(PAIR_PRESETS[key].map((p) => ({ ...p })));
  };

  const updatePair = (pair, raw) => {
    setPresetKey('custom');
    const num = Number(raw);
    setManualPairs((prev) =>
      prev.map((p) => (p.pair === pair ? { ...p, changePct: Number.isFinite(num) ? num : 0 } : p))
    );
  };

  const handleToggleSymbol = (sym) => {
    setActiveSyms((prev) => {
      if (prev.includes(sym)) {
        if (prev.length <= 2) {
          toast.info('Select at least 2 symbols for the correlation matrix.');
          return prev;
        }
        return prev.filter((s) => s !== sym);
      }
      if (prev.length >= 12) {
        toast.info('Maximum 12 symbols allowed in the matrix.');
        return prev;
      }
      return [...prev, sym];
    });
  };

  const handleAddCustomSymbol = (e) => {
    e.preventDefault();
    const sym = customSymInput.trim().toUpperCase().replace(/[^A-Z0-9.=_-]/g, '');
    if (!sym) return;
    if (activeSyms.includes(sym)) {
      toast.info(`${sym} is already in your matrix.`);
      setCustomSymInput('');
      return;
    }
    if (activeSyms.length >= 12) {
      toast.info('Maximum 12 symbols allowed in the matrix.');
      return;
    }
    setActiveSyms((prev) => [...prev, sym]);
    setCustomSymInput('');
  };

  const handlePushTopPairToNotebook = async () => {
    if (savingNotebook || topDivergences.length === 0) return;
    setSavingNotebook(true);
    try {
      await pushLevelsToDailyNotebook({
        symbol: topDivergences[0].pair,
        levels: topDivergences.map((d) => ({
          label: `FX Divergence (${d.bias})`,
          price: `${d.spread.toFixed(1)} spread`,
          note: `${d.strong} vs ${d.weak} relative strength`,
        })),
      });
      toast.success(`Logged ${topDivergences[0].pair} strength bias to Today's Notebook`);
    } catch (err) {
      toast.error(err?.message || 'Failed to save to Notebook');
    } finally {
      setSavingNotebook(false);
    }
  };

  const cellClass = (val, isDiag) => {
    if (isDiag) return 'mcm-cell-btn mcm-cell-diag';
    if (val == null) return 'mcm-cell-btn mcm-cell-neutral';
    if (val >= 0.7) return 'mcm-cell-btn mcm-cell-pos-hi';
    if (val >= 0.35) return 'mcm-cell-btn mcm-cell-pos-md';
    if (val <= -0.7) return 'mcm-cell-btn mcm-cell-neg-hi';
    if (val <= -0.35) return 'mcm-cell-btn mcm-cell-neg-md';
    return 'mcm-cell-btn mcm-cell-neutral';
  };

  const topDiv = topDivergences[0];

  useMavePageController('macro_correlations', {
    label: 'Currency Strength & Macro Matrix',
    getState: () => ({
      fxMode,
      presetKey,
      selectedCurrency,
      lookbackDays,
      matrixMode,
      activeSyms,
      strongestCurrency: strongest?.currency || null,
      weakestCurrency: weakest?.currency || null,
      topDivergence: topDiv ? `${topDiv.pair} (${topDiv.bias})` : null,
      isPro,
    }),
    actions: {
      set_mode: ({ mode } = {}) => {
        const clean = String(mode || '').trim().toLowerCase();
        if (!['live', 'simulator'].includes(clean)) {
          return { ok: false, error: 'mode must be live or simulator.' };
        }
        setFxMode(clean);
        return { ok: true, summary: `Switched FX Strength mode to ${clean}` };
      },
      set_preset: ({ preset } = {}) => {
        const clean = String(preset || '').trim().toLowerCase();
        if (!PAIR_PRESETS[clean]) {
          return { ok: false, error: `Unknown preset "${preset}". Valid: ${Object.keys(PAIR_PRESETS).join(', ')}.` };
        }
        setFxMode('simulator');
        applyPreset(clean);
        return { ok: true, summary: `Applied ${clean} FX simulator preset` };
      },
      set_lookback: ({ days } = {}) => {
        const n = Number(days);
        if (![20, 60, 120].includes(n)) {
          return { ok: false, error: 'lookback days must be 20, 60, or 120.' };
        }
        setLookbackDays(n);
        return { ok: true, summary: `Set correlation matrix lookback to ${n}D` };
      },
      set_matrix_mode: ({ mode } = {}) => {
        const clean = String(mode || '').trim().toLowerCase();
        if (!['auto', 'benchmark'].includes(clean)) {
          return { ok: false, error: 'matrix mode must be auto or benchmark.' };
        }
        setMatrixMode(clean);
        return { ok: true, summary: `Set correlation source to ${clean}` };
      },
      select_currency: ({ currency } = {}) => {
        if (!currency) {
          setSelectedCurrency(null);
          return { ok: true, summary: 'Cleared selected currency highlight' };
        }
        const code = String(currency).trim().toUpperCase();
        if (!CURRENCY_LABELS[code]) {
          return { ok: false, error: `Unknown currency "${code}". Valid: ${Object.keys(CURRENCY_LABELS).join(', ')}.` };
        }
        setSelectedCurrency(code);
        return { ok: true, summary: `Highlighted ${code} in FX strength & pairs` };
      },
      refresh_fx: async () => {
        await handleRefreshFx();
        return { ok: true, summary: 'Refreshed live FX strength feed' };
      },
      log_bias_to_notebook: async () => {
        if (topDivergences.length === 0) {
          return { ok: false, error: 'No FX divergence data available to log.' };
        }
        await handlePushTopPairToNotebook();
        return { ok: true, summary: `Logged ${topDivergences[0].pair} strength bias to Today's Notebook` };
      },
    },
  });

  return (
    <div className="mcm-root">
      {/* Top KPI Decision Strip */}
      <section className="mcm-kpi-strip" aria-label="Macro Strength Summary">
        <div className="mcm-kpi-cell">
          <span className="mcm-kpi-label">Strongest Currency</span>
          <div className="mcm-kpi-value-row">
            <span className="mcm-kpi-value" style={{ color: '#18D49E' }}>
              {strongest?.currency || '—'}
            </span>
            <span className="mcm-kpi-sub" style={{ color: '#18D49E' }}>
              {strongest ? `${strongest.strengthScore > 0 ? '+' : ''}${strongest.strengthScore.toFixed(1)}` : '—'}
            </span>
          </div>
        </div>

        <div className="mcm-kpi-cell">
          <span className="mcm-kpi-label">Weakest Currency</span>
          <div className="mcm-kpi-value-row">
            <span className="mcm-kpi-value" style={{ color: '#F45866' }}>
              {weakest?.currency || '—'}
            </span>
            <span className="mcm-kpi-sub" style={{ color: '#F45866' }}>
              {weakest ? `${weakest.strengthScore > 0 ? '+' : ''}${weakest.strengthScore.toFixed(1)}` : '—'}
            </span>
          </div>
        </div>

        <div className="mcm-kpi-cell">
          <span className="mcm-kpi-label">Top Divergence Pair</span>
          <div className="mcm-kpi-value-row">
            <span className="mcm-kpi-value" style={{ color: 'var(--accent, #E4B45A)' }}>
              {topDiv ? `${topDiv.pair} · ${topDiv.bias}` : '—'}
            </span>
            <span className="mcm-kpi-sub">
              {topDiv ? `${topDiv.spread.toFixed(1)} pt spread` : 'Flat'}
            </span>
          </div>
        </div>

        <div className="mcm-kpi-cell">
          <span className="mcm-kpi-label">Data Feed Status</span>
          <div className="mcm-kpi-value-row">
            <span className="mcm-kpi-value">
              {showingLiveMatrix ? `Live ${lookbackDays}D` : 'Benchmark'}
            </span>
            <span className="mcm-kpi-sub">
              {fxMode === 'live'
                ? liveFxAvailable
                  ? `FX Live · ${fxUpdatedLabel || '60s auto'}`
                  : fxLoading
                    ? 'FX Loading…'
                    : 'FX Unavailable'
                : 'FX What-If'}
            </span>
          </div>
        </div>
      </section>

      {/* Section 1: 8-Currency Relative Strength Meter */}
      <section className="mcm-panel">
        <div className="mcm-panel-head">
          <div className="mcm-panel-title-wrap">
            <h2 className="mcm-panel-title">
              <Globe2 size={16} color="var(--accent, #E4B45A)" />
              <span>8-Currency Relative Strength Meter</span>
            </h2>
            <p className="mcm-panel-sub">
              {fxMode === 'live'
                ? `Automated live FX session cross returns${fxUpdatedLabel ? ` · Updated ${fxUpdatedLabel}` : ''} · Click any currency to highlight its pairs`
                : 'What-If scenario simulator · Adjust pair moves or test macro regimes'}
            </p>
          </div>

          <div className="mcm-controls-row">
            <div className="mcm-seg" role="group" aria-label="Currency feed mode">
              <button
                type="button"
                onClick={() => setFxMode('live')}
                className={`mcm-seg-btn${fxMode === 'live' ? ' is-active' : ''}`}
              >
                Live Automated
              </button>
              <button
                type="button"
                onClick={() => setFxMode('simulator')}
                className={`mcm-seg-btn${fxMode === 'simulator' ? ' is-active' : ''}`}
              >
                What-If Simulator
              </button>
            </div>

            {fxMode === 'live' ? (
              <button
                type="button"
                onClick={handleRefreshFx}
                disabled={refreshingFx || fxQuery.isFetching}
                className="mcm-btn"
              >
                <RefreshCw
                  size={13}
                  className={refreshingFx || fxQuery.isFetching ? 'animate-spin' : ''}
                />
                <span>Refresh</span>
              </button>
            ) : (
              <div className="mcm-seg" role="group" aria-label="Currency Basket Presets">
                {[
                  { id: 'default', label: 'Session Mix' },
                  { id: 'usd_bid', label: 'USD Risk-Off' },
                  { id: 'risk_on', label: 'Risk-On' },
                  { id: 'flat', label: 'Flat' },
                ].map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => applyPreset(p.id)}
                    className={`mcm-seg-btn${presetKey === p.id ? ' is-active' : ''}`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            )}

            <button
              type="button"
              onClick={handlePushTopPairToNotebook}
              disabled={savingNotebook || topDivergences.length === 0}
              className="mcm-btn is-primary"
            >
              <BookmarkPlus size={14} />
              <span>{savingNotebook ? 'Saving…' : 'Log Bias to Notebook'}</span>
            </button>
          </div>
        </div>

        <div className="mcm-panel-body">
          {fxMode === 'live' && fxLoading ? (
            <div className="mcm-strength-grid">
              <div className="mcm-skeleton-list" aria-label="Loading currency strength meter">
                {Array.from({ length: 8 }).map((_, idx) => (
                  <div key={idx} className="mcm-skeleton-bar" />
                ))}
              </div>
              <div className="mcm-skeleton-list" aria-label="Loading live FX quotes">
                {Array.from({ length: 6 }).map((_, idx) => (
                  <div key={idx} className="mcm-skeleton-bar" />
                ))}
              </div>
            </div>
          ) : fxMode === 'live' && !liveFxAvailable ? (
            <div className="mcm-empty-box">
              <span>
                Live FX quote providers are temporarily unavailable. You can retry the automated quote feed or switch to the interactive What-If Simulator to model custom session moves.
              </span>
              <div className="mcm-controls-row">
                <button
                  type="button"
                  onClick={handleRefreshFx}
                  disabled={refreshingFx}
                  className="mcm-btn is-primary"
                >
                  <RefreshCw size={13} className={refreshingFx ? 'animate-spin' : ''} />
                  <span>Retry Live Feed</span>
                </button>
                <button
                  type="button"
                  onClick={() => setFxMode('simulator')}
                  className="mcm-btn"
                >
                  <span>Open What-If Simulator</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="mcm-strength-grid">
              {/* Left: Center-Zero Bidirectional Meter */}
              <div className="mcm-meter-list" role="list" aria-label="Currency strength rankings">
                <div className="mcm-meter-head">
                  <span>#</span>
                  <span>Currency</span>
                  <span>Relative Score (-100 / +100)</span>
                  <span style={{ textAlign: 'right' }}>Score</span>
                  <span style={{ textAlign: 'right' }}>Regime</span>
                </div>

                {strengthRows.map((row, idx) => {
                  const score = Number(row.strengthScore) || 0;
                  const pos = score >= 0;
                  const halfWidthPct = Math.min(50, Math.abs(score) * 0.5);
                  const leftPct = pos ? 50 : 50 - halfWidthPct;
                  const isSelected = selectedCurrency === row.currency;
                  const biasLabel =
                    score >= 20 ? 'Strong' : score <= -20 ? 'Weak' : 'Neutral';
                  const toneColor =
                    score >= 20 ? '#18D49E' : score <= -20 ? '#F45866' : 'var(--mcm-ink-2)';

                  return (
                    <button
                      key={row.currency}
                      type="button"
                      onClick={() =>
                        setSelectedCurrency((cur) => (cur === row.currency ? null : row.currency))
                      }
                      className={`mcm-meter-row${isSelected ? ' is-selected' : ''}`}
                      aria-pressed={isSelected}
                    >
                      <span className="mcm-rank">{idx + 1}</span>
                      <span className="mcm-cur-code">
                        <span className="mcm-cur-sym">{row.currency}</span>
                        <span className="mcm-cur-name">{CURRENCY_LABELS[row.currency] || row.currency}</span>
                      </span>
                      <span className="mcm-bi-track" aria-hidden="true">
                        <span className="mcm-bi-center" />
                        <span
                          className={`mcm-bi-fill ${pos ? 'is-pos' : 'is-neg'}`}
                          style={{
                            left: `${leftPct}%`,
                            width: `${Math.max(1.5, halfWidthPct)}%`,
                          }}
                        />
                      </span>
                      <span className="mcm-score" style={{ color: toneColor }}>
                        {score > 0 ? '+' : ''}
                        {score.toFixed(1)}
                      </span>
                      <span className="mcm-bias" style={{ color: toneColor }}>
                        {biasLabel}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Right: Live Automated FX Basket OR What-If Pair Inputs + Top Divergence Setups */}
              <div className="mcm-basket-col">
                <div className="mcm-basket-head">
                  <span className="mcm-section-kicker">
                    {fxMode === 'live' ? 'Live FX Session Basket' : 'Simulated Pair Moves'}
                    {selectedCurrency ? ` · Filtering ${selectedCurrency}` : ''}
                  </span>
                  {fxMode === 'live' ? (
                    <span className="mcm-section-meta">
                      {liveFxPairs.length} pairs · Read-only live
                    </span>
                  ) : (
                    presetKey === 'custom' && (
                      <button
                        type="button"
                        onClick={() => applyPreset('default')}
                        className="mcm-btn"
                        style={{ padding: '4px 9px', fontSize: '11px' }}
                      >
                        <RotateCcw size={12} />
                        <span>Reset</span>
                      </button>
                    )
                  )}
                </div>

                {fxMode === 'live' ? (
                  <div className="mcm-live-table-wrap">
                    <table className="mcm-live-table">
                      <thead>
                        <tr>
                          <th>Pair</th>
                          <th className="is-num">Spot</th>
                          <th className="is-num">Session %</th>
                          <th className="is-num">Feed</th>
                        </tr>
                      </thead>
                      <tbody>
                        {liveFxPairs.map((p) => {
                          const involvesSelected =
                            selectedCurrency &&
                            (p.pair.startsWith(selectedCurrency) || p.pair.endsWith(selectedCurrency));
                          const val = Number(p.changePct) || 0;
                          const changeColor =
                            val > 0 ? '#18D49E' : val < 0 ? '#F45866' : 'var(--mcm-ink-2)';
                          return (
                            <tr
                              key={p.pair}
                              className={involvesSelected ? 'is-highlighted' : undefined}
                            >
                              <td style={{ fontWeight: 700 }}>{p.pair}</td>
                              <td className="is-num">{formatSpotPrice(p.pair, p.price)}</td>
                              <td className="is-num" style={{ fontWeight: 700, color: changeColor }}>
                                {val > 0 ? '+' : ''}
                                {val.toFixed(2)}%
                              </td>
                              <td className="is-num mcm-feed-meta">{p.provider || 'Live'}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="mcm-pairs-grid">
                    {manualPairs.map((p) => {
                      const involvesSelected =
                        selectedCurrency &&
                        (p.pair.startsWith(selectedCurrency) || p.pair.endsWith(selectedCurrency));
                      const val = Number(p.changePct) || 0;
                      return (
                        <label
                          key={p.pair}
                          className={`mcm-pair-input-box${involvesSelected ? ' is-highlighted' : ''}`}
                        >
                          <span className="mcm-pair-sym">{p.pair}</span>
                          <span className="mcm-pair-right">
                            <input
                              type="number"
                              step="0.05"
                              value={p.changePct}
                              onChange={(e) => updatePair(p.pair, e.target.value)}
                              aria-label={`${p.pair} percent change`}
                              className={`mcm-pair-input ${val > 0 ? 'is-pos' : val < 0 ? 'is-neg' : ''}`}
                            />
                            <span className="mcm-pair-unit">%</span>
                          </span>
                        </label>
                      );
                    })}
                  </div>
                )}

                <div className="mcm-div-section">
                  <div className="mcm-basket-head">
                    <span className="mcm-section-kicker">Top Divergence Pairings</span>
                    <span className="mcm-section-meta">Strong vs. Weak</span>
                  </div>

                  <div className="mcm-div-list">
                    {topDivergences.map((item) => {
                      const isLong = item.bias === 'Long';
                      return (
                        <div key={item.pair} className="mcm-div-row">
                          <span style={{ fontWeight: 700, color: 'var(--mcm-ink-1)' }}>{item.pair}</span>
                          <span style={{ fontWeight: 700, color: isLong ? '#18D49E' : '#F45866' }}>
                            {item.bias}
                          </span>
                          <span style={{ color: 'var(--mcm-ink-2)', fontSize: '11px' }}>
                            {item.strong} &gt; {item.weak}
                          </span>
                          <span style={{ textAlign: 'right', color: 'var(--accent, #E4B45A)', fontWeight: 700 }}>
                            {item.spread.toFixed(1)} pts
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Section 2: Cross-Asset Correlation Matrix & Overlap Checker */}
      <section className="mcm-panel">
        <div className="mcm-panel-head">
          <div className="mcm-panel-title-wrap">
            <h2 className="mcm-panel-title">
              <ArrowLeftRight size={16} color="var(--accent, #E4B45A)" />
              <span>Cross-Asset Correlation Matrix (Pearson r)</span>
            </h2>
            <p className="mcm-panel-sub">
              Detect hidden double-risk exposure across equity indices, FX majors, commodities &amp; crypto
            </p>
          </div>

          <div className="mcm-controls-row">
            {isPro && (
              <>
                <div className="mcm-seg" role="group" aria-label="Lookback window">
                  {[20, 60, 120].map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setLookbackDays(d)}
                      className={`mcm-seg-btn${lookbackDays === d ? ' is-active' : ''}`}
                    >
                      {d}D
                    </button>
                  ))}
                </div>

                {hasLiveMatrix && (
                  <div className="mcm-seg" role="group" aria-label="Correlation source">
                    <button
                      type="button"
                      onClick={() => setMatrixMode('auto')}
                      className={`mcm-seg-btn${matrixMode !== 'benchmark' ? ' is-active' : ''}`}
                    >
                      Live Bars
                    </button>
                    <button
                      type="button"
                      onClick={() => setMatrixMode('benchmark')}
                      className={`mcm-seg-btn${matrixMode === 'benchmark' ? ' is-active' : ''}`}
                    >
                      Benchmark
                    </button>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => macroQuery.refetch()}
                  className="mcm-btn"
                  disabled={macroQuery.isFetching}
                >
                  <RefreshCw size={13} className={macroQuery.isFetching ? 'animate-spin' : ''} />
                  <span>Refresh</span>
                </button>
              </>
            )}
          </div>
        </div>

        <div className="mcm-panel-body">
          {/* Interactive Symbol Selector */}
          <div className="mcm-sym-bar">
            <div className="mcm-sym-list" role="group" aria-label="Correlation tickers">
              {[...new Set([...CATALOG_TICKERS, ...activeSyms])].map((sym) => {
                const active = activeSyms.includes(sym);
                return (
                  <button
                    key={sym}
                    type="button"
                    onClick={() => handleToggleSymbol(sym)}
                    aria-pressed={active}
                    className={`mcm-sym-btn${active ? ' is-active' : ''}`}
                  >
                    {sym}
                  </button>
                );
              })}
            </div>

            <form onSubmit={handleAddCustomSymbol} className="mcm-add-sym-form">
              <input
                type="text"
                maxLength={14}
                value={customSymInput}
                onChange={(e) => setCustomSymInput(e.target.value)}
                placeholder="Add ticker…"
                aria-label="Add custom ticker"
                className="mcm-add-sym-input"
              />
              <button type="submit" className="mcm-btn">
                Add
              </button>
            </form>
          </div>

          {/* Tier / Data Status Notice */}
          {!isPro ? (
            <div className="mcm-notice">
              <div className="mcm-notice-lead">
                <Lock size={14} color="var(--accent, #E4B45A)" />
                <span>
                  Showing empirical Benchmark Correlation Matrix (Free). Upgrade to Pro for live rolling {lookbackDays}D MarketBar correlations synced from your server feed.
                </span>
              </div>
              <span className="mcm-section-meta">Interactive Overlap Checker Active</span>
            </div>
          ) : !hasLiveMatrix && !macroQuery.isLoading ? (
            <div className="mcm-notice">
              <div className="mcm-notice-lead">
                <AlertTriangle size={14} color="var(--accent, #E4B45A)" />
                <span>
                  Insufficient overlapping daily bars for live rolling correlation ({activeSyms.join(', ')}). Displaying structural Benchmark Reference values.
                </span>
              </div>
              <span className="mcm-section-meta">Benchmark Fallback Active</span>
            </div>
          ) : null}

          {/* Concentration Warning */}
          {activeMatrix?.highCorrelations?.length > 0 && (
            <div className="mcm-notice">
              <div className="mcm-notice-lead">
                <AlertTriangle size={14} color="var(--accent, #E4B45A)" />
                <span>
                  Concentration Alert:{' '}
                  <strong style={{ fontFamily: 'var(--mcm-mono)' }}>
                    {activeMatrix.highCorrelations
                      .slice(0, 4)
                      .map((h) => `${h.pairA}/${h.pairB} (${h.correlation > 0 ? '+' : ''}${h.correlation.toFixed(2)})`)
                      .join(' · ')}
                  </strong>
                </span>
              </div>
              <span className="mcm-section-meta">|r| ≥ 0.75 threshold</span>
            </div>
          )}

          {/* Matrix Heatmap Table */}
          {isPro && macroQuery.isLoading ? (
            <div
              style={{
                padding: '40px 16px',
                textAlign: 'center',
                fontFamily: 'var(--mcm-mono)',
                fontSize: '12px',
                color: 'var(--mcm-ink-2)',
              }}
            >
              Computing rolling {lookbackDays}D Pearson correlation matrix…
            </div>
          ) : (
            <div className="mcm-matrix-wrap">
              <table className="mcm-matrix-table">
                <thead>
                  <tr>
                    <th className="mcm-matrix-corner">Asset · {showingLiveMatrix ? `${lookbackDays}D Live` : 'Ref'}</th>
                    {activeSymbolsList.map((s) => (
                      <th key={s} className="mcm-matrix-colhead">
                        {s}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {activeSymbolsList.map((rowSym, i) => (
                    <tr key={rowSym}>
                      <th scope="row" className="mcm-matrix-rowhead">
                        {rowSym}
                      </th>
                      {activeSymbolsList.map((colSym, j) => {
                        const val = activeMatrix?.matrix?.[i]?.[j];
                        const isDiag = i === j;
                        const isSelected =
                          !isDiag &&
                          ((resolvedCellRow === rowSym && resolvedCellCol === colSym) ||
                            (resolvedCellRow === colSym && resolvedCellCol === rowSym));
                        return (
                          <td key={colSym}>
                            <button
                              type="button"
                              disabled={isDiag}
                              onClick={() => {
                                if (!isDiag) {
                                  setSelectedCell({ row: rowSym, col: colSym });
                                  setLegA((a) => ({ ...a, symbol: rowSym }));
                                  setLegB((b) => ({ ...b, symbol: colSym }));
                                }
                              }}
                              className={`${cellClass(val, isDiag)}${isSelected ? ' is-selected' : ''}`}
                              title={`${rowSym} vs ${colSym}: ${val == null ? 'N/A' : val.toFixed(2)}`}
                            >
                              {val == null ? '—' : val.toFixed(2)}
                            </button>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Bottom Grid: Cell Inspector + Planned Multi-Position Overlap Checker */}
          <div className="mcm-bottom-grid">
            <div className="mcm-subpanel">
              <div className="mcm-basket-head">
                <span className="mcm-section-kicker">
                  Pair Inspector · {resolvedCellRow} × {resolvedCellCol}
                </span>
                <span className="mcm-section-meta">Click any matrix cell</span>
              </div>

              <div className="mcm-kpi-value-row">
                <span className="mcm-inspector-val" style={{ color: inspectedInfo.tone }}>
                  r = {inspectedCorr == null ? '—' : `${inspectedCorr > 0 ? '+' : ''}${inspectedCorr.toFixed(2)}`}
                </span>
                <span
                  style={{
                    fontFamily: 'var(--mcm-mono)',
                    fontSize: '12px',
                    fontWeight: 700,
                    color: inspectedInfo.tone,
                  }}
                >
                  {inspectedInfo.label}
                </span>
              </div>

              <p style={{ fontSize: '12.5px', color: 'var(--mcm-ink-2)', lineHeight: 1.55 }}>
                {inspectedInfo.note}
              </p>
            </div>

            <div className="mcm-subpanel">
              <div className="mcm-basket-head">
                <span className="mcm-section-kicker">Double-Risk Position Overlap Checker</span>
                <span className="mcm-section-meta">2-Leg Portfolio Check</span>
              </div>

              <div className="mcm-coupling-controls">
                <select
                  value={resolvedLegASym}
                  onChange={(e) => setLegA((p) => ({ ...p, symbol: e.target.value }))}
                  aria-label="Position A symbol"
                  className="mcm-select"
                >
                  {activeSymbolsList.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
                <select
                  value={legA.dir}
                  onChange={(e) => setLegA((p) => ({ ...p, dir: e.target.value }))}
                  aria-label="Position A direction"
                  className="mcm-select"
                >
                  <option value="Long">Long</option>
                  <option value="Short">Short</option>
                </select>
                <select
                  value={resolvedLegBSym}
                  onChange={(e) => setLegB((p) => ({ ...p, symbol: e.target.value }))}
                  aria-label="Position B symbol"
                  className="mcm-select"
                >
                  {activeSymbolsList.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
                <select
                  value={legB.dir}
                  onChange={(e) => setLegB((p) => ({ ...p, dir: e.target.value }))}
                  aria-label="Position B direction"
                  className="mcm-select"
                >
                  <option value="Long">Long</option>
                  <option value="Short">Short</option>
                </select>
              </div>

              <div className="mcm-coupling-result">
                <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                  <span style={{ fontSize: '11.5px', color: 'var(--mcm-ink-2)' }}>
                    Effective Combined Risk ({legA.dir} {resolvedLegASym} + {legB.dir} {resolvedLegBSym})
                  </span>
                  <span
                    style={{
                      fontFamily: 'var(--mcm-mono)',
                      fontSize: '12px',
                      fontWeight: 700,
                      color:
                        effectiveMultiplier >= 1.7
                          ? '#F45866'
                          : effectiveMultiplier <= 0.9
                            ? '#18D49E'
                            : '#4DA6FF',
                    }}
                  >
                    {effectiveMultiplier >= 1.7
                      ? 'High Double-Risk Overlap — Consider half size per leg'
                      : effectiveMultiplier <= 0.9
                        ? 'Naturally Hedged Exposure — Offsetting legs'
                        : 'Balanced / Diversified Coupling'}
                  </span>
                </div>
                <span
                  style={{
                    fontFamily: 'var(--mcm-mono)',
                    fontSize: '20px',
                    fontWeight: 700,
                    fontVariantNumeric: 'tabular-nums',
                    color:
                      effectiveMultiplier >= 1.7
                        ? '#F45866'
                        : effectiveMultiplier <= 0.9
                          ? '#18D49E'
                          : 'var(--mcm-ink-1)',
                  }}
                >
                  {effectiveMultiplier.toFixed(2)}×
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
