import { useEffect, useMemo, useState } from 'react';
import { FaTimes, FaCheck, FaEdit, FaShareAlt } from 'react-icons/fa';
import { toast } from 'sonner';
import {
  EXECUTION_SCORES,
  EXECUTION_SCORE_LABELS,
  normalizeBehaviorTags,
  normalizeCustomTagIds,
  normalizeExecutionScore,
  normalizePlaybookChecks,
  computeRealizedR,
} from '@mavrix/shared';
import Portal from '@/shared/components/Portal';
import { useAccounts } from '@/shared/api/accounts';
import { useStrategies } from '@/shared/api/strategies';
import { useTags } from '@/shared/api/tags';
import { useUpdateTrade } from '@/shared/api/trades';
import ShareModal from '@/shared/reports/ShareModal';
import UnifiedTagPicker from './UnifiedTagPicker';
import PlaybookChecklistField from './PlaybookChecklistField';

const CSS = `
  .trd-overlay {
    position: fixed; inset: 0; z-index: 1050;
    background: rgba(6,7,9,.72); backdrop-filter: blur(8px);
    display: flex; justify-content: flex-end;
    animation: trdFade .16s ease;
  }
  .trd-drawer {
    --line: rgba(255,255,255,.09);
    --line-soft: rgba(255,255,255,.05);
    --ink-1: #EEF0F5; --ink-2: #949CAB; --ink-3: #6C7686;
    width: 100%; max-width: 520px; height: 100vh; height: 100dvh;
    background: linear-gradient(180deg, #151820, #0B0D12);
    border-left: 1px solid var(--line);
    box-shadow: -24px 0 80px rgba(0,0,0,.75);
    display: flex; flex-direction: column;
    color: var(--ink-1);
    font-family: var(--font-sans, 'Plus Jakarta Sans', system-ui, sans-serif);
    animation: trdSlide .2s var(--ease-out, cubic-bezier(0.16, 1, 0.3, 1));
  }
  .trd-head {
    padding: 18px 20px 14px;
    border-bottom: 1px solid var(--line-soft);
    display: flex; align-items: flex-start; justify-content: space-between; gap: 12px;
  }
  .trd-title {
    margin: 0; font-family: var(--font-display, 'Outfit', system-ui, sans-serif);
    font-size: calc(17px * var(--font-scale, 1)); font-weight: 700; letter-spacing: -.015em;
    display: flex; align-items: center; gap: 8px; flex-wrap: wrap;
  }
  .trd-sub {
    margin: 4px 0 0; font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(11.5px * var(--font-scale, 1)); color: var(--ink-2); font-variant-numeric: tabular-nums;
  }
  .trd-head-actions { display: inline-flex; align-items: center; gap: 6px; flex-shrink: 0; }
  .trd-icon-btn {
    height: 32px; padding: 0 10px; border-radius: 8px;
    border: 1px solid rgba(255,255,255,.1);
    background: rgba(255,255,255,.03); color: var(--ink-2);
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(11px * var(--font-scale, 1)); font-weight: 600; cursor: pointer;
    display: inline-flex; align-items: center; gap: 6px;
    transition: border-color .15s, color .15s, background-color .15s;
  }
  .trd-icon-btn:hover:not(:disabled) {
    color: var(--ink-1); border-color: rgba(255,255,255,.22); background: rgba(255,255,255,.06);
  }
  .trd-body {
    flex: 1; overflow-y: auto; padding: 18px 20px;
    display: flex; flex-direction: column; gap: 16px;
  }
  .trd-metrics {
    display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px;
    padding: 12px; border-radius: 10px;
    background: rgba(255,255,255,.025);
    border: 1px solid var(--line-soft);
  }
  .trd-metric { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
  .trd-metric-k {
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(9.5px * var(--font-scale, 1)); font-weight: 700; letter-spacing: .12em; text-transform: uppercase;
    color: var(--ink-3);
  }
  .trd-metric-v {
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(12.5px * var(--font-scale, 1)); font-weight: 700; font-variant-numeric: tabular-nums;
    color: var(--ink-1);
  }
  .trd-field { display: flex; flex-direction: column; gap: 6px; }
  .trd-label-row {
    display: flex; align-items: center; justify-content: space-between; gap: 8px;
  }
  .trd-label {
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(10px * var(--font-scale, 1)); font-weight: 700; letter-spacing: .12em; text-transform: uppercase;
    color: var(--ink-3);
  }
  .trd-select, .trd-textarea {
    width: 100%; padding: 9px 12px; border-radius: 10px;
    background: rgba(6,7,9,.72); border: 1px solid rgba(255,255,255,.1);
    color: var(--ink-1); font-size: calc(13px * var(--font-scale, 1)); outline: none; box-sizing: border-box;
    transition: border-color .15s;
  }
  .trd-select {
    font-family: 'JetBrains Mono', ui-monospace, monospace;
  }
  .trd-textarea {
    min-height: 92px; resize: vertical;
    font-family: var(--font-sans, 'Plus Jakarta Sans', system-ui, sans-serif);
    line-height: 1.5;
  }
  .trd-select:focus, .trd-textarea:focus { border-color: var(--accent, #E4B45A); }
  .trd-score-row {
    display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 6px;
  }
  .trd-score-btn {
    min-height: 38px; border-radius: 9px;
    border: 1px solid rgba(255,255,255,.1);
    background: rgba(6,7,9,.7); color: var(--ink-2);
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(12px * var(--font-scale, 1)); font-weight: 700; cursor: pointer;
    transition: border-color .15s, background-color .15s, color .15s;
  }
  .trd-score-btn:hover:not(:disabled):not(.is-active) {
    color: var(--ink-1); border-color: rgba(255,255,255,.22);
  }
  .trd-score-btn.is-active {
    background: color-mix(in srgb, var(--accent, #E4B45A) 16%, transparent);
    border-color: var(--accent, #E4B45A); color: var(--accent, #E4B45A);
  }
  .trd-score-btn.is-active.is-low {
    background: rgba(244,88,102,.14); border-color: rgba(244,88,102,.65); color: #FB7185;
  }
  .trd-score-btn.is-active.is-high {
    background: rgba(24,212,158,.14); border-color: rgba(24,212,158,.65); color: #18D49E;
  }
  .trd-foot {
    padding: 14px 20px; border-top: 1px solid var(--line-soft);
    display: flex; align-items: center; justify-content: space-between; gap: 10px;
    background: rgba(0,0,0,.18);
  }
  .trd-btn {
    height: 40px; padding: 0 16px; border-radius: 10px;
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(12px * var(--font-scale, 1)); font-weight: 700; cursor: pointer;
    display: inline-flex; align-items: center; gap: 7px;
    transition: border-color .15s, background-color .15s, transform .15s;
  }
  .trd-btn-cancel {
    border: 1px solid rgba(255,255,255,.12); background: rgba(255,255,255,.04); color: var(--ink-2);
  }
  .trd-btn-cancel:hover:not(:disabled) { color: var(--ink-1); border-color: rgba(255,255,255,.24); }
  .trd-btn-save {
    border: none;
    background: linear-gradient(135deg, var(--accent, #E4B45A), var(--accent-2, #D49E3B));
    color: #060709;
  }
  .trd-btn-save:hover:not(:disabled) { transform: translateY(-1px); }
  .trd-btn:disabled { opacity: .45; cursor: not-allowed; transform: none; }
  @keyframes trdFade { from { opacity: 0; } to { opacity: 1; } }
  @keyframes trdSlide { from { transform: translateX(24px); opacity: .6; } to { transform: none; opacity: 1; } }
  :root[data-density="compact"] .trd-head { padding: 13px 16px 10px; }
  :root[data-density="compact"] .trd-body { padding: 13px 16px; gap: 12px; }
  :root[data-density="compact"] .trd-metrics { padding: 9px 10px; gap: 6px; }
  :root[data-density="compact"] .trd-select,
  :root[data-density="compact"] .trd-textarea { padding: 7px 10px; }
  :root[data-density="compact"] .trd-score-btn { min-height: 32px; }
  :root[data-density="compact"] .trd-foot { padding: 10px 16px; }
  :root[data-density="compact"] .trd-btn { height: 34px; padding: 0 13px; }
  :root[data-motion="reduced"] .trd-overlay,
  :root[data-motion="reduced"] .trd-drawer { animation: none !important; }
  :root[data-motion="reduced"] .trd-drawer * { transition: none !important; }
  @media (prefers-reduced-motion: reduce) {
    :root:not([data-reduce-motion="off"]) .trd-overlay,
    :root:not([data-reduce-motion="off"]) .trd-drawer { animation: none !important; }
    :root:not([data-reduce-motion="off"]) .trd-drawer * { transition: none !important; }
  }
`;

