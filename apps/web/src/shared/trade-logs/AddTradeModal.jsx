import { useEffect, useMemo, useState } from 'react';
import { FaTimes, FaPlus, FaCheck } from 'react-icons/fa';

import Portal from '@/shared/components/Portal';
import { useCreateTrade, useUpdateTrade } from '@/shared/api/trades';
import { useStrategies } from '@/shared/api/strategies';
import StrategyFormModal from '@/shared/strategies/StrategyFormModal';
import {
  EXECUTION_SCORES,
  EXECUTION_SCORE_LABELS,
  normalizeBehaviorTags,
  normalizeColumnConfigs,
  normalizeCustomTagIds,
  normalizeExecutionScore,
  normalizePlaybookChecks,
  computeRealizedR,
} from '@mavrix/shared';
import { SymbolSelect } from '@/shared/symbols';
import UnifiedTagPicker from './UnifiedTagPicker';
import PlaybookChecklistField from './PlaybookChecklistField';
import VoiceNoteButton from '@/shared/pwa/VoiceNoteButton';


function resolveSLPoints(rawSl) {
  const raw = rawSl === '' || rawSl == null ? null : Number(rawSl);
  if (raw == null || Number.isNaN(raw) || raw <= 0) return null;
  return +raw.toFixed(4);
}

function slPointsToDisplay(slPoints) {
  if (slPoints == null) return '';
  const n = Number(slPoints);
  return Number.isFinite(n) ? String(n) : '';
}

