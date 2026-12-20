import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FaTimes, FaCheck, FaEdit, FaShareAlt, FaChartLine, FaCamera, FaClipboardList, FaTrash, FaExpand } from 'react-icons/fa';
import { toast } from 'sonner';
import {
  ATTACHMENT_TAGS,
  EXECUTION_SCORES,
  EXECUTION_SCORE_LABELS,
  normalizeBehaviorTags,
  normalizeCustomTagIds,
  normalizeExecutionScore,
  normalizePlaybookChecks,
  computeRealizedR,
  computeTradeManagementMetrics,
} from '@mavrix/shared';
import Portal from '@/shared/components/Portal';
import { useAccounts } from '@/shared/api/accounts';
import { useStrategies } from '@/shared/api/strategies';
import { useTags } from '@/shared/api/tags';
import { useUpdateTrade } from '@/shared/api/trades';
import {
  useAddTradeAttachment,
  useDeleteTradeAttachment,
  useTradeAttachments,
  useTradeChartBars,
  useTradeAnnotations,
  useCreateTradeAnnotation,
  useDeleteTradeAnnotation,
} from '@/shared/api/proFeatures';
import CandlestickChart from '@/shared/charts/CandlestickChart';
import { CSS as CHART_CSS } from '@/shared/charts/chartStyles';
import { getTimezoneOffsetSeconds } from '@/shared/trading/tradeTime';
import { resolveTimezone } from '@/shared/format/datetime';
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
    width: 100%; max-width: 580px; height: 100vh; height: 100dvh;
    background: linear-gradient(180deg, #151820, #0B0D12);
    border-left: 1px solid var(--line);
    box-shadow: -24px 0 80px rgba(0,0,0,.75);
    display: flex; flex-direction: column;
    color: var(--ink-1);
    font-family: var(--font-sans, 'Plus Jakarta Sans', system-ui, sans-serif);
    animation: trdSlide .2s var(--ease-out, cubic-bezier(0.16, 1, 0.3, 1));
  }
  .trd-head {
    padding: 18px 20px 12px;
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
  .trd-tabs {
    display: flex; gap: 4px; padding: 8px 20px; border-bottom: 1px solid var(--line-soft);
    background: rgba(0,0,0,.18);
  }
  .trd-tab {
    display: inline-flex; align-items: center; gap: 6px; height: 30px; padding: 0 12px;
    border-radius: 8px; border: 1px solid transparent; background: transparent;
    color: var(--ink-2); font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(11px * var(--font-scale, 1)); font-weight: 700; cursor: pointer;
  }
  .trd-tab:hover { color: var(--ink-1); background: rgba(255,255,255,.04); }
  .trd-tab.is-active {
    color: var(--accent, #E4B45A);
    background: color-mix(in srgb, var(--accent, #E4B45A) 11%, transparent);
    border-color: color-mix(in srgb, var(--accent, #E4B45A) 32%, transparent);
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
  .trd-select, .trd-textarea, .trd-input {
    width: 100%; padding: 9px 12px; border-radius: 10px;
    background: rgba(6,7,9,.72); border: 1px solid rgba(255,255,255,.1);
    color: var(--ink-1); font-size: calc(13px * var(--font-scale, 1)); outline: none; box-sizing: border-box;
    transition: border-color .15s;
  }
  .trd-select, .trd-input {
    font-family: 'JetBrains Mono', ui-monospace, monospace;
  }
  .trd-textarea {
    min-height: 92px; resize: vertical;
    font-family: var(--font-sans, 'Plus Jakarta Sans', system-ui, sans-serif);
    line-height: 1.5;
  }
  .trd-select:focus, .trd-textarea:focus, .trd-input:focus { border-color: var(--accent, #E4B45A); }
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
  .trd-replay-bar {
    display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap;
  }
  .trd-tf-row {
    display: inline-flex; gap: 3px; padding: 3px; border-radius: 8px;
    background: rgba(0,0,0,.35); border: 1px solid rgba(255,255,255,.07);
  }
  .trd-tf-btn {
    padding: 4px 9px; border-radius: 5px; border: none; background: transparent;
    color: var(--ink-2); font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(11px * var(--font-scale, 1)); font-weight: 700; cursor: pointer;
  }
  .trd-tf-btn.is-active { background: var(--accent, #E4B45A); color: #060709; }
  .trd-chart-box {
    position: relative; width: 100%; height: 340px; border-radius: 12px;
    border: 1px solid var(--line); background: #090B0F; overflow: hidden;
  }
  .trd-dropzone {
    border: 1px dashed rgba(255,255,255,.18); border-radius: 12px;
    padding: 14px; background: rgba(255,255,255,.02);
    display: flex; flex-direction: column; gap: 10px;
  }
  .trd-dropzone.is-drag {
    border-color: var(--accent, #E4B45A);
    background: color-mix(in srgb, var(--accent, #E4B45A) 7%, transparent);
  }
  .trd-upload-row {
    display: grid; grid-template-columns: 120px 1fr auto; gap: 8px; align-items: center;
  }
  .trd-gallery {
    display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px;
  }
  .trd-shot {
    border-radius: 10px; border: 1px solid var(--line); background: #090B0F; overflow: hidden;
    display: flex; flex-direction: column;
  }
  .trd-shot-img-wrap { position: relative; aspect-ratio: 16 / 10; cursor: pointer; overflow: hidden; }
  .trd-shot-img-wrap img { width: 100%; height: 100%; object-fit: cover; display: block; }
  .trd-shot-meta {
    padding: 8px 10px; display: flex; align-items: center; justify-content: space-between; gap: 6px;
    font-family: 'JetBrains Mono', ui-monospace, monospace; font-size: 10.5px; color: var(--ink-2);
  }
  .trd-lightbox {
    position: fixed; inset: 0; z-index: 1200; background: rgba(4,5,8,.9);
    display: flex; align-items: center; justify-content: center; padding: 24px;
  }
  .trd-lightbox img { max-width: 94vw; max-height: 88vh; border-radius: 12px; border: 1px solid rgba(255,255,255,.16); }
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

function snapBarSec(bars, targetSec) {
  if (!bars?.length || targetSec == null) return null;
  let best = bars[0].time;
  let minD = Math.abs(best - targetSec);
  for (const b of bars) {
    if (typeof b.time !== 'number') continue;
    const d = Math.abs(b.time - targetSec);
    if (d < minD) {
      minD = d;
      best = b.time;
    }
  }
  return best;
}

async function compressImageToWebP(file, maxDim = 1600, quality = 0.84) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Unsupported image format'));
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
        const width = Math.max(1, Math.round((img.width || 800) * scale));
        const height = Math.max(1, Math.round((img.height || 600) * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL('image/webp', quality);
        resolve({ dataUrl, mimeType: 'image/webp', width, height });
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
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

  const [tab, setTab] = useState('review');
  const [replayInterval, setReplayInterval] = useState('5m');
  const [strategyId, setStrategyId] = useState('');
  const [playbookChecks, setPlaybookChecks] = useState({});
  const [executionScore, setExecutionScore] = useState(null);
  const [behaviorTags, setBehaviorTags] = useState([]);
  const [customTagIds, setCustomTagIds] = useState([]);
  const [notes, setNotes] = useState('');
  const [shareOpen, setShareOpen] = useState(false);

  // Screenshots & Mentor annotations state
  const [shotTag, setShotTag] = useState('setup');
  const [shotCaption, setShotCaption] = useState('');
  const [isDrag, setIsDrag] = useState(false);
  const [lightboxShot, setLightboxShot] = useState(null);
  const [mentorComment, setMentorComment] = useState('');
  const [mentorPinTime, setMentorPinTime] = useState('');
  const fileInputRef = useRef(null);

  const { data: attachments = [], isLoading: shotsLoading } = useTradeAttachments(trade?.id, {
    enabled: Boolean(isOpen && trade?.id),
  });
  const addShotM = useAddTradeAttachment();
  const deleteShotM = useDeleteTradeAttachment();
  const { data: annotationsData } = useTradeAnnotations(trade?.id, {
    enabled: Boolean(isOpen && trade?.id),
  });
  const createAnnM = useCreateTradeAnnotation();
  const deleteAnnM = useDeleteTradeAnnotation();
  const tradeAnnotations = annotationsData?.annotations || [];

  const { data: chartData, isLoading: chartLoading } = useTradeChartBars(trade?.id, replayInterval, {
    enabled: Boolean(isOpen && trade?.id && tab === 'replay'),
  });

  const userTagMap = useMemo(
    () => Object.fromEntries(userTags.map((t) => [t.id, t])),
    [userTags]
  );

  useEffect(() => {
    if (!isOpen || !trade) return;
    setTab('review');
    setStrategyId(trade.strategyId || '');
    setPlaybookChecks(normalizePlaybookChecks(trade.playbookChecks));
    setExecutionScore(normalizeExecutionScore(trade.executionScore));
    setBehaviorTags(normalizeBehaviorTags(trade.behaviorTags));
    setCustomTagIds(normalizeCustomTagIds(trade.customTagIds));
    setNotes(trade.notes || '');
    setShareOpen(false);
    setLightboxShot(null);
  }, [isOpen, trade]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') {
        if (lightboxShot) setLightboxShot(null);
        else if (!updateM.isPending) onClose?.();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, updateM.isPending, onClose, lightboxShot]);

  const handleUploadFile = useCallback(async (file) => {
    if (!trade?.id || !file || !file.type?.startsWith('image/')) {
      toast.error('Please select or paste an image file');
      return;
    }
    try {
      const compressed = await compressImageToWebP(file);
      await addShotM.mutateAsync({
        tradeId: trade.id,
        payload: {
          tag: shotTag,
          caption: shotCaption.trim(),
          ...compressed,
        },
      });
      setShotCaption('');
      toast.success('Screenshot attached');
    } catch (err) {
      toast.error(err?.message || 'Failed to upload screenshot');
    }
  }, [trade?.id, shotTag, shotCaption, addShotM]);

  // Clipboard paste support while drawer is open on Screenshots tab
  useEffect(() => {
    if (!isOpen || tab !== 'shots') return undefined;
    const onPaste = (e) => {
      const items = e.clipboardData?.items || [];
      for (const item of items) {
        if (item.type?.startsWith('image/')) {
          const f = item.getAsFile();
          if (f) {
            e.preventDefault();
            handleUploadFile(f);
            break;
          }
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [isOpen, tab, handleUploadFile]);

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

  // Format OHLC chart replay bars + trade entry/exit markers shifted into user's display timezone
  const replayView = useMemo(() => {
    const rawBars = chartData?.bars || [];
    if (!rawBars.length || !chartData?.entryTs) {
      return { bars: [], markers: [], boxes: [], focus: null };
    }
    const tz = resolveTimezone('auto');
    const offsetSec = getTimezoneOffsetSeconds(tz, chartData.entryTs);
    const shiftedBars = rawBars.map((b) =>
      typeof b.time === 'number' ? { ...b, time: b.time + offsetSec } : b
    );
    const entrySec = snapBarSec(shiftedBars, chartData.entryTs + offsetSec);
    const exitSec = snapBarSec(shiftedBars, (chartData.exitTs || chartData.entryTs) + offsetSec);
    const dir = String(trade?.dir || trade?.direction || '').toLowerCase();
    const isLong = dir === 'long' || dir === 'buy';
    const net = Number(trade?.pnl || 0) - Math.max(0, Number(trade?.commission || 0));
    const win = net >= 0;

    const markers = [];
    if (entrySec != null) {
      markers.push({
        time: entrySec,
        position: isLong ? 'belowBar' : 'aboveBar',
        shape: isLong ? 'arrowUp' : 'arrowDown',
        color: '#E4B45A',
        text: `ENTRY ${trade?.entryPrice ?? ''}`.trim(),
      });
    }
    if (exitSec != null) {
      markers.push({
        time: exitSec,
        position: isLong ? 'aboveBar' : 'belowBar',
        shape: isLong ? 'arrowDown' : 'arrowUp',
        color: win ? '#18D49E' : '#F45866',
        text: `EXIT ${win ? '+' : ''}${net.toFixed(0)}`,
      });
    }
    markers.sort((a, b) => a.time - b.time);

    const boxes = entrySec != null && exitSec != null ? [{
      entryTimeSec: entrySec,
      exitTimeSec: Math.max(exitSec, entrySec),
      entryPrice: Number(trade?.entryPrice) || null,
      stopLoss: Number(trade?.stopLoss) || null,
      takeProfit: Number(trade?.takeProfit) || null,
      label: `${win ? '+' : ''}${net.toFixed(0)}`,
      win,
    }] : [];

    return {
      bars: shiftedBars,
      markers,
      boxes,
      focus: entrySec != null ? { time: entrySec, nonce: `${trade?.id}-${replayInterval}` } : null,
    };
  }, [chartData, trade, replayInterval]);

  if (!isOpen || !trade) return null;

  const net =
    trade.netPnl != null
      ? Number(trade.netPnl)
      : (Number(trade.pnl) || 0) - (Number(trade.commission) > 0 ? Number(trade.commission) : 0);
  const dir = trade.dir || trade.direction || '—';
  const entryT = trade.entry || trade.entryTime || '';
  const exitT = trade.exit || trade.exitTime || '';
  const realizedR = computeRealizedR(trade);
  const mgmt = computeTradeManagementMetrics(trade);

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
      {tab === 'replay' && <style>{CHART_CSS}</style>}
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
                  if (onShare) onShare(trade);
                  else setShareOpen(true);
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

          <div className="trd-tabs" role="tablist" aria-label="Trade review sections">
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'review'}
              className={`trd-tab ${tab === 'review' ? 'is-active' : ''}`}
              onClick={() => setTab('review')}
            >
              <FaClipboardList size={11} /> Review
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'replay'}
              className={`trd-tab ${tab === 'replay' ? 'is-active' : ''}`}
              onClick={() => setTab('replay')}
            >
              <FaChartLine size={11} /> Chart Replay
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'shots'}
              className={`trd-tab ${tab === 'shots' ? 'is-active' : ''}`}
              onClick={() => setTab('shots')}
            >
              <FaCamera size={11} /> Screenshots ({attachments.length})
            </button>
          </div>

          <div className="trd-body">
            {tab === 'review' && (
              <>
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
                  <div className="trd-metric">
                    <span className="trd-metric-k">MAE / MFE</span>
                    <span className="trd-metric-v">
                      {fmtNum(trade.mae)} / {fmtNum(trade.mfe)}
                    </span>
                  </div>
                  <div className="trd-metric">
                    <span className="trd-metric-k">Profit Capture</span>
                    <span className="trd-metric-v">
                      {mgmt.captureRatioPct == null ? '—' : `${mgmt.captureRatioPct.toFixed(0)}%`}
                    </span>
                  </div>
                  <div className="trd-metric">
                    <span className="trd-metric-k">Stop Drift</span>
                    <span
                      className="trd-metric-v"
                      style={{
                        color: !mgmt.stopMoved
                          ? 'var(--ink-2)'
                          : mgmt.stopDriftPoints > 0
                            ? '#18D49E'
                            : '#FB7185',
                      }}
                    >
                      {!mgmt.stopMoved
                        ? 'None'
                        : `${mgmt.stopDriftPoints > 0 ? '+' : ''}${mgmt.stopDriftPoints} pts`}
                    </span>
                  </div>
                </div>

                {Array.isArray(trade.executionLegs) && trade.executionLegs.length > 0 && (
                  <div className="trd-field">
                    <span className="trd-label">Execution Fill Legs ({trade.executionLegs.length})</span>
                    <div className="space-y-1">
                      {trade.executionLegs.map((leg, i) => (
                        <div
                          key={leg.id || i}
                          className="flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-[#07080B] px-3 py-1.5 font-mono text-[11px]"
                        >
                          <span className="uppercase text-[#E4B45A]">{leg.legType.replace('_', ' ')}</span>
                          <span className={leg.side === 'buy' ? 'text-[#18D49E]' : 'text-[#FB7185]'}>{leg.side.toUpperCase()}</span>
                          <span>{leg.quantity} @ {leg.price}</span>
                          <span className="text-[#9098A9]">{leg.fee ? `Fee $${Number(leg.fee).toFixed(2)}` : ''}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {Array.isArray(trade.optionsDetails) && trade.optionsDetails.length > 0 && (
                  <div className="trd-field">
                    <span className="trd-label">
                      Options Structure ({trade.optionsDetails[0]?.strategyType?.replace('_', ' ') || 'single'})
                    </span>
                    <div className="space-y-1">
                      {trade.optionsDetails.map((opt, i) => (
                        <div
                          key={opt.id || i}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 bg-[#07080B] px-3 py-1.5 font-mono text-[11px]"
                        >
                          <span className={opt.side === 'long' ? 'text-[#18D49E]' : 'text-[#FB7185]'}>
                            {opt.side.toUpperCase()} {opt.contracts}x {opt.strike}{opt.optionType === 'put' ? 'P' : 'C'} ({opt.expiration})
                          </span>
                          <span className="text-[#9098A9]">
                            {opt.iv != null ? `IV ${opt.iv}% · ` : ''}
                            {opt.delta != null ? `Δ ${opt.delta} · ` : ''}
                            {opt.theta != null ? `Θ ${opt.theta} · ` : ''}
                            <b className="uppercase text-[#E4B45A]">{opt.status}</b>
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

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

                <div className="trd-field">
                  <div className="trd-label-row">
                    <span className="trd-label">Mentor &amp; Execution Annotations ({tradeAnnotations.length})</span>
                  </div>
                  {tradeAnnotations.length > 0 && (
                    <div className="space-y-1.5">
                      {tradeAnnotations.map((ann) => (
                        <div
                          key={ann.id}
                          className="flex items-start justify-between gap-2 rounded-lg border border-white/10 bg-[#07080B] px-3 py-2 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <strong className="text-[#E4B45A]">{ann.authorName}</strong>
                              {ann.pinTimestamp && (
                                <span className="rounded bg-white/[0.06] px-1.5 py-0.5 font-mono text-[10px] text-[#9098A9]">
                                  @{ann.pinTimestamp}
                                </span>
                              )}
                            </div>
                            <p className="mt-0.5 text-[#C7CEDB]">{ann.comment}</p>
                          </div>
                          <button
                            type="button"
                            onClick={() => deleteAnnM.mutate({ id: ann.id })}
                            disabled={deleteAnnM.isPending}
                            className="shrink-0 text-[#9098A9] hover:text-[#F45866]"
                            aria-label="Delete annotation"
                          >
                            <FaTrash size={10} />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                  <div className="flex gap-2">
                    <input
                      type="text"
                      className="trd-input"
                      style={{ width: 92, flexShrink: 0 }}
                      value={mentorPinTime}
                      onChange={(e) => setMentorPinTime(e.target.value)}
                      placeholder="09:42"
                      maxLength={32}
                      aria-label="Timestamp pin"
                    />
                    <input
                      type="text"
                      className="trd-input"
                      value={mentorComment}
                      onChange={(e) => setMentorComment(e.target.value)}
                      placeholder="Add timestamped mentor feedback or coach note..."
                      maxLength={1000}
                    />
                    <button
                      type="button"
                      className="trd-icon-btn"
                      disabled={createAnnM.isPending || !mentorComment.trim()}
                      onClick={async () => {
                        try {
                          await createAnnM.mutateAsync({
                            tradeId: trade.id,
                            payload: {
                              tradeId: trade.id,
                              authorName: user?.displayName || user?.username || 'Trader',
                              comment: mentorComment.trim(),
                              pinTimestamp: mentorPinTime.trim() || null,
                            },
                          });
                          setMentorComment('');
                          setMentorPinTime('');
                          toast.success('Annotation added');
                        } catch (err) {
                          toast.error(err?.message || 'Failed to add annotation');
                        }
                      }}
                    >
                      Add
                    </button>
                  </div>
                </div>
              </>
            )}

            {tab === 'replay' && (
              <>
                <div className="trd-replay-bar">
                  <div className="trd-tf-row" role="group" aria-label="Chart replay timeframe">
                    {['1m', '5m', '15m', '1h'].map((tf) => (
                      <button
                        key={tf}
                        type="button"
                        className={`trd-tf-btn ${replayInterval === tf ? 'is-active' : ''}`}
                        onClick={() => setReplayInterval(tf)}
                      >
                        {tf}
                      </button>
                    ))}
                  </div>
                  <span className="trd-sub" style={{ margin: 0 }}>
                    {chartData?.usedSymbol ? `Feed: ${chartData.usedSymbol}` : trade.symbol}
                  </span>
                </div>

                <div className="trd-chart-box">
                  <CandlestickChart
                    bars={replayView.bars}
                    interval={chartData?.interval || replayInterval}
                    symbol={chartData?.usedSymbol || trade.symbol}
                    markers={replayView.markers}
                    trades={replayView.boxes}
                    showTrades
                    showTradeLabels
                    showVolume
                    focus={replayView.focus}
                    fitMode="all"
                    loading={chartLoading}
                  />
                </div>

                {!chartLoading && chartData && !chartData.hasData && (
                  <p className="trd-sub" style={{ textAlign: 'center' }}>
                    No OHLC market data imported for {trade.symbol} around {trade.date}. Ask an admin to import {trade.symbol} candles.
                  </p>
                )}
              </>
            )}

            {tab === 'shots' && (
              <>
                <div
                  className={`trd-dropzone${isDrag ? ' is-drag' : ''}`}
                  onDragOver={(e) => { e.preventDefault(); setIsDrag(true); }}
                  onDragLeave={() => setIsDrag(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setIsDrag(false);
                    const file = e.dataTransfer?.files?.[0];
                    if (file) handleUploadFile(file);
                  }}
                >
                  <div className="trd-sub" style={{ margin: 0 }}>
                    Drop image here, paste from clipboard (<b>Ctrl/Cmd+V</b>), or select a screenshot (max 6 per trade).
                  </div>
                  <div className="trd-upload-row">
                    <select
                      className="trd-select"
                      value={shotTag}
                      onChange={(e) => setShotTag(e.target.value)}
                      disabled={addShotM.isPending}
                      aria-label="Screenshot tag"
                    >
                      {ATTACHMENT_TAGS.map((tg) => (
                        <option key={tg} value={tg}>{tg}</option>
                      ))}
                    </select>
                    <input
                      type="text"
                      className="trd-input"
                      placeholder="Caption (optional)..."
                      value={shotCaption}
                      onChange={(e) => setShotCaption(e.target.value)}
                      disabled={addShotM.isPending}
                    />
                    <button
                      type="button"
                      className="trd-icon-btn"
                      disabled={addShotM.isPending || attachments.length >= 6}
                      onClick={() => fileInputRef.current?.click()}
                    >
                      <FaCamera size={11} /> {addShotM.isPending ? 'Saving...' : 'Upload'}
                    </button>
                  </div>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    style={{ display: 'none' }}
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handleUploadFile(f);
                      e.target.value = '';
                    }}
                  />
                </div>

                {shotsLoading ? (
                  <div className="trd-sub">Loading screenshots...</div>
                ) : attachments.length === 0 ? (
                  <div className="trd-sub" style={{ textAlign: 'center', padding: '20px 0' }}>
                    No screenshots attached yet.
                  </div>
                ) : (
                  <div className="trd-gallery">
                    {attachments.map((shot) => (
                      <div key={shot.id} className="trd-shot">
                        <div className="trd-shot-img-wrap" onClick={() => setLightboxShot(shot)}>
                          <img src={shot.dataUrl} alt={shot.caption || shot.tag} />
                        </div>
                        <div className="trd-shot-meta">
                          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            <b>[{shot.tag}]</b> {shot.caption || 'Chart capture'}
                          </span>
                          <span style={{ display: 'inline-flex', gap: 6 }}>
                            <button
                              type="button"
                              className="trd-icon-btn"
                              style={{ height: 24, padding: '0 6px' }}
                              onClick={() => setLightboxShot(shot)}
                              title="Expand image"
                            >
                              <FaExpand size={10} />
                            </button>
                            <button
                              type="button"
                              className="trd-icon-btn"
                              style={{ height: 24, padding: '0 6px', color: '#FB7185' }}
                              disabled={deleteShotM.isPending}
                              onClick={() =>
                                deleteShotM.mutate({ tradeId: trade.id, attachmentId: shot.id })
                              }
                              title="Remove screenshot"
                            >
                              <FaTrash size={10} />
                            </button>
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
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
      {lightboxShot && (
        <div
          className="trd-lightbox"
          onClick={() => setLightboxShot(null)}
          role="dialog"
          aria-modal="true"
          aria-label="Screenshot preview"
        >
          <img src={lightboxShot.dataUrl} alt={lightboxShot.caption || lightboxShot.tag} />
        </div>
      )}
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