function fmtMoney(v) {
  if (v == null || Number.isNaN(Number(v))) return '—';
  const n = Number(v);
  return `${n < 0 ? '-' : n > 0 ? '+' : ''}$${Math.abs(n).toFixed(2)}`;
}

function fmtNum(v) {
  if (v == null || Number.isNaN(Number(v))) return '—';
  return String(Number(v));
}

export default function TradeReviewDrawer({
  isOpen,
  onClose,
  trade,
  onOpenFullEdit,
  onShare,
  user = null,
}) {
  const { data: accounts = [] } = useAccounts();
  const { data: allStrategies = [] } = useStrategies();
  const { data: userTags = [] } = useTags();
  const updateM = useUpdateTrade();

  const [strategyId, setStrategyId] = useState('');
  const [playbookChecks, setPlaybookChecks] = useState({});
  const [executionScore, setExecutionScore] = useState(null);
  const [behaviorTags, setBehaviorTags] = useState([]);
  const [customTagIds, setCustomTagIds] = useState([]);
  const [notes, setNotes] = useState('');
  const [shareOpen, setShareOpen] = useState(false);

  const userTagMap = useMemo(
    () => Object.fromEntries(userTags.map((t) => [t.id, t])),
    [userTags]
  );

  useEffect(() => {
    if (!isOpen || !trade) return;
    setStrategyId(trade.strategyId || '');
    setPlaybookChecks(normalizePlaybookChecks(trade.playbookChecks));
    setExecutionScore(normalizeExecutionScore(trade.executionScore));
    setBehaviorTags(normalizeBehaviorTags(trade.behaviorTags));
    setCustomTagIds(normalizeCustomTagIds(trade.customTagIds));
    setNotes(trade.notes || '');
    setShareOpen(false);
  }, [isOpen, trade]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape' && !updateM.isPending) onClose?.();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, updateM.isPending, onClose]);

  const strategies = useMemo(() => {
    const list = allStrategies.filter(
      (s) => s.status !== 'archived' || s.id === trade?.strategyId || s.id === strategyId
    );
    return list.sort((a, b) => a.name.localeCompare(b.name));
  }, [allStrategies, trade?.strategyId, strategyId]);

  const selectedStrategy = useMemo(
    () => strategies.find((s) => s.id === strategyId) || trade?.strategy || null,
    [strategies, strategyId, trade?.strategy]
  );

  if (!isOpen || !trade) return null;

  const net =
    trade.netPnl != null
      ? Number(trade.netPnl)
      : (Number(trade.pnl) || 0) - (Number(trade.commission) > 0 ? Number(trade.commission) : 0);
  const dir = trade.dir || trade.direction || '—';
  const entryT = trade.entry || trade.entryTime || '';
  const exitT = trade.exit || trade.exitTime || '';
  const realizedR = computeRealizedR(trade);

  const handleSave = async () => {
    try {
      await updateM.mutateAsync({
        tradeId: trade.id,
        data: {
          strategyId: strategyId || null,
          playbookChecks,
          executionScore,
          behaviorTags,
          customTagIds,
          notes: notes.trim(),
        },
      });
      toast.success('Trade review saved');
      onClose?.();
    } catch (err) {
      toast.error(err?.message || 'Could not save trade review');
    }
  };

  return (
    <Portal>
      <style>{CSS}</style>
      <div
        className="trd-overlay"
        onClick={(e) => {
          if (e.target === e.currentTarget && !updateM.isPending) onClose?.();
        }}
      >
        <aside className="trd-drawer" role="dialog" aria-modal="true" aria-label="Trade review">
          <div className="trd-head">
            <div>
              <h2 className="trd-title">
                <span>{trade.symbol || 'Trade'}</span>
                <span style={{ color: dir === 'Long' ? '#18D49E' : dir === 'Short' ? '#FB7185' : 'var(--ink-2)' }}>
                  {dir}
                </span>
                <span style={{ color: net >= 0 ? '#18D49E' : '#FB7185' }}>
                  {fmtMoney(net)}
                </span>
              </h2>
              <p className="trd-sub">
                {trade.date}
                {entryT ? ` · ${entryT}` : ''}
                {exitT ? `–${exitT}` : ''}
                {trade.accountName ? ` · ${trade.accountName}` : ''}
              </p>
            </div>
            <div className="trd-head-actions">
              <button
                type="button"
                className="trd-icon-btn"
                disabled={updateM.isPending}
                onClick={() => {
                  if (onShare) {
                    onShare(trade);
                  } else {
                    setShareOpen(true);
                  }
                }}
                title="Share trade breakdown"
              >
                <FaShareAlt size={11} /> Share
              </button>
              {onOpenFullEdit && (
                <button
                  type="button"
                  className="trd-icon-btn"
                  disabled={updateM.isPending}
                  onClick={() => {
                    onClose?.();
                    onOpenFullEdit(trade);
                  }}
                >
                  <FaEdit size={11} /> Full edit
                </button>
              )}
              <button
                type="button"
                className="trd-icon-btn"
                disabled={updateM.isPending}
                onClick={onClose}
                aria-label="Close review drawer"
              >
                <FaTimes size={12} />
              </button>
            </div>
          </div>

          <div className="trd-body">
            <div className="trd-metrics">
              <div className="trd-metric">
                <span className="trd-metric-k">Entry / Exit</span>
                <span className="trd-metric-v">
                  {fmtNum(trade.entryPrice)} / {fmtNum(trade.exitPrice)}
                </span>
              </div>
              <div className="trd-metric">
                <span className="trd-metric-k">SL / TP</span>
                <span className="trd-metric-v">
                  {fmtNum(trade.stopLoss)} / {fmtNum(trade.takeProfit)}
                </span>
              </div>
              <div className="trd-metric">
                <span className="trd-metric-k">Realized R</span>
                <span
                  className="trd-metric-v"
                  style={{
                    color: realizedR == null ? 'var(--ink-2)' : realizedR >= 0 ? '#18D49E' : '#FB7185',
                  }}
                >
                  {realizedR == null ? '—' : `${realizedR >= 0 ? '+' : ''}${realizedR.toFixed(2)}R`}
                </span>
              </div>
            </div>

            <div className="trd-field">
              <label className="trd-label" htmlFor="trd-strategy">Playbook / Strategy</label>
              <select
                id="trd-strategy"
                className="trd-select"
                value={strategyId}
                disabled={updateM.isPending}
                onChange={(e) => {
                  const nextId = e.target.value;
                  setStrategyId(nextId);
                  if (!nextId) setPlaybookChecks({});
                }}
              >
                <option value="">-- Untagged --</option>
                {strategies.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}{s.status === 'paused' ? ' (paused)' : s.status === 'archived' ? ' (archived)' : ''}
                  </option>
                ))}
              </select>
            </div>

            {selectedStrategy && (
              <PlaybookChecklistField
                strategy={selectedStrategy}
                value={playbookChecks}
                onChange={setPlaybookChecks}
                disabled={updateM.isPending}
              />
            )}

            <div className="trd-field">
              <div className="trd-label-row">
                <span className="trd-label">Execution Discipline Score</span>
                <span className="trd-sub" style={{ margin: 0 }}>
                  {executionScore ? `${executionScore} / 5 · ${EXECUTION_SCORE_LABELS[executionScore]}` : 'Unrated'}
                </span>
              </div>
              <div className="trd-score-row" role="group" aria-label="Execution discipline score">
                {EXECUTION_SCORES.map((score) => {
                  const active = executionScore === score;
                  const tone = score <= 2 ? 'is-low' : score >= 4 ? 'is-high' : '';
                  return (
                    <button
                      key={score}
                      type="button"
                      aria-pressed={active}
                      disabled={updateM.isPending}
                      className={`trd-score-btn${active ? ` is-active ${tone}` : ''}`}
                      onClick={() => setExecutionScore(active ? null : score)}
                      title={`${score} — ${EXECUTION_SCORE_LABELS[score]}`}
                    >
                      {score}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="trd-field">
              <span className="trd-label">Tags &amp; Psychology</span>
              <UnifiedTagPicker
                behaviorTags={behaviorTags}
                customTagIds={customTagIds}
                onBehaviorChange={setBehaviorTags}
                onCustomChange={setCustomTagIds}
                disabled={updateM.isPending}
              />
            </div>

            <div className="trd-field">
              <label className="trd-label" htmlFor="trd-notes">Trade Notes</label>
              <textarea
                id="trd-notes"
                className="trd-textarea"
                value={notes}
                disabled={updateM.isPending}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="What happened, execution quality, key takeaway..."
              />
            </div>
          </div>

          <div className="trd-foot">
            <button
              type="button"
              className="trd-btn trd-btn-cancel"
              disabled={updateM.isPending}
              onClick={onClose}
            >
              Cancel
            </button>
            <button
              type="button"
              className="trd-btn trd-btn-save"
              disabled={updateM.isPending}
              onClick={handleSave}
            >
              <FaCheck size={11} />
              <span>{updateM.isPending ? 'Saving...' : 'Save Review'}</span>
            </button>
          </div>
        </aside>
      </div>
      {!onShare && shareOpen && (
        <ShareModal
          isOpen={shareOpen}
          onClose={() => setShareOpen(false)}
          initialMode="trade"
          singleTrade={trade}
          accounts={accounts}
          user={user}
          userTagMap={userTagMap}
        />
      )}
    </Portal>
  );
}