// Live R preview for Backtest trades.
function RPreview({ form, initialR = 1 }) {
  const [targetR, setTargetR] = useState(initialR);
  useEffect(() => { setTargetR(initialR); }, [initialR]);

  const sl = Number(form.sl);
  const mae = Number(form.mae);
  const mfe = Number(form.mfe);
  const ready = Number.isFinite(sl) && sl > 0 && Number.isFinite(mae) && Number.isFinite(mfe);

  return (
    <div className="at-r-preview">
      <div className="at-r-head">
        <span className="at-r-head-label">Live R Preview</span>
        <div className="at-r-targets">
          {[1, 2, 3, 4].map((r) => (
            <button
              key={r}
              type="button"
              className={`at-r-target${targetR === r ? ' is-active' : ''}`}
              onClick={() => setTargetR(r)}
              aria-pressed={targetR === r}
            >
              1:{r}
            </button>
          ))}
        </div>
      </div>

      {!ready && (
        <div className="at-r-hint">
          Fill SL, MAE and MFE to see how this trade scores at each R target.
        </div>
      )}

      {ready && (() => {
        const target = sl * targetR;
        const slHit = mae >= sl;
        const win = !slHit && mfe >= target;
        const rAchieved = slHit ? 0 : +(mfe / sl).toFixed(2);
        const result = slHit ? 'loss' : win ? 'win' : 'loss';
        const color = result === 'win' ? '#18D49E' : '#F45866';
        return (
          <div className="at-r-rows">
            <div className="at-r-row">
              <span className="at-r-label">At 1:{targetR} target</span>
              <span className="at-r-badge" style={{ color, borderColor: `${color}66`, background: `${color}15` }}>
                {result === 'win' ? 'WIN' : 'LOSS'}
              </span>
            </div>
            <div className="at-r-row">
              <span className="at-r-label">SL hit?</span>
              <span style={{ color: slHit ? '#F45866' : 'var(--ink-2)' }}>
                {slHit ? `Yes (MAE ${mae} >= SL ${sl})` : `No (MAE ${mae} < SL ${sl})`}
              </span>
            </div>
            <div className="at-r-row">
              <span className="at-r-label">R achieved</span>
              <span style={{ color: 'var(--ink-1)', fontWeight: 700 }}>
                {rAchieved.toFixed(2)}R
              </span>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
const EMPTY = {
  date: '',
  entryTime: '',
  exitTime: '',
  direction: 'Long',
  symbol: '',
  strategyId: '',
  mae: '',
  mfe: '',
  sl: '',
  entryPrice: '',
  exitPrice: '',
  takeProfit: '',
  stopLoss: '',
  initialStopLoss: '',
  initialRiskAmount: '',
  slippagePoints: '',
  pnl: '',
  quantity: '',
  commission: '',
  notes: '',
  behaviorTags: [],
  customTagIds: [],
  executionScore: null,
  playbookChecks: {},
};

const RESERVED_TRADE_KEYS = new Set([
  'id', 'accountId', 'accountName', 'accountCurrency', 'tradeId', 'date', 'entryTime', 'exitTime', 'direction', 'symbol', 'strategyId',
  'strategy', 'mae', 'mfe', 'slPoints', 'entryPrice', 'exitPrice', 'takeProfit',
  'stopLoss', 'initialStopLoss', 'initialRiskAmount', 'slippagePoints', 'mfeSource', 'maeSource',
  'source', 'externalBrokerId', 'parentTradeGroupId', 'attachmentsCount',
  'executionLegs', 'optionsDetails',
  'pnl', 'quantity', 'commission', 'notes',
  'behaviorTags', 'customTagIds', 'executionScore', 'playbookChecks', 'dynamic', 'createdAt', 'updatedAt',
]);

const CSS = `
  .at-overlay {
    position: fixed; inset: 0;
    background: rgba(6,7,9,.78);
    backdrop-filter: blur(10px);
    display: flex; align-items: center; justify-content: center;
    z-index: 1000; padding: 16px;
    animation: atFade .18s ease;
  }
  .at-modal {
     
    --line: rgba(255,255,255,.085);
    --line-soft: rgba(255,255,255,.05);
    --ink-1: #EEF0F5; --ink-2: #949CAB; --ink-3: #5B6474;
    width: 100%; max-width: 620px; max-height: 90vh; max-height: 90dvh;
    display: flex; flex-direction: column;
    background: linear-gradient(180deg, #151820, #0B0D12);
    border: 1px solid var(--line);
    border-radius: 18px;
    box-shadow: 0 40px 100px -30px rgba(0,0,0,.95),
                0 0 0 1px var(--accent-soft),
                inset 0 1px 0 rgba(255,255,255,.06);
    color: var(--ink-1);
    font-family: var(--font-sans, 'Plus Jakarta Sans', ui-sans-serif, system-ui, -apple-system, sans-serif);
    overflow: hidden;
    animation: atModalIn .28s var(--ease-out, cubic-bezier(0.16, 1, 0.3, 1));
  }
  .at-head {
    padding: 18px 22px 14px;
    border-bottom: 1px solid var(--line-soft);
    display: flex; justify-content: space-between; align-items: center;
    position: relative; flex-shrink: 0;
  }
  .at-head::before {
    content: ''; position: absolute;
    left: 0; right: 0; top: 0; height: 2px;
    background: linear-gradient(90deg, transparent, var(--accent),
                var(--accent-2), var(--accent), transparent);
    background-size: 200% 100%;
    animation: atGrad 4s linear infinite;
  }
  .at-title { font-family: var(--font-display, 'Outfit', system-ui, sans-serif); font-size: calc(16px * var(--font-scale, 1)); font-weight: 700; margin: 0; letter-spacing: -.015em; }
  .at-sub {
    margin: 4px 0 0; font-size: calc(11.5px * var(--font-scale, 1)); color: var(--ink-2);
    font-family: 'JetBrains Mono', ui-monospace, monospace;
  }
  .at-close {
    background: none; border: none; color: var(--ink-2);
    font-size: calc(15px * var(--font-scale, 1)); cursor: pointer; padding: 6px; border-radius: 8px;
    transition: all .2s;
  }
  .at-close:hover:not(:disabled) { color: var(--accent); background: color-mix(in srgb, var(--accent) 8%, transparent); }
  .at-close:disabled { opacity: .35; cursor: not-allowed; }
  .at-body {
    padding: 20px 22px; overflow-y: auto; flex: 1;
    display: flex; flex-direction: column; gap: 14px;
  }
  .at-body::-webkit-scrollbar { width: 8px; }
  .at-body::-webkit-scrollbar-thumb {
    background: rgba(255,255,255,.08); border-radius: 4px;
  }
  .at-label {
    display: block; margin-bottom: 6px;
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(10px * var(--font-scale, 1)); font-weight: 700; letter-spacing: .14em;
    text-transform: uppercase; color: var(--ink-3);
  }
  .at-label .req { color: var(--accent); margin-left: 3px; }
  .at-label .opt {
    color: var(--ink-3); font-weight: 500;
    letter-spacing: 0; text-transform: none;
    margin-left: 6px; opacity: .7;
  }
  .at-input, .at-select, .at-textarea {
    width: 100%; padding: 9px 12px;
    background: rgba(6,7,9,.7);
    border: 1px solid rgba(255,255,255,.1);
    border-radius: 10px; color: var(--ink-1);
    font-size: calc(13px * var(--font-scale, 1)); font-family: 'JetBrains Mono', ui-monospace, monospace;
    outline: none; box-sizing: border-box; transition: all .2s;
  }
  .at-input::placeholder, .at-textarea::placeholder { color: var(--ink-3); }
  .at-input:hover:not(:disabled), .at-select:hover:not(:disabled), .at-textarea:hover:not(:disabled) {
    border-color: rgba(255,255,255,.2);
  }
  .at-input:focus, .at-select:focus, .at-textarea:focus {
    border-color: var(--accent);
    box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 15%, transparent);
  }
  .at-input:disabled, .at-select:disabled, .at-textarea:disabled {
    opacity: .55; cursor: not-allowed;
  }
  .at-select {
    appearance: none; -webkit-appearance: none;
    background-image: url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='14' height='14' viewBox='0 0 20 20' fill='%235B6474'><path d='M5.293 7.293a1 1 0 011.414 0L10 10.586l3.293-3.293a1 1 0 111.414 1.414l-4 4a1 1 0 01-1.414 0l-4-4a1 1 0 010-1.414z'/></svg>");
    background-repeat: no-repeat; background-position: right 10px center;
    padding-right: 32px; cursor: pointer;
  }
  .at-textarea {
    resize: vertical; min-height: 62px;
    font-family: var(--font-sans, 'Plus Jakarta Sans', ui-sans-serif, system-ui, sans-serif);
  }
  .at-grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
  .at-grid-3 { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 12px; }
  .at-section {
    padding: 14px; border-radius: 12px;
    background: rgba(255,255,255,.02);
    border: 1px solid var(--line-soft);
    display: flex; flex-direction: column; gap: 12px;
  }
  .at-section-title {
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(10px * var(--font-scale, 1)); font-weight: 700; letter-spacing: .14em;
    text-transform: uppercase; color: var(--accent);
  }
  .at-section-head {
    display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap;
  }
  .at-score-summary {
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(11px * var(--font-scale, 1)); color: var(--ink-2); font-variant-numeric: tabular-nums;
  }
  .at-score-row {
    display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 6px;
  }
  .at-score-btn {
    min-height: 38px; padding: 6px 8px; border-radius: 9px;
    border: 1px solid rgba(255,255,255,.1);
    background: rgba(6,7,9,.7); color: var(--ink-2);
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(12px * var(--font-scale, 1)); font-weight: 700; font-variant-numeric: tabular-nums;
    cursor: pointer; transition: border-color .15s, background-color .15s, color .15s;
    display: flex; align-items: center; justify-content: center; gap: 5px;
    white-space: nowrap;
  }
  .at-score-btn:hover:not(:disabled):not(.is-active) {
    color: var(--ink-1); border-color: rgba(255,255,255,.22); background: rgba(255,255,255,.04);
  }
  .at-score-btn.is-active {
    background: color-mix(in srgb, var(--accent) 16%, transparent);
    border-color: var(--accent); color: var(--accent);
  }
  .at-score-btn.is-active.is-low {
    background: rgba(244,88,102,.14); border-color: rgba(244,88,102,.65); color: #FB7185;
  }
  .at-score-btn.is-active.is-high {
    background: rgba(24,212,158,.14); border-color: rgba(24,212,158,.65); color: #18D49E;
  }
  .at-score-btn:disabled { opacity: .45; cursor: not-allowed; }
  .at-tag-groups { display: flex; flex-direction: column; gap: 10px; }
  .at-tag-sub {
    display: block; margin-bottom: 6px;
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(10px * var(--font-scale, 1)); font-weight: 600; color: var(--ink-3);
  }
  .at-tag-grid { display: flex; flex-wrap: wrap; gap: 6px; }
  .at-tag-btn {
    height: 30px; padding: 0 11px; border-radius: 8px;
    border: 1px solid rgba(255,255,255,.1);
    background: rgba(6,7,9,.65); color: var(--ink-2);
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(11px * var(--font-scale, 1)); font-weight: 600; white-space: nowrap; shrink: 0;
    cursor: pointer; transition: border-color .15s, background-color .15s, color .15s;
  }
  .at-tag-btn:hover:not(:disabled):not(.is-active) {
    color: var(--ink-1); border-color: rgba(255,255,255,.22); background: rgba(255,255,255,.04);
  }
  .at-tag-btn.is-active.is-positive {
    background: rgba(24,212,158,.14); border-color: rgba(24,212,158,.55); color: #18D49E;
  }
  .at-tag-btn.is-active.is-mistake {
    background: rgba(244,88,102,.14); border-color: rgba(244,88,102,.55); color: #FB7185;
  }
  .at-tag-btn:disabled { opacity: .45; cursor: not-allowed; }
  .at-pnl-hint {
    margin-top: 6px;
    padding: 8px 11px;
    border-radius: 8px;
    background: rgba(255,255,255,.02);
    border: 1px dashed rgba(255,255,255,.12);
    font-family: 'JetBrains Mono', monospace;
    font-size: calc(11.5px * var(--font-scale, 1));
    color: var(--ink-2);
    cursor: pointer;
    transition: border-color .15s, background-color .15s;
  }
  .at-pnl-hint:hover {
    border-color: var(--accent-soft2);
    background: color-mix(in srgb, var(--accent) 4%, transparent);
  }
  .at-field-hint {
    margin: 6px 0 0;
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(10.5px * var(--font-scale, 1));
    color: var(--ink-3);
    line-height: 1.55;
    letter-spacing: .01em;
  }
  .at-field-hint b { color: var(--ink-2); font-weight: 700; }

  .at-r-preview {
    padding: 12px 14px;
    border-radius: 12px;
    background: rgba(255,255,255,.02);
    border: 1px solid var(--line-soft);
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .at-r-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    flex-wrap: wrap;
  }
  .at-r-head-label {
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(9.5px * var(--font-scale, 1));
    font-weight: 700;
    letter-spacing: .14em;
    text-transform: uppercase;
    color: var(--ink-3);
  }
  .at-r-targets {
    display: inline-flex;
    gap: 2px;
    padding: 2px;
    border-radius: 8px;
    background: rgba(0,0,0,.3);
    border: 1px solid rgba(255,255,255,.06);
  }
  .at-r-target {
    padding: 3px 8px;
    border-radius: 5px;
    border: none;
    background: transparent;
    color: var(--ink-2);
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(10.5px * var(--font-scale, 1));
    font-weight: 600;
    cursor: pointer;
    transition: all .15s;
    white-space: nowrap;
  }
  .at-r-target:hover:not(.is-active) {
    color: var(--ink-1);
    background: rgba(255,255,255,.04);
  }
  .at-r-target.is-active {
    background: linear-gradient(135deg, var(--accent), var(--accent-2));
    color: #060709;
    font-weight: 700;
    box-shadow: 0 2px 8px -4px color-mix(in srgb, var(--accent) 60%, transparent);
  }
  .at-r-hint {
    padding: 10px 12px;
    border-radius: 8px;
    background: rgba(255,255,255,.015);
    border: 1px dashed rgba(255,255,255,.1);
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(11px * var(--font-scale, 1));
    color: var(--ink-3);
    line-height: 1.55;
    text-align: center;
  }
  .at-r-rows {
    display: flex;
    flex-direction: column;
    gap: 6px;
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(11.5px * var(--font-scale, 1));
  }
  .at-r-row {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 10px;
  }
  .at-r-label {
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(9.5px * var(--font-scale, 1));
    font-weight: 700;
    letter-spacing: .14em;
    text-transform: uppercase;
    color: var(--ink-3);
  }
  .at-r-badge {
    padding: 3px 10px;
    border-radius: 5px;
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(10.5px * var(--font-scale, 1));
    font-weight: 700;
    border: 1px solid;
    letter-spacing: .04em;
  }
  .at-error {
    padding: 10px 12px; border-radius: 10px;
    background: rgba(244,88,102,.08);
    border: 1px solid rgba(244,88,102,.28);
    color: #FF8A95;
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(11.5px * var(--font-scale, 1)); line-height: 1.55;
  }
  .at-foot {
    padding: 14px 22px; border-top: 1px solid var(--line-soft);
    display: flex; gap: 10px; align-items: center;
    background: rgba(0,0,0,.15); flex-shrink: 0;
  }
  .at-btn {
    display: inline-flex; align-items: center; gap: 7px;
    padding: 9px 16px; border-radius: 10px;
    border: 1px solid rgba(255,255,255,.1);
    background: rgba(255,255,255,.03); color: var(--ink-2);
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(11.5px * var(--font-scale, 1)); font-weight: 600; letter-spacing: .02em;
    cursor: pointer; transition: all .22s var(--ease-out, cubic-bezier(0.16, 1, 0.3, 1));
    white-space: nowrap;
  }
  .at-btn:hover:not(:disabled) {
    color: var(--ink-1); background: rgba(255,255,255,.06);
    border-color: rgba(255,255,255,.2); transform: translateY(-1px);
  }
  .at-btn:disabled { opacity: .4; cursor: not-allowed; transform: none; }
  .at-btn-cancel {
    border-color: rgba(244,88,102,.28);
    background: rgba(244,88,102,.05); color: #F45866;
  }
  .at-btn-cancel:hover:not(:disabled) {
    background: rgba(244,88,102,.12);
    border-color: rgba(244,88,102,.55); color: #FF8A95;
  }
  .at-btn-primary {
    position: relative; padding: 9px 18px;
    border: none; overflow: hidden;
    background: linear-gradient(135deg, var(--accent), var(--accent-2));
    color: #060709; font-weight: 700;
    box-shadow: 0 10px 30px -8px color-mix(in srgb, var(--accent) 55%, transparent),
                inset 0 1px 0 rgba(255,255,255,.4);
  }
  .at-btn-primary::after {
    content: ''; position: absolute; inset: 0; pointer-events: none;
    background: linear-gradient(105deg, transparent 32%,
                rgba(255,255,255,.3) 50%, transparent 68%);
    animation: atShine 4.2s ease-in-out infinite;
  }
  .at-btn-primary:hover:not(:disabled) {
    transform: translateY(-2px);
    box-shadow: 0 16px 42px -10px color-mix(in srgb, var(--accent) 70%, transparent),
                inset 0 1px 0 rgba(255,255,255,.5);
  }
  .at-btn-primary:disabled {
    background: linear-gradient(135deg,
                color-mix(in srgb, var(--accent) 32%, transparent), color-mix(in srgb, var(--accent-2) 28%, transparent));
    color: rgba(6,7,9,.55); box-shadow: none;
  }
  .at-btn-primary:disabled::after { display: none; }

  .at-spinner {
    width: 12px;
    height: 12px;
    border: 2px solid rgba(6, 7, 9, .28);
    border-top-color: #060709;
    border-radius: 50%;
    animation: atSpin .7s linear infinite;
    display: inline-block;
    flex-shrink: 0;
  }

  @keyframes atFade { from { opacity: 0; } to { opacity: 1; } }
  @keyframes atModalIn {
    from { opacity: 0; transform: translateY(-12px) scale(.97); }
    to { opacity: 1; transform: none; }
  }
  @keyframes atGrad {
    0% { background-position: 0% 50%; }
    100% { background-position: 200% 50%; }
  }
  @keyframes atShine {
    0%,100% { transform: translateX(-130%) skewX(-18deg); }
    55% { transform: translateX(230%) skewX(-18deg); }
  }
  @keyframes atSpin { to { transform: rotate(360deg); } }
  @media (max-width: 560px) {
    .at-grid-2, .at-grid-3 { grid-template-columns: 1fr; }
  }
  :root[data-density="compact"] .at-head { padding: 13px 16px 10px; }
  :root[data-density="compact"] .at-body { padding: 14px 16px; gap: 10px; }
  :root[data-density="compact"] .at-section { padding: 10px 12px; gap: 8px; }
  :root[data-density="compact"] .at-input,
  :root[data-density="compact"] .at-select,
  :root[data-density="compact"] .at-textarea { padding: 7px 10px; border-radius: 8px; }
  :root[data-density="compact"] .at-score-btn { min-height: 32px; padding: 4px 6px; }
  :root[data-density="compact"] .at-tag-btn { height: 26px; padding: 0 9px; }
  :root[data-density="compact"] .at-foot { padding: 10px 16px; gap: 8px; }
  :root[data-density="compact"] .at-btn { padding: 7px 12px; border-radius: 8px; }
  :root[data-density="compact"] .at-btn-primary { padding: 7px 14px; }

  :root[data-motion="reduced"] .at-overlay,
  :root[data-motion="reduced"] .at-modal,
  :root[data-motion="reduced"] .at-head::before,
  :root[data-motion="reduced"] .at-btn-primary::after { animation: none !important; }
  :root[data-motion="reduced"] .at-spinner { animation-duration: 1.6s; }
  :root[data-motion="reduced"] .at-btn,
  :root[data-motion="reduced"] .at-btn-primary,
  :root[data-motion="reduced"] .at-close,
  :root[data-motion="reduced"] .at-input,
  :root[data-motion="reduced"] .at-select,
  :root[data-motion="reduced"] .at-textarea,
  :root[data-motion="reduced"] .at-score-btn,
  :root[data-motion="reduced"] .at-tag-btn,
  :root[data-motion="reduced"] .at-r-target { transition: none !important; }

  @media (prefers-reduced-motion: reduce) {
    :root:not([data-reduce-motion="off"]) .at-overlay,
    :root:not([data-reduce-motion="off"]) .at-modal,
    :root:not([data-reduce-motion="off"]) .at-head::before,
    :root:not([data-reduce-motion="off"]) .at-btn-primary::after { animation: none !important; }
    :root:not([data-reduce-motion="off"]) .at-spinner { animation-duration: 1.6s; }
    :root:not([data-reduce-motion="off"]) .at-btn,
    :root:not([data-reduce-motion="off"]) .at-btn-primary,
    :root:not([data-reduce-motion="off"]) .at-close,
    :root:not([data-reduce-motion="off"]) .at-input,
    :root:not([data-reduce-motion="off"]) .at-select,
    :root:not([data-reduce-motion="off"]) .at-textarea,
    :root:not([data-reduce-motion="off"]) .at-score-btn,
    :root:not([data-reduce-motion="off"]) .at-tag-btn,
    :root:not([data-reduce-motion="off"]) .at-r-target { transition: none !important; }
  }
`;


function CustomColumnField({ name, config, value, onChange, disabled }) {
  const isDropdown =
    config?.type === 'dropdown' &&
    Array.isArray(config.options) &&
    config.options.length > 0;

  if (isDropdown) {
    return (
      <select
        className="at-select"
        value={value ?? ''}
        disabled={disabled}
        aria-label={name}
        onChange={(e) => onChange(e.target.value)}
      >
        <option value="">—</option>
        {config.options.map((opt) => (
          <option key={opt} value={opt}>{opt}</option>
        ))}
        {value && !config.options.includes(value) && (
          <option value={value}>{value} (legacy)</option>
        )}
      </select>
    );
  }

  return (
    <input
      type="text"
      className="at-input"
      value={value ?? ''}
      disabled={disabled}
      aria-label={name}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}


export default function AddTradeModal({ isOpen, onClose, account, trade = null, currentR = 1, initialDraft = null }) {
  const isEdit = !!trade;
  const isBacktest = account?.type === 'Backtest';

  const [form, setForm] = useState(EMPTY);
  const [custom, setCustom] = useState({});
  const [executionLegs, setExecutionLegs] = useState([]);
  const [optionsDetails, setOptionsDetails] = useState([]);
  const [showLegsPanel, setShowLegsPanel] = useState(false);
  const [showOptionsPanel, setShowOptionsPanel] = useState(false);
  const [error, setError] = useState('');
  const [strategyModalOpen, setStrategyModalOpen] = useState(false);

  const createTrade = useCreateTrade();
  const updateTrade = useUpdateTrade();
  const saving = createTrade.isPending || updateTrade.isPending;

  const { data: allStrategies = [] } = useStrategies();

  const availableStrategies = useMemo(() => {
    const visible = allStrategies.filter((s) => s.status !== 'archived');
    if (isEdit && trade?.strategyId) {
      const current = allStrategies.find((s) => s.id === trade.strategyId);
      if (current && !visible.some((s) => s.id === current.id)) {
        visible.push(current);
      }
    }
    return visible.sort((a, b) => a.name.localeCompare(b.name));
  }, [allStrategies, isEdit, trade]);

  const selectedStrategy = useMemo(
    () => allStrategies.find((s) => s.id === form.strategyId) || null,
    [allStrategies, form.strategyId]
  );

  const liveRealizedR = useMemo(() => {
    if (isBacktest) return null;
    return computeRealizedR({
      direction: form.direction,
      entryPrice: form.entryPrice === '' ? null : Number(form.entryPrice),
      exitPrice: form.exitPrice === '' ? null : Number(form.exitPrice),
      stopLoss: form.stopLoss === '' ? null : Number(form.stopLoss),
    });
  }, [isBacktest, form.direction, form.entryPrice, form.exitPrice, form.stopLoss]);

  const columnConfigs = useMemo(
    () => normalizeColumnConfigs(account?.columnConfigs || {}),
    [account]
  );

  const customKeys = useMemo(() => {
    const cfgKeys = Object.keys(columnConfigs);
    const tradeKeys = isEdit ? Object.keys(trade?.dynamic || {}) : [];
    const union = new Set([...cfgKeys, ...tradeKeys].filter((k) => !RESERVED_TRADE_KEYS.has(k)));
    return [...union].sort();
  }, [columnConfigs, isEdit, trade]);

  useEffect(() => {
    if (!isOpen) return;

    if (isEdit && trade) {
      setForm({
        date: trade.date || '',
        entryTime: trade.entry || '',
        exitTime: trade.exit || '',
        direction: trade.dir || 'Long',
        symbol: trade.symbol || '',
        strategyId: trade.strategyId || '',
        mae: trade.mae != null ? String(trade.mae) : '',
        mfe: trade.mfe != null ? String(trade.mfe) : '',
        sl: isBacktest ? slPointsToDisplay(trade.slPoints) : '',
        entryPrice: trade.entryPrice != null ? String(trade.entryPrice) : '',
        exitPrice: trade.exitPrice != null ? String(trade.exitPrice) : '',
        takeProfit: trade.takeProfit != null ? String(trade.takeProfit) : '',
        stopLoss: trade.stopLoss != null ? String(trade.stopLoss) : '',
        initialStopLoss: trade.initialStopLoss != null ? String(trade.initialStopLoss) : '',
        initialRiskAmount: trade.initialRiskAmount != null ? String(trade.initialRiskAmount) : '',
        slippagePoints: trade.slippagePoints != null ? String(trade.slippagePoints) : '',
        pnl: trade.pnl != null ? String(trade.pnl) : '',
        quantity: trade.quantity != null ? String(trade.quantity) : '',
        commission: trade.commission != null ? String(trade.commission) : '',
        notes: trade.notes || '',
        behaviorTags: normalizeBehaviorTags(trade.behaviorTags),
        customTagIds: normalizeCustomTagIds(trade.customTagIds),
        executionScore: normalizeExecutionScore(trade.executionScore),
        playbookChecks: normalizePlaybookChecks(trade.playbookChecks),
      });

      const initialCustom = {};
      customKeys.forEach((k) => {
        const v = trade.dynamic?.[k];
        initialCustom[k] = v != null && v !== '—' ? String(v) : '';
      });
      setCustom(initialCustom);
      const legs = Array.isArray(trade.executionLegs) ? trade.executionLegs : [];
      const opts = Array.isArray(trade.optionsDetails) ? trade.optionsDetails : [];
      setExecutionLegs(legs);
      setOptionsDetails(opts);
      setShowLegsPanel(legs.length > 0);
      setShowOptionsPanel(opts.length > 0);
    } else {
      const now = new Date();
      const todayIso = now.toISOString().slice(0, 10);
      const nowHhmm = now.toTimeString().slice(0, 5);
      setForm({
        ...EMPTY,
        sl: '',
        ...(initialDraft
          ? {
              date: initialDraft.date || todayIso,
              entryTime: initialDraft.entryTime || nowHhmm,
              exitTime: initialDraft.exitTime || nowHhmm,
              direction: initialDraft.direction || 'Long',
              symbol: initialDraft.symbol || '',
              entryPrice: initialDraft.entryPrice != null ? String(initialDraft.entryPrice) : '',
              exitPrice: initialDraft.exitPrice != null ? String(initialDraft.exitPrice) : '',
              stopLoss: initialDraft.stopLoss != null ? String(initialDraft.stopLoss) : '',
              takeProfit: initialDraft.takeProfit != null ? String(initialDraft.takeProfit) : '',
              quantity: initialDraft.quantity != null ? String(initialDraft.quantity) : '1',
              pnl: initialDraft.pnl != null ? String(initialDraft.pnl) : '0',
              notes: initialDraft.notes || '',
            }
          : {}),
      });
      const initialCustom = {};
      customKeys.forEach((k) => { initialCustom[k] = ''; });
      setCustom(initialCustom);
      setExecutionLegs([]);
      setOptionsDetails([]);
      setShowLegsPanel(false);
      setShowOptionsPanel(false);
    }

    setError('');
  }, [isOpen, isEdit, trade, account, customKeys, isBacktest, initialDraft]);

  if (!isOpen || !account) return null;

  const set = (k, v) => setForm((p) => ({ ...p, [k]: v }));
  const setC = (k, v) => setCustom((p) => ({ ...p, [k]: v }));

  const validate = () => {
    if (!form.date || !form.entryTime || !form.exitTime) {
      return 'Date, Entry Time and Exit Time are required.';
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(form.date)) return 'Date must be YYYY-MM-DD.';
    if (!/^\d{2}:\d{2}$/.test(form.entryTime)) return 'Entry Time must be HH:MM.';
    if (!/^\d{2}:\d{2}$/.test(form.exitTime))  return 'Exit Time must be HH:MM.';

    if (!form.symbol || !String(form.symbol).trim()) {
      return 'Symbol is required.';
    }

  if (!form.direction) {
    return 'Direction is required.';
  }

    const q = Number(form.quantity);
    if (form.quantity === '' || !Number.isFinite(q) || q <= 0) {
      return 'Quantity must be a positive number.';
    }

    if (isBacktest) {
      if (form.mae === '' || Number.isNaN(Number(form.mae))) return 'MAE is required.';
      if (form.mfe === '' || Number.isNaN(Number(form.mfe))) return 'MFE is required.';
      const pts = resolveSLPoints(form.sl);
      if (pts == null) {
        return 'SL is required for every Backtest trade (in points).';
      }
    } else {
      if (form.pnl === '' || Number.isNaN(Number(form.pnl))) {
        return 'P&L is required.';
      }

  if (account?.type !== 'Backtest') {
    if (form.entryPrice === '' || Number.isNaN(Number(form.entryPrice))) {
      return 'Entry Price is required for Live/Demo trades.';
    }
    if (form.exitPrice === '' || Number.isNaN(Number(form.exitPrice))) {
      return 'Exit Price is required for Live/Demo trades.';
    }
  }
    }
    return null;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (saving) return;
    setError('');
    const v = validate();
    if (v) { setError(v); return; }

    const base = {
      date: form.date,
      entryTime: form.entryTime,
      exitTime: form.exitTime,
      direction: form.direction,
      symbol: form.symbol.trim(),
      strategyId: form.strategyId || null,
      pnl: form.pnl === '' ? 0 : Number(form.pnl) || 0,
      quantity: Number(form.quantity),
      notes: form.notes.trim(),
      behaviorTags: normalizeBehaviorTags(form.behaviorTags),
      customTagIds: normalizeCustomTagIds(form.customTagIds),
      executionScore: normalizeExecutionScore(form.executionScore),
      playbookChecks: form.strategyId ? normalizePlaybookChecks(form.playbookChecks) : {},
    };
    const parsedCommission = form.commission === '' ? null : Number(form.commission);
    const commissionValue = Number.isFinite(parsedCommission) && parsedCommission >= 0 ? parsedCommission : null;


    const payload = isBacktest
      ? {
          ...base,
          mae: Number(form.mae),
          mfe: Number(form.mfe),
          slPoints: resolveSLPoints(form.sl),
          pnl: 0,
          commission: commissionValue,
        }
        : {
          ...base,
          entryPrice: form.entryPrice === '' ? null : Number(form.entryPrice),
          exitPrice: form.exitPrice === '' ? null : Number(form.exitPrice),
          takeProfit: form.takeProfit === '' ? null : Number(form.takeProfit),
          stopLoss: form.stopLoss === '' ? null : Number(form.stopLoss),
          initialStopLoss: form.initialStopLoss === '' ? null : Number(form.initialStopLoss),
          initialRiskAmount: form.initialRiskAmount === '' ? null : Number(form.initialRiskAmount),
          slippagePoints: form.slippagePoints === '' ? null : Number(form.slippagePoints),
          commission: commissionValue,
        };

    if (executionLegs.length > 0) {
      payload.executionLegs = executionLegs.map((l) => ({
        legType: l.legType || 'entry',
        side: l.side || 'buy',
        quantity: Math.max(0.0001, Number(l.quantity) || 1),
        price: Math.max(0, Number(l.price) || 0),
        fee: Math.max(0, Number(l.fee) || 0),
        executedAt: l.executedAt || '',
        notes: l.notes || '',
      }));
    } else if (isEdit) {
      payload.executionLegs = [];
    }

    if (optionsDetails.length > 0) {
      payload.optionsDetails = optionsDetails.map((o, idx) => ({
        legIndex: idx,
        strategyType: o.strategyType || 'single',
        optionType: o.optionType || 'call',
        side: o.side || 'long',
        strike: Math.max(0.01, Number(o.strike) || 100),
        expiration: o.expiration || form.date || '2026-12-18',
        contracts: Math.max(0.01, Number(o.contracts) || 1),
        entryPremium: o.entryPremium === '' || o.entryPremium == null ? null : Number(o.entryPremium),
        exitPremium: o.exitPremium === '' || o.exitPremium == null ? null : Number(o.exitPremium),
        iv: o.iv === '' || o.iv == null ? null : Number(o.iv),
        delta: o.delta === '' || o.delta == null ? null : Number(o.delta),
        gamma: o.gamma === '' || o.gamma == null ? null : Number(o.gamma),
        theta: o.theta === '' || o.theta == null ? null : Number(o.theta),
        vega: o.vega === '' || o.vega == null ? null : Number(o.vega),
        status: o.status || 'open',
      }));
    } else if (isEdit) {
      payload.optionsDetails = [];
    }

    Object.entries(custom).forEach(([k, v]) => {
      if (RESERVED_TRADE_KEYS.has(k)) return;
      payload[k] = v == null ? '' : String(v);
    });

    try {
      if (isEdit) {
        await updateTrade.mutateAsync({ tradeId: trade.id, data: payload });
      } else {
        await createTrade.mutateAsync({ accountId: account.id, data: payload });
      }
      onClose();
    } catch (err) {
      setError(err?.message || `Could not ${isEdit ? 'update' : 'save'} trade.`);
    }
  };

  return (
    <Portal>
      <style>{CSS}</style>
      <div
        className="at-overlay"
        onClick={(e) => {
          if (e.target === e.currentTarget && !saving) onClose();
        }}
      >
        <div className="at-modal">
          <div className="at-head">
            <div>
              <h2 className="at-title">{isEdit ? 'Edit Trade' : 'Add Trade'}</h2>
              <p className="at-sub">
                {isEdit ? (
                  <>Editing a trade on <b>{account.name}</b></>
                ) : (
                  <>Manually log a single {isBacktest ? 'test' : 'trade'} to <b>{account.name}</b></>
                )}
              </p>
            </div>
            <button
              className="at-close"
              onClick={onClose}
              disabled={saving}
              aria-label="Close"
            >
              <FaTimes />
            </button>
          </div>

          <form onSubmit={handleSubmit} style={{ display: 'contents' }}>
            <div className="at-body">

              {error && <div className="at-error">{error}</div>}

              <div className="at-section">
                <span className="at-section-title">Execution</span>

                <div className="at-grid-3">
                  <div>
                    <label className="at-label">Date<span className="req">*</span></label>
                    <input
                      type="date"
                      className="at-input"
                      value={form.date}
                      onChange={(e) => set('date', e.target.value)}
                      disabled={saving}
                      required
                    />
                  </div>
                  <div>
                    <label className="at-label">Entry Time<span className="req">*</span></label>
                    <input
                      type="time"
                      className="at-input"
                      value={form.entryTime}
                      onChange={(e) => set('entryTime', e.target.value)}
                      disabled={saving}
                      required
                    />
                  </div>
                  <div>
                    <label className="at-label">Exit Time<span className="req">*</span></label>
                    <input
                      type="time"
                      className="at-input"
                      value={form.exitTime}
                      onChange={(e) => set('exitTime', e.target.value)}
                      disabled={saving}
                      required
                    />
                  </div>
                </div>

                <div className="at-grid-2">
                  <div>
                    <label className="at-label">Direction<span className="req">*</span></label>
                    <select
                      className="at-select"
                      value={form.direction}
                      onChange={(e) => set('direction', e.target.value)}
                      disabled={saving}
                    >
                      <option value="Long">Long</option>
                      <option value="Short">Short</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="at-symbol" className="at-label">
                      Symbol<span className="req">*</span>
                    </label>
                    <SymbolSelect
                      id="at-symbol"
                      value={form.symbol}
                      onChange={(code) => set('symbol', code)}
                      placeholder="Select symbol..."
                      disabled={saving}
                    />
                  </div>
                </div>

                <div>
                  <div className="at-section-head" style={{ marginBottom: 6 }}>
                    <label className="at-label" style={{ marginBottom: 0 }}>
                      Strategy / Playbook
                      <span className="opt">optional</span>
                    </label>
                    <button
                      type="button"
                      className="utp-link-btn"
                      disabled={saving}
                      onClick={() => setStrategyModalOpen(true)}
                      style={{
                        border: '1px solid rgba(255,255,255,.12)',
                        background: 'rgba(255,255,255,.04)',
                        color: 'var(--accent)',
                        padding: '3px 8px',
                        borderRadius: 6,
                        fontFamily: "'JetBrains Mono', ui-monospace, monospace",
                        fontSize: 10,
                        fontWeight: 700,
                        cursor: 'pointer',
                      }}
                    >
                      + Create strategy
                    </button>
                  </div>
                  {availableStrategies.length > 0 ? (
                    <select
                      className="at-select"
                      value={form.strategyId}
                      onChange={(e) => {
                        const nextId = e.target.value;
                        set('strategyId', nextId);
                        if (!nextId) set('playbookChecks', {});
                      }}
                      disabled={saving}
                    >
                      <option value="">-- None --</option>
                      {availableStrategies.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                          {s.status === 'archived' ? ' (archived)' : ''}
                          {s.status === 'paused' ? ' (paused)' : ''}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <p className="at-field-hint" style={{ marginTop: 0 }}>
                      No playbooks saved yet. Create one to check setup rules on each trade.
                    </p>
                  )}
                </div>

                {selectedStrategy && (
                  <PlaybookChecklistField
                    strategy={selectedStrategy}
                    value={form.playbookChecks}
                    onChange={(next) => set('playbookChecks', next)}
                    disabled={saving}
                  />
                )}
              </div>

              <div className="at-section">
                <span className="at-section-title">Outcome</span>

                {isBacktest ? (
                  <>
                    <div>
                      <label className="at-label">SL (points)<span className="req">*</span></label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        className="at-input"
                        placeholder="e.g. 12.5"
                        value={form.sl}
                        onChange={(e) => set('sl', e.target.value)}
                        disabled={saving}
                      />
                      <p className="at-field-hint">
                        Distance to the stop in <b>index points</b>. 1 tick = 0.25 pts on NQ/ES. This defines 1R.
                      </p>
                    </div>

                    <div className="at-grid-2">
                      <div>
                        <label className="at-label">MAE<span className="req">*</span></label>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          className="at-input"
                          placeholder="0.00"
                          value={form.mae}
                          onChange={(e) => set('mae', e.target.value)}
                          disabled={saving}
                          required
                        />
                      </div>
                      <div>
                        <label className="at-label">MFE<span className="req">*</span></label>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          className="at-input"
                          placeholder="0.00"
                          value={form.mfe}
                          onChange={(e) => set('mfe', e.target.value)}
                          disabled={saving}
                          required
                        />
                      </div>
                    </div>

                    <div className="at-grid-2">
                      <div>
                        <label className="at-label">Quantity<span className="req">*</span></label>
                        <input
                          type="number"
                          step="any"
                          min="0"
                          className="at-input"
                          placeholder="1"
                          value={form.quantity}
                          onChange={(e) => set('quantity', e.target.value)}
                          disabled={saving}
                          required
                        />
                      </div>
                      <div>
                        <label className="at-label">
                          Commission
                          <span className="opt">optional</span>
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          className="at-input"
                          placeholder="0.00"
                          value={form.commission}
                          onChange={(e) => set('commission', e.target.value)}
                          disabled={saving}
                        />
                      </div>
                    </div>

                    <RPreview form={form} initialR={currentR} />
                  </>
                ) : (
                  <>
                    <div className="at-grid-2">
                      <div>
                        <label className="at-label">Entry Price</label>
                        <input
                          type="number"
                          step="any"
                          className="at-input"
                          placeholder="0.00"
                          value={form.entryPrice}
                          onChange={(e) => set('entryPrice', e.target.value)}
                          disabled={saving}
                        />
                      </div>
                      <div>
                        <label className="at-label">Exit Price</label>
                        <input
                          type="number"
                          step="any"
                          className="at-input"
                          placeholder="0.00"
                          value={form.exitPrice}
                          onChange={(e) => set('exitPrice', e.target.value)}
                          disabled={saving}
                        />
                      </div>
                    </div>

                    <div className="at-grid-2">
                      <div>
                        <label className="at-label">Stop Loss</label>
                        <input
                          type="number"
                          step="any"
                          className="at-input"
                          placeholder="0.00"
                          value={form.stopLoss}
                          onChange={(e) => set('stopLoss', e.target.value)}
                          disabled={saving}
                        />
                      </div>
                      <div>
                        <label className="at-label">Take Profit</label>
                        <input
                          type="number"
                          step="any"
                          className="at-input"
                          placeholder="0.00"
                          value={form.takeProfit}
                          onChange={(e) => set('takeProfit', e.target.value)}
                          disabled={saving}
                        />
                      </div>
                    </div>

                    <div className="at-grid-2">
                      <div>
                        <label className="at-label">Quantity<span className="req">*</span></label>
                        <input
                          type="number"
                          step="any"
                          min="0"
                          className="at-input"
                          placeholder="1"
                          value={form.quantity}
                          onChange={(e) => set('quantity', e.target.value)}
                          disabled={saving}
                          required
                        />
                      </div>
                      <div>
                        <label className="at-label">P&amp;L<span className="req">*</span></label>
                        <input
                          type="number"
                          step="0.01"
                          className="at-input"
                          placeholder="0.00"
                          value={form.pnl}
                          onChange={(e) => set('pnl', e.target.value)}
                          disabled={saving}
                          required
                        />
                      </div>
                    </div>


                    <div className="at-grid-2">
                      <div>
                        <label className="at-label">
                          Commission
                          <span className="opt">optional</span>
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          className="at-input"
                          placeholder="0.00"
                          value={form.commission}
                          onChange={(e) => set('commission', e.target.value)}
                          disabled={saving}
                        />
                      </div>
                      <div>
                        <label className="at-label">
                          Slippage (pts)
                          <span className="opt">optional</span>
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          className="at-input"
                          placeholder="0.00"
                          value={form.slippagePoints}
                          onChange={(e) => set('slippagePoints', e.target.value)}
                          disabled={saving}
                        />
                      </div>
                    </div>

                    <div className="at-grid-2">
                      <div>
                        <label className="at-label">
                          Planned Initial Stop Loss
                          <span className="opt">stop-drift tracking</span>
                        </label>
                        <input
                          type="number"
                          step="any"
                          className="at-input"
                          placeholder="Original SL before move"
                          value={form.initialStopLoss}
                          onChange={(e) => set('initialStopLoss', e.target.value)}
                          disabled={saving}
                        />
                      </div>
                      <div>
                        <label className="at-label">
                          Initial Risk ($)
                          <span className="opt">1R dollar plan</span>
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          className="at-input"
                          placeholder="e.g. 250.00"
                          value={form.initialRiskAmount}
                          onChange={(e) => set('initialRiskAmount', e.target.value)}
                          disabled={saving}
                        />
                      </div>
                    </div>

                    {liveRealizedR != null && (
                      <div className="at-r-preview">
                        <div className="at-r-row">
                          <span className="at-r-label">Realized R-Multiple (from Entry / Stop Loss / Exit)</span>
                          <span
                            style={{
                              fontWeight: 700,
                              fontVariantNumeric: 'tabular-nums',
                              color: liveRealizedR >= 0 ? '#18D49E' : '#F45866',
                            }}
                          >
                            {liveRealizedR >= 0 ? '+' : ''}
                            {liveRealizedR.toFixed(2)}R
                          </span>
                        </div>
                      </div>
                    )}
                  </>
                )}
              </div>

              <div className="at-section">
                <div className="at-section-head">
                  <span className="at-section-title">Discipline &amp; Psychology</span>
                  <span className="at-score-summary">
                    {form.executionScore
                      ? `${form.executionScore} / 5 · ${EXECUTION_SCORE_LABELS[form.executionScore]}`
                      : 'Score unrated'}
                  </span>
                </div>

                <div>
                  <label className="at-label">
                    Execution Discipline Score
                    <span className="opt">1 (impulsive) – 5 (A+ discipline)</span>
                  </label>
                  <div className="at-score-row" role="group" aria-label="Execution discipline score">
                    {EXECUTION_SCORES.map((score) => {
                      const active = form.executionScore === score;
                      const tone = score <= 2 ? 'is-low' : score >= 4 ? 'is-high' : '';
                      return (
                        <button
                          key={score}
                          type="button"
                          aria-pressed={active}
                          className={`at-score-btn${active ? ` is-active ${tone}` : ''}`}
                          onClick={() => set('executionScore', active ? null : score)}
                          disabled={saving}
                          title={`${score} — ${EXECUTION_SCORE_LABELS[score]}`}
                        >
                          {score}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <UnifiedTagPicker
                  behaviorTags={form.behaviorTags}
                  customTagIds={form.customTagIds}
                  onBehaviorChange={(v) => set('behaviorTags', v)}
                  onCustomChange={(v) => set('customTagIds', v)}
                  disabled={saving}
                />
              </div>

              <div>
                <div className="at-section-head" style={{ marginBottom: 6 }}>
                  <label className="at-label" style={{ marginBottom: 0 }}>Notes</label>
                  <VoiceNoteButton
                    onTranscript={(txt) =>
                      set('notes', form.notes ? `${form.notes} ${txt}` : txt)
                    }
                  />
                </div>
                <textarea
                  className="at-textarea"
                  placeholder="Optional - trade context, lessons learned..."
                  value={form.notes}
                  onChange={(e) => set('notes', e.target.value)}
                  disabled={saving}
                />
              </div>

              {!isBacktest && (
                <>
                  <div className="at-section">
                    <div className="at-section-head">
                      <span className="at-section-title">
                        Execution Fill Legs ({executionLegs.length})
                      </span>
                      <div className="flex items-center gap-2">
                        {executionLegs.length > 0 && (
                          <button
                            type="button"
                            className="at-btn"
                            style={{ height: 26, padding: '0 8px', fontSize: 10 }}
                            onClick={() => {
                              const entries = executionLegs.filter((l) => l.legType === 'entry' || l.legType === 'scale_in');
                              const exits = executionLegs.filter((l) => l.legType === 'exit' || l.legType === 'scale_out');
                              const eQty = entries.reduce((s, l) => s + (Number(l.quantity) || 0), 0);
                              const xQty = exits.reduce((s, l) => s + (Number(l.quantity) || 0), 0);
                              const fees = executionLegs.reduce((s, l) => s + (Number(l.fee) || 0), 0);
                              if (eQty > 0) {
                                const avgE = entries.reduce((s, l) => s + Number(l.price) * Number(l.quantity), 0) / eQty;
                                set('entryPrice', avgE.toFixed(4));
                                set('quantity', String(eQty));
                              }
                              if (xQty > 0) {
                                const avgX = exits.reduce((s, l) => s + Number(l.price) * Number(l.quantity), 0) / xQty;
                                set('exitPrice', avgX.toFixed(4));
                              }
                              if (fees > 0) set('commission', fees.toFixed(2));
                            }}
                          >
                            Apply Weighted Avg
                          </button>
                        )}
                        <button
                          type="button"
                          className="at-btn"
                          style={{ height: 26, padding: '0 8px', fontSize: 10 }}
                          onClick={() => {
                            setShowLegsPanel((v) => !v);
                            if (executionLegs.length === 0) {
                              setExecutionLegs([
                                { legType: 'entry', side: form.direction === 'Short' ? 'sell' : 'buy', quantity: Number(form.quantity) || 1, price: Number(form.entryPrice) || 0, fee: 0, executedAt: form.entryTime || '' },
                              ]);
                            }
                          }}
                        >
                          {showLegsPanel ? 'Hide Legs' : '+ Add Fill Legs'}
                        </button>
                      </div>
                    </div>

                    {showLegsPanel && (
                      <div className="space-y-2">
                        {executionLegs.map((leg, idx) => (
                          <div key={idx} className="grid grid-cols-6 gap-1.5 items-center">
                            <select
                              className="at-select"
                              value={leg.legType}
                              onChange={(e) => setExecutionLegs((prev) => prev.map((x, i) => (i === idx ? { ...x, legType: e.target.value } : x)))}
                            >
                              <option value="entry">Entry</option>
                              <option value="scale_in">Scale In</option>
                              <option value="scale_out">Partial TP</option>
                              <option value="exit">Final Exit</option>
                            </select>
                            <select
                              className="at-select"
                              value={leg.side}
                              onChange={(e) => setExecutionLegs((prev) => prev.map((x, i) => (i === idx ? { ...x, side: e.target.value } : x)))}
                            >
                              <option value="buy">Buy</option>
                              <option value="sell">Sell</option>
                            </select>
                            <input
                              type="number"
                              step="any"
                              className="at-input"
                              placeholder="Qty"
                              value={leg.quantity}
                              onChange={(e) => setExecutionLegs((prev) => prev.map((x, i) => (i === idx ? { ...x, quantity: e.target.value } : x)))}
                            />
                            <input
                              type="number"
                              step="any"
                              className="at-input"
                              placeholder="Price"
                              value={leg.price}
                              onChange={(e) => setExecutionLegs((prev) => prev.map((x, i) => (i === idx ? { ...x, price: e.target.value } : x)))}
                            />
                            <input
                              type="number"
                              step="0.01"
                              className="at-input"
                              placeholder="Fee $"
                              value={leg.fee}
                              onChange={(e) => setExecutionLegs((prev) => prev.map((x, i) => (i === idx ? { ...x, fee: e.target.value } : x)))}
                            />
                            <button
                              type="button"
                              className="at-btn at-btn-cancel"
                              style={{ height: 34, padding: '0 8px' }}
                              onClick={() => setExecutionLegs((prev) => prev.filter((_, i) => i !== idx))}
                            >
                              Remove
                            </button>
                          </div>
                        ))}
                        <button
                          type="button"
                          className="at-btn"
                          style={{ height: 28, fontSize: 11 }}
                          onClick={() => setExecutionLegs((prev) => [...prev, { legType: 'scale_out', side: form.direction === 'Short' ? 'buy' : 'sell', quantity: 1, price: Number(form.exitPrice) || 0, fee: 0, executedAt: form.exitTime || '' }])}
                        >
                          <FaPlus size={10} /> Add Execution Fill
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="at-section">
                    <div className="at-section-head">
                      <span className="at-section-title">
                        Multi-Leg Options &amp; Greeks ({optionsDetails.length})
                      </span>
                      <button
                        type="button"
                        className="at-btn"
                        style={{ height: 26, padding: '0 8px', fontSize: 10 }}
                        onClick={() => {
                          setShowOptionsPanel((v) => !v);
                          if (optionsDetails.length === 0) {
                            setOptionsDetails([
                              { strategyType: 'vertical', optionType: 'call', side: 'long', strike: 100, expiration: form.date || '2026-12-18', contracts: Number(form.quantity) || 1, entryPremium: '', exitPremium: '', iv: '', delta: '', gamma: '', theta: '', vega: '', status: 'open' },
                            ]);
                          }
                        }}
                      >
                        {showOptionsPanel ? 'Hide Options' : '+ Add Option Legs'}
                      </button>
                    </div>

                    {showOptionsPanel && (
                      <div className="space-y-2.5">
                        {optionsDetails.map((opt, idx) => (
                          <div key={idx} className="rounded-lg border border-white/10 bg-black/30 p-2.5 space-y-2">
                            <div className="grid grid-cols-5 gap-1.5">
                              <select
                                className="at-select"
                                value={opt.strategyType}
                                onChange={(e) => setOptionsDetails((prev) => prev.map((x, i) => (i === idx ? { ...x, strategyType: e.target.value } : x)))}
                              >
                                <option value="single">Single</option>
                                <option value="vertical">Vertical</option>
                                <option value="iron_condor">Iron Condor</option>
                                <option value="straddle">Straddle</option>
                                <option value="strangle">Strangle</option>
                                <option value="calendar">Calendar</option>
                                <option value="butterfly">Butterfly</option>
                                <option value="covered">Covered</option>
                              </select>
                              <select
                                className="at-select"
                                value={opt.side}
                                onChange={(e) => setOptionsDetails((prev) => prev.map((x, i) => (i === idx ? { ...x, side: e.target.value } : x)))}
                              >
                                <option value="long">Long</option>
                                <option value="short">Short</option>
                              </select>
                              <select
                                className="at-select"
                                value={opt.optionType}
                                onChange={(e) => setOptionsDetails((prev) => prev.map((x, i) => (i === idx ? { ...x, optionType: e.target.value } : x)))}
                              >
                                <option value="call">Call</option>
                                <option value="put">Put</option>
                              </select>
                              <input
                                type="number"
                                step="any"
                                className="at-input"
                                placeholder="Strike"
                                value={opt.strike}
                                onChange={(e) => setOptionsDetails((prev) => prev.map((x, i) => (i === idx ? { ...x, strike: e.target.value } : x)))}
                              />
                              <input
                                type="date"
                                className="at-input"
                                value={opt.expiration}
                                onChange={(e) => setOptionsDetails((prev) => prev.map((x, i) => (i === idx ? { ...x, expiration: e.target.value } : x)))}
                              />
                            </div>
                            <div className="grid grid-cols-6 gap-1.5">
                              <input type="number" step="any" className="at-input" placeholder="IV %" value={opt.iv ?? ''} onChange={(e) => setOptionsDetails((prev) => prev.map((x, i) => (i === idx ? { ...x, iv: e.target.value } : x)))} />
                              <input type="number" step="any" className="at-input" placeholder="Delta" value={opt.delta ?? ''} onChange={(e) => setOptionsDetails((prev) => prev.map((x, i) => (i === idx ? { ...x, delta: e.target.value } : x)))} />
                              <input type="number" step="any" className="at-input" placeholder="Theta" value={opt.theta ?? ''} onChange={(e) => setOptionsDetails((prev) => prev.map((x, i) => (i === idx ? { ...x, theta: e.target.value } : x)))} />
                              <input type="number" step="any" className="at-input" placeholder="Contracts" value={opt.contracts ?? 1} onChange={(e) => setOptionsDetails((prev) => prev.map((x, i) => (i === idx ? { ...x, contracts: e.target.value } : x)))} />
                              <select
                                className="at-select"
                                value={opt.status || 'open'}
                                onChange={(e) => setOptionsDetails((prev) => prev.map((x, i) => (i === idx ? { ...x, status: e.target.value } : x)))}
                              >
                                <option value="open">Open</option>
                                <option value="closed">Closed</option>
                                <option value="expired">Expired</option>
                                <option value="assigned">Assigned</option>
                                <option value="exercised">Exercised</option>
                              </select>
                              <button
                                type="button"
                                className="at-btn at-btn-cancel"
                                style={{ height: 34, padding: '0 8px' }}
                                onClick={() => setOptionsDetails((prev) => prev.filter((_, i) => i !== idx))}
                              >
                                Del
                              </button>
                            </div>
                          </div>
                        ))}
                        <button
                          type="button"
                          className="at-btn"
                          style={{ height: 28, fontSize: 11 }}
                          onClick={() => setOptionsDetails((prev) => [...prev, { strategyType: prev[0]?.strategyType || 'vertical', optionType: 'call', side: 'short', strike: 105, expiration: form.date || '2026-12-18', contracts: 1, status: 'open' }])}
                        >
                          <FaPlus size={10} /> Add Option Leg
                        </button>
                      </div>
                    )}
                  </div>
                </>
              )}

              {customKeys.length > 0 && (
                <div className="at-section">
                  <span className="at-section-title">Custom Columns</span>
                  <div className="at-grid-2">
                    {customKeys.map((k) => (
                      <div key={k}>
                        <label className="at-label">{k}</label>
                        <CustomColumnField
                          name={k}
                          config={columnConfigs[k]}
                          value={custom[k] ?? ''}
                          onChange={(v) => setC(k, v)}
                          disabled={saving}
                        />
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="at-foot">
              <button
                type="button"
                className="at-btn at-btn-cancel"
                onClick={onClose}
                disabled={saving}
              >
                Cancel
              </button>
              <div style={{ flex: 1 }} />
              <button
                type="submit"
                className="at-btn at-btn-primary"
                disabled={saving}
              >
                {saving ? (
                  <>
                    <span className="at-spinner" />
                    <span>{isEdit ? 'Saving...' : 'Adding...'}</span>
                  </>
                ) : isEdit ? (
                  <>
                    <FaCheck size={11} />
                    <span>Save Changes</span>
                  </>
                ) : (
                  <>
                    <FaPlus size={11} />
                    <span>Add Trade</span>
                  </>
                )}
              </button>
            </div>
          </form>
        </div>
      </div>

      <StrategyFormModal
        isOpen={strategyModalOpen}
        onClose={() => setStrategyModalOpen(false)}
        onSaved={(created) => {
          if (created?.id) set('strategyId', created.id);
        }}
      />
    </Portal>
  );
}
