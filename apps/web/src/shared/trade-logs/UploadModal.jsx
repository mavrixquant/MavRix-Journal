import { useState, useRef, useEffect, useCallback } from 'react';
import * as XLSX from 'xlsx';
import {
  FaFileUpload,
  FaTimes,
  FaCheckCircle,
  FaExclamationTriangle,
  FaEdit,
  FaTrash,
  FaPlus,
  FaCheck,
} from 'react-icons/fa';
import Portal from '@/shared/components/Portal';
import { createTrades, generateTradeId } from '@/shared/api/trades';
import { updateAccountColumnConfigs } from '@/shared/api/accounts';
import { queryClient } from '@/shared/api/queryClient';
import {
  normalizeBehaviorTags,
  normalizeColumnConfigs,
  normalizeExecutionScore,
} from '@mavrix/shared';

const MAX_DROPDOWN_UNIQUES = 10;

const RESERVED_NAMES = new Set([
  'date', 'entryTime', 'exitTime', 'direction', 'symbol',
  'strategyId', 'strategy',
  'mae', 'mfe', 'slPoints',
  'entryPrice', 'exitPrice', 'takeProfit', 'stopLoss',
  'pnl', 'quantity', 'commission', 'notes',
  'behaviorTags', 'executionScore',
]);

const RESERVED_MAP_BACKTEST = {
  'Date': 'date',
  'Entry Time': 'entryTime',
  'Exit Time': 'exitTime',
  'Direction': 'direction',
  'Symbol': 'symbol',
  'Strategy': 'strategyName',
  'MAE': 'mae',
  'MFE': 'mfe',
  'SL': 'sl',
  'SL (points)': 'sl',
  'Stop Loss': 'sl',
  'P&L': 'pnl',
  'P&L (optional)': 'pnl',
  'Quantity': 'quantity',
  'Commission': 'commission',
  'Commission (optional)': 'commission',
  'Execution Score': 'executionScore',
  'Execution Score (1-5)': 'executionScore',
  'Discipline Score': 'executionScore',
  'Behavior Tags': 'behaviorTags',
  'Behavior Tags (optional)': 'behaviorTags',
  'Psychology Tags': 'behaviorTags',
  'Mistakes': 'behaviorTags',
  'Notes': 'notes',
};

const RESERVED_MAP_JOURNAL = {
  'Date': 'date',
  'Entry Time': 'entryTime',
  'Exit Time': 'exitTime',
  'Direction': 'direction',
  'Symbol': 'symbol',
  'Strategy': 'strategyName',
  'Entry Price': 'entryPrice',
  'Take Profit': 'takeProfit',
  'Stop Loss': 'stopLoss',
  'Exit Price': 'exitPrice',
  'P&L': 'pnl',
  'Quantity': 'quantity',
  'Commission': 'commission',
  'Commission (optional)': 'commission',
  'Execution Score': 'executionScore',
  'Execution Score (1-5)': 'executionScore',
  'Discipline Score': 'executionScore',
  'Behavior Tags': 'behaviorTags',
  'Behavior Tags (optional)': 'behaviorTags',
  'Psychology Tags': 'behaviorTags',
  'Mistakes': 'behaviorTags',
  'Notes': 'notes',
};

function getReservedMap(account) {
  return account?.type === 'Backtest' ? RESERVED_MAP_BACKTEST : RESERVED_MAP_JOURNAL;
}

function resolveSLPoints(rawSl) {
  const raw = (rawSl === '' || rawSl == null) ? null : Number(rawSl);
  if (raw == null || Number.isNaN(raw) || raw <= 0) return null;
  return +raw.toFixed(4);
}

function formatExcelDate(value) {
  if (!value) return '';
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}/.test(value)) return value.slice(0, 10);
  if (typeof value === 'number') {
    const date = XLSX.SSF.parse_date_code(value);
    if (date) return `${date.y}-${String(date.m).padStart(2, '0')}-${String(date.d).padStart(2, '0')}`;
  }
  const parsed = new Date(value);
  if (!isNaN(parsed)) return parsed.toISOString().slice(0, 10);
  return String(value);
}

function formatExcelTime(value) {
  if (!value) return '';
  if (typeof value === 'string' && /^\d{2}:\d{2}/.test(value)) return value.slice(0, 5);
  if (typeof value === 'number') {
    const totalMinutes = Math.round(value * 24 * 60);
    const hours = Math.floor(totalMinutes / 60);
    const minutes = totalMinutes % 60;
    return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
  }
  if (value instanceof Date) return value.toTimeString().slice(0, 5);
  const parsed = new Date(`2000-01-01T${value}`);
  if (!isNaN(parsed)) return parsed.toTimeString().slice(0, 5);
  return String(value);
}

function isNumericValue(v) {
  if (v === '' || v === null || v === undefined) return true;
  if (typeof v === 'number') return Number.isFinite(v);
  if (typeof v === 'string') {
    const t = v.trim();
    if (t === '') return true;
    return /^-?\d+(\.\d+)?$/.test(t);
  }
  return false;
}

function hasAnyValue(v) {
  return v !== '' && v !== null && v !== undefined;
}

function parseFile(workbook, account, existingTrades, strategies) {
  const isBacktest = account.type === 'Backtest';
  const RESERVED_MAP = getReservedMap(account);

  const ws = workbook.Sheets[workbook.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json(ws, { defval: '' });

  if (rows.length === 0) return { errors: ['The file is empty.'] };

  const originalHeaders = Object.keys(rows[0]);
  const headerMap = {};
  const customHeaderNames = [];

  originalHeaders.forEach((h) => {
    const trimmed = h.trim();

    if (trimmed === 'Custom Columns') {
      const hasAnyValueInFile = rows.some((r) => {
        const v = r[h];
        return v !== '' && v !== null && v !== undefined;
      });
      if (!hasAnyValueInFile) return;
    }

    const mapped = RESERVED_MAP[trimmed];

    if (mapped) {
      headerMap[trimmed] = mapped;
    } else {
      headerMap[trimmed] = trimmed;
      customHeaderNames.push(trimmed);
    }
  });

  const strategyByName = new Map();
  for (const s of strategies || []) {
    strategyByName.set(String(s.name).trim().toLowerCase(), s.id);
  }

  const missingSlRows = [];
  const invalidQuantityRows = [];
  const invalidMaeMfeRows = [];
  const invalidPnlRows = [];
  const tradesData = [];

  // NEW: Track missing mandatory fields
  const missingFields = {
    date: [],
    entryTime: [],
    exitTime: [],
    direction: [],
    symbol: [],
    entryPrice: [],
    exitPrice: [],
  };

  rows.forEach((row, idx) => {
    const excelRowNum = idx + 2;
    const trade = {};
    const rawCustomValues = {};

    Object.keys(row).forEach((origKey) => {
      const trimmed = origKey.trim();
      const mappedKey = headerMap[trimmed] || trimmed;
      let value = row[origKey];

      if (mappedKey === 'date') value = formatExcelDate(value);
      else if (mappedKey === 'entryTime' || mappedKey === 'exitTime') value = formatExcelTime(value);

      const mapped = RESERVED_MAP[trimmed];
      if (!mapped) rawCustomValues[mappedKey] = value;
      trade[mappedKey] = value;
    });

    // Skip completely empty rows
    if (!trade.date && !trade.entryTime && !trade.exitTime && !trade.direction) return;

    // Capture missing core fields before skipping
    if (!trade.date) missingFields.date.push(excelRowNum);
    if (!trade.entryTime) missingFields.entryTime.push(excelRowNum);
    if (!trade.exitTime) missingFields.exitTime.push(excelRowNum);

    // Skip further processing if the row is missing core time/date fields
    if (!trade.date || !trade.entryTime || !trade.exitTime) return;

    if (!trade.direction) missingFields.direction.push(excelRowNum);
    if (!trade.symbol) missingFields.symbol.push(excelRowNum);

    let quantityNum = null;
    if (trade.quantity !== undefined && trade.quantity !== '' && trade.quantity !== null) {
      const q = parseFloat(trade.quantity);
      if (!isNaN(q) && q > 0) quantityNum = q;
    }
    if (quantityNum === null) {
      invalidQuantityRows.push(excelRowNum);
    }
    trade.quantity = quantityNum;

    if (trade.strategyName !== undefined && trade.strategyName !== null && trade.strategyName !== '') {
      const key = String(trade.strategyName).trim().toLowerCase();
      trade.strategyId = strategyByName.get(key) || null;
    } else {
      trade.strategyId = null;
    }
    delete trade.strategyName;

    if (isBacktest) {
      const maeNum = parseFloat(trade.mae);
      const mfeNum = parseFloat(trade.mfe);
      const maeOk = !isNaN(maeNum) && maeNum >= 0;
      const mfeOk = !isNaN(mfeNum) && mfeNum >= 0;
      if (!maeOk || !mfeOk) invalidMaeMfeRows.push(excelRowNum);

      trade.mae = maeOk ? maeNum : null;
      trade.mfe = mfeOk ? mfeNum : null;
      trade.pnl = (trade.pnl !== undefined && trade.pnl !== '') ? (parseFloat(trade.pnl) || 0) : 0;

      const backtestComm = trade.commission === '' || trade.commission == null ? null : Number(trade.commission);
      trade.commission = Number.isFinite(backtestComm) && backtestComm >= 0 ? backtestComm : null;

      const slPoints = resolveSLPoints(trade.sl);
      if (slPoints === null) missingSlRows.push(excelRowNum);
      trade.slPoints = slPoints;
      delete trade.sl;

      delete trade.entryPrice;
      delete trade.exitPrice;
      delete trade.takeProfit;
      delete trade.stopLoss;
    } else {
      if (trade.pnl === undefined || trade.pnl === '' || isNaN(parseFloat(trade.pnl))) {
        invalidPnlRows.push(excelRowNum);
      }
      trade.pnl = (trade.pnl !== undefined && trade.pnl !== '') ? (parseFloat(trade.pnl) || 0) : 0;

      const journalComm = trade.commission === '' || trade.commission == null ? null : Number(trade.commission);
      trade.commission = Number.isFinite(journalComm) && journalComm >= 0 ? journalComm : null;

      const ep = trade.entryPrice === '' || trade.entryPrice == null ? null : Number(trade.entryPrice);
      const xp = trade.exitPrice === '' || trade.exitPrice == null ? null : Number(trade.exitPrice);
      const tp = trade.takeProfit === '' || trade.takeProfit == null ? null : Number(trade.takeProfit);
      const sl = trade.stopLoss === '' || trade.stopLoss == null ? null : Number(trade.stopLoss);
      
      trade.entryPrice = Number.isFinite(ep) ? ep : null;
      trade.exitPrice = Number.isFinite(xp) ? xp : null;
      trade.takeProfit = Number.isFinite(tp) ? tp : null;
      trade.stopLoss = Number.isFinite(sl) ? sl : null;

      // Capture missing Journal prices
      if (trade.entryPrice === null) missingFields.entryPrice.push(excelRowNum);
      if (trade.exitPrice === null) missingFields.exitPrice.push(excelRowNum);

      delete trade.mae;
      delete trade.mfe;
      delete trade.slPoints;
    }

    trade.notes = trade.notes ? String(trade.notes).trim() : '';
    trade.behaviorTags = normalizeBehaviorTags(trade.behaviorTags);
    trade.executionScore = normalizeExecutionScore(trade.executionScore);

    customHeaderNames.forEach((col) => {
      const raw = rawCustomValues[col];
      trade[col] = raw !== undefined && raw !== null ? String(raw) : '';
    });

    Object.keys(trade).forEach((k) => {
      if (trade[k] === undefined || trade[k] === null) {
        if (k === 'strategyId') return;
        delete trade[k];
      }
    });

    tradesData.push(trade);
  });

  if (tradesData.length === 0) {
    const requiredCommon = 'Date, Entry Time, Exit Time, Direction, Symbol, Quantity';
    const requiredMode = isBacktest ? ', MAE, MFE, SL (points)' : ', Entry Price, Exit Price, P&L';
    return { errors: [`No valid trades found. Ensure columns: ${requiredCommon}${requiredMode}`] };
  }

  const errors = [];

  // NEW: Extended mandatory-field checks
  const fieldLabels = {
    date: 'Date', entryTime: 'Entry Time', exitTime: 'Exit Time',
    direction: 'Direction', symbol: 'Symbol',
    entryPrice: 'Entry Price', exitPrice: 'Exit Price'
  };

  Object.keys(missingFields).forEach((field) => {
    const rows = missingFields[field];
    if (rows.length > 0) {
      const list = rows.slice(0, 10).join(', ');
      const extra = rows.length > 10 ? ` and ${rows.length - 10} more` : '';
      errors.push(`Rows ${list}${extra} are missing ${fieldLabels[field]}. ${fieldLabels[field]} is required for every ${isBacktest ? 'Backtest' : 'Live/Demo'} trade.`);
    }
  });

  if (isBacktest && missingSlRows.length > 0) {
    const list = missingSlRows.slice(0, 10).join(', ');
    const extra = missingSlRows.length > 10 ? ` and ${missingSlRows.length - 10} more` : '';
    errors.push(`Rows ${list}${extra} are missing SL (points). SL is required for every Backtest row.`);
  }
  if (invalidQuantityRows.length > 0) {
    const list = invalidQuantityRows.slice(0, 10).join(', ');
    const extra = invalidQuantityRows.length > 10 ? ` and ${invalidQuantityRows.length - 10} more` : '';
    errors.push(`Rows ${list}${extra} have a missing or non-positive Quantity.`);
  }
  if (isBacktest && invalidMaeMfeRows.length > 0) {
    const list = invalidMaeMfeRows.slice(0, 10).join(', ');
    const extra = invalidMaeMfeRows.length > 10 ? ` and ${invalidMaeMfeRows.length - 10} more` : '';
    errors.push(`Rows ${list}${extra} have an invalid MAE or MFE value.`);
  }
  if (!isBacktest && invalidPnlRows.length > 0) {
    const list = invalidPnlRows.slice(0, 10).join(', ');
    const extra = invalidPnlRows.length > 10 ? ` and ${invalidPnlRows.length - 10} more` : '';
    errors.push(`Rows ${list}${extra} have a missing or invalid P&L value.`);
  }

  const existingIds = new Set(existingTrades.map((t) => t.tradeId));
  const dupes = [];
  tradesData.forEach((t) => {
    const tid = generateTradeId(t);
    if (existingIds.has(tid)) dupes.push(tid);
  });
  if (dupes.length > 0) {
    errors.push(`${dupes.length} trade(s) already exist. First duplicate ID: ${dupes[0]}.`);
  }

  const storedConfigs = account.columnConfigs || {};
  const existingValuesByCol = {};
  customHeaderNames.forEach((col) => {
    existingValuesByCol[col] = existingTrades.map((t) => t[col]).filter(hasAnyValue).map(String);
  });

  const customColumns = customHeaderNames.map((col) => {
    const fileVals = tradesData.map((t) => t[col]).filter(hasAnyValue).map(String);
    const existingVals = existingValuesByCol[col] || [];
    const unionVals = [...fileVals, ...existingVals].filter(hasAnyValue);

    if (unionVals.length === 0) {
      return { name: col, type: 'text', locked: true, reason: 'No data — defaults to Text', uniqueCount: 0, sampleValues: [], options: [] };
    }

    const allNumeric = unionVals.every(isNumericValue);
    if (allNumeric) {
      return { name: col, type: 'number', locked: true, reason: 'All values numeric', uniqueCount: new Set(unionVals.map((v) => String(v).trim())).size, sampleValues: [], options: [] };
    }

    const uniqueSet = new Set(unionVals.map((v) => String(v).trim()));
    const uniqueCount = uniqueSet.size;

    if (uniqueCount > MAX_DROPDOWN_UNIQUES) {
      return { name: col, type: 'text', locked: true, reason: `${uniqueCount} unique values (over ${MAX_DROPDOWN_UNIQUES}) — Text required`, uniqueCount, sampleValues: [...uniqueSet].slice(0, 5), options: [] };
    }

    const stored = storedConfigs[col];
    const storedType =
      typeof stored === 'string' ? stored :
      stored && typeof stored === 'object' ? stored.type :
      null;

    const initial = (storedType === 'text' || storedType === 'dropdown') ? storedType : 'dropdown';
    const sortedValues = [...uniqueSet].sort();

    return {
      name: col,
      type: initial,
      locked: false,
      reason: `${uniqueCount} unique value${uniqueCount === 1 ? '' : 's'}`,
      uniqueCount,
      sampleValues: sortedValues.slice(0, 5),
      options: sortedValues,
    };
  });

  // Silently drop any '__legacy_skip' markers left by old Excel columns
  tradesData.forEach((t) => { delete t.__legacy_skip; });

  // NEW: Calculate found required columns for the UI badges
  const requiredLabels = isBacktest
    ? [['date', 'Date'], ['entryTime', 'Entry Time'], ['exitTime', 'Exit Time'], ['direction', 'Direction'], ['symbol', 'Symbol'], ['mae', 'MAE'], ['mfe', 'MFE'], ['slPoints', 'SL']]
    : [['date', 'Date'], ['entryTime', 'Entry Time'], ['exitTime', 'Exit Time'], ['direction', 'Direction'], ['symbol', 'Symbol'], ['entryPrice', 'Entry Price'], ['exitPrice', 'Exit Price'], ['pnl', 'P&L']];
    
  const sampleRow = tradesData[0] || {};
  const foundColumns = requiredLabels
    .filter(([key]) => sampleRow[key] !== undefined && sampleRow[key] !== null && sampleRow[key] !== '')
    .map(([, label]) => label);

  return { trades: tradesData, customColumns, errors, foundColumns, tradesCount: tradesData.length };
}

function buildDrafts(customColumns) {
  return customColumns.map((col) => ({
    originalName: col.name,
    name: col.name,
    type: col.type,
    locked: col.locked,
    reason: col.reason,
    uniqueCount: col.uniqueCount,
    sampleValues: col.sampleValues || [],
    options: col.options || [],
  }));
}

function applyDraftsToTrades(trades, drafts, deletedOriginalNames) {
  const deletedSet = new Set(deletedOriginalNames);

  return trades.map((trade) => {
    const next = { ...trade };

    for (const d of drafts) {
      if (d.originalName !== d.name) {
        if (d.originalName in next) {
          next[d.name] = next[d.originalName];
          delete next[d.originalName];
        }
      }
    }

    for (const d of drafts) {
      if (d.type === 'dropdown') {
        const v = next[d.name];
        if (hasAnyValue(v) && !d.options.includes(String(v).trim())) {
          next[d.name] = '';
        }
      }
    }

    for (const origName of deletedSet) {
      delete next[origName];
    }

    return next;
  });
}

const UPL_CSS = `
  .upl-overlay {
    position: fixed;
    inset: 0;
    background: rgba(6,7,9,.78);
    backdrop-filter: blur(10px);
    display: flex;
    align-items: center;
    justify-content: center;
    z-index: 1000;
    padding: 16px;
    animation: uplFade .18s ease;
  }

  .upl-modal {
    --line: rgba(255,255,255,.085);
    --line-soft: rgba(255,255,255,.05);
    --ink-1: #EEF0F5;
    --ink-2: #949CAB;
    --ink-3: #5B6474;
    --win: #18D49E;
    --loss: #F45866;

    width: 100%;
    max-width: 720px;
    max-height: 90vh; max-height: 90dvh;
    display: flex;
    flex-direction: column;
    background: linear-gradient(180deg, #151820, #0B0D12);
    border: 1px solid var(--line);
    border-radius: 18px;
    box-shadow: 0 40px 100px -30px rgba(0,0,0,.95), 0 0 0 1px var(--accent-soft), inset 0 1px 0 rgba(255,255,255,.06);
    color: var(--ink-1);
    font-family: var(--font-sans, 'Plus Jakarta Sans', ui-sans-serif, system-ui, -apple-system, sans-serif);
    overflow: hidden;
    animation: uplModalIn .28s var(--ease-out, cubic-bezier(0.16, 1, 0.3, 1));
  }

  .upl-head {
    padding: 18px 22px 14px;
    border-bottom: 1px solid var(--line-soft);
    display: flex;
    justify-content: space-between;
    align-items: center;
    position: relative;
  }
  .upl-head::before {
    content: '';
    position: absolute;
    left: 0; right: 0; top: 0; height: 2px;
    background: linear-gradient(90deg, transparent, var(--accent), var(--accent-2), var(--accent), transparent);
    background-size: 200% 100%;
    animation: uplGrad 4s linear infinite;
  }
  .upl-title {
    font-family: var(--font-display, 'Outfit', system-ui, sans-serif);
    font-size: calc(16px * var(--font-scale, 1));
    font-weight: 700;
    margin: 0;
    letter-spacing: -.015em;
  }
  .upl-sub {
    margin: 4px 0 0;
    font-size: calc(11.5px * var(--font-scale, 1));
    color: var(--ink-2);
    font-family: 'JetBrains Mono', ui-monospace, monospace;
  }
  .upl-close {
    background: none;
    border: none;
    color: var(--ink-2);
    font-size: calc(15px * var(--font-scale, 1));
    cursor: pointer;
    padding: 6px;
    border-radius: 8px;
    transition: all .2s;
  }
  .upl-close:hover { color: var(--accent); background: color-mix(in srgb, var(--accent) 8%, transparent); }
  .upl-close:disabled { opacity: .4; cursor: not-allowed; }

  .upl-body {
    padding: 20px 22px;
    overflow-y: auto;
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: 16px;
  }
  .upl-body::-webkit-scrollbar { width: 8px; }
  .upl-body::-webkit-scrollbar-thumb {
    background: rgba(255,255,255,.08);
    border-radius: 4px;
  }

  .upl-drop {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 12px;
    padding: 44px 20px;
    border: 1.5px dashed rgba(255,255,255,.14);
    border-radius: 14px;
    background: rgba(255,255,255,.018);
    cursor: pointer;
    transition: all .25s var(--ease-out, cubic-bezier(0.16, 1, 0.3, 1));
    position: relative;
    overflow: hidden;
  }
  .upl-drop:hover {
    border-color: var(--accent-soft2);
    background: color-mix(in srgb, var(--accent) 4%, transparent);
    box-shadow: 0 0 30px -12px color-mix(in srgb, var(--accent) 50%, transparent);
  }
  .upl-drop-icon {
    width: 56px;
    height: 56px;
    border-radius: 14px;
    display: flex;
    align-items: center;
    justify-content: center;
    background: linear-gradient(135deg, color-mix(in srgb, var(--accent) 18%, transparent), color-mix(in srgb, var(--accent) 5%, transparent));
    border: 1px solid var(--accent-soft2);
    color: var(--accent);
    box-shadow: 0 0 30px -10px color-mix(in srgb, var(--accent) 60%, transparent);
    font-size: calc(22px * var(--font-scale, 1));
    transition: transform .3s var(--ease-out, cubic-bezier(0.16, 1, 0.3, 1));
  }
  .upl-drop:hover .upl-drop-icon { transform: translateY(-2px) scale(1.05); }
  .upl-drop-title {
    font-size: calc(13.5px * var(--font-scale, 1));
    font-weight: 700;
    color: var(--ink-1);
    letter-spacing: -.01em;
    text-align: center;
  }
  .upl-drop-hint {
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(11px * var(--font-scale, 1));
    color: var(--ink-2);
    text-align: center;
    line-height: 1.7;
    letter-spacing: .01em;
  }
  .upl-drop-hint b { color: var(--accent); font-weight: 700; }
  .upl-drop-hint .req-list {
    display: inline-block;
    padding: 2px 8px;
    border-radius: 6px;
    background: rgba(255,255,255,.04);
    border: 1px solid var(--line-soft);
    color: var(--ink-1);
    margin: 1px 2px;
  }

  .upl-parsing {
    padding: 48px 20px;
    text-align: center;
    color: var(--ink-2);
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(12.5px * var(--font-scale, 1));
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 14px;
  }
  .upl-spinner {
    width: 28px;
    height: 28px;
    border: 2.5px solid var(--line);
    border-top-color: var(--accent);
    border-radius: 50%;
    animation: uplSpin .8s linear infinite;
  }

  .upl-summary {
    padding: 12px 14px;
    border-radius: 12px;
    background: rgba(255,255,255,.025);
    border: 1px solid var(--line-soft);
  }
  .upl-filename {
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(11px * var(--font-scale, 1));
    color: var(--ink-3);
    margin-bottom: 8px;
    word-break: break-all;
    letter-spacing: .02em;
  }
  .upl-chips {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .upl-chip {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 4px 10px;
    border-radius: 5px;
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(11px * var(--font-scale, 1));
    font-weight: 600;
    letter-spacing: .02em;
    border: 1px solid;
  }
  .upl-chip.ok {
    color: #18D49E;
    background: rgba(24,212,158,.08);
    border-color: rgba(24,212,158,.28);
  }
  .upl-chip.warn {
    color: #F45866;
    background: rgba(244,88,102,.08);
    border-color: rgba(244,88,102,.28);
  }
  .upl-chip svg { font-size: calc(10px * var(--font-scale, 1)); }

  .upl-error {
    padding: 12px 14px;
    border-radius: 12px;
    background: rgba(244,88,102,.06);
    border: 1px solid rgba(244,88,102,.25);
  }
  .upl-error-title {
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(10px * var(--font-scale, 1));
    font-weight: 700;
    color: #F45866;
    letter-spacing: .14em;
    text-transform: uppercase;
    margin-bottom: 8px;
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .upl-error ul {
    margin: 0;
    padding-left: 18px;
    color: #FF8A95;
    font-size: calc(12px * var(--font-scale, 1));
    line-height: 1.65;
    font-family: 'JetBrains Mono', ui-monospace, monospace;
  }

  .upl-section-title {
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(10px * var(--font-scale, 1));
    font-weight: 700;
    letter-spacing: .14em;
    text-transform: uppercase;
    color: var(--accent);
    margin-bottom: 10px;
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .upl-section-count {
    color: var(--ink-3);
    font-weight: 600;
  }

  .upl-col-list {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }
  .upl-col-row {
    padding: 12px 14px;
    border: 1px solid var(--line-soft);
    border-radius: 12px;
    background: rgba(255,255,255,.02);
    transition: border-color .2s;
  }
  .upl-col-row:hover { border-color: rgba(255,255,255,.12); }
  .upl-col-row.is-renaming {
    border-color: var(--accent-soft2);
    background: color-mix(in srgb, var(--accent) 4%, transparent);
  }

  .upl-col-head {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
  }
  .upl-col-name-wrap {
    display: flex;
    align-items: baseline;
    gap: 8px;
    min-width: 0;
    flex: 1;
    flex-wrap: wrap;
  }
  .upl-col-name {
    font-size: calc(13px * var(--font-scale, 1));
    font-weight: 600;
    color: var(--ink-1);
    word-break: break-word;
  }
  .upl-col-reason {
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(10.5px * var(--font-scale, 1));
    color: var(--ink-2);
  }
  .upl-col-actions {
    display: flex;
    gap: 6px;
    flex-shrink: 0;
  }
  .upl-col-action {
    width: 26px;
    height: 26px;
    padding: 0;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border-radius: 7px;
    border: 1px solid rgba(255,255,255,.09);
    background: rgba(255,255,255,.025);
    color: var(--ink-2);
    cursor: pointer;
    transition: all .18s var(--ease-out, cubic-bezier(0.16, 1, 0.3, 1));
  }
  .upl-col-action:hover {
    color: var(--accent);
    background: color-mix(in srgb, var(--accent) 10%, transparent);
    border-color: var(--accent-soft2);
  }
  .upl-col-action.is-danger:hover {
    color: #F45866;
    background: rgba(244,88,102,.10);
    border-color: rgba(244,88,102,.42);
  }
  .upl-col-action.is-ok {
    color: #18D49E;
    background: rgba(24,212,158,.08);
    border-color: rgba(24,212,158,.35);
  }
  .upl-col-action.is-ok:hover {
    color: #6EE7B7;
    background: rgba(24,212,158,.14);
    border-color: rgba(24,212,158,.55);
  }

  .upl-rename-input {
    flex: 1;
    min-width: 120px;
    padding: 6px 10px;
    background: rgba(6,7,9,.7);
    border: 1px solid rgba(255,255,255,.14);
    border-radius: 8px;
    color: var(--ink-1);
    font-size: calc(13px * var(--font-scale, 1));
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    outline: none;
  }
  .upl-rename-input:focus {
    border-color: var(--accent);
    box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 15%, transparent);
  }
  .upl-rename-error {
    margin-top: 6px;
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(10.5px * var(--font-scale, 1));
    color: #F45866;
    letter-spacing: .01em;
  }

  .upl-col-sample {
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(10.5px * var(--font-scale, 1));
    color: var(--ink-3);
    margin-top: 5px;
    line-height: 1.5;
    word-break: break-word;
  }
  .upl-col-types {
    display: flex;
    gap: 16px;
    margin-top: 10px;
    align-items: center;
    font-size: calc(12px * var(--font-scale, 1));
    color: #cbd5e1;
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    flex-wrap: wrap;
  }
  .upl-col-types label {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    cursor: pointer;
    transition: color .15s;
  }
  .upl-col-types label:hover { color: var(--accent); }
  .upl-col-types input[type="radio"] { accent-color: var(--accent); }
  .upl-locked-pill {
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(11px * var(--font-scale, 1));
    padding: 4px 10px;
    border-radius: 6px;
    background: rgba(255,255,255,.05);
    border: 1px solid var(--line);
    color: var(--ink-2);
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }

  .upl-options {
    margin-top: 12px;
    padding-top: 12px;
    border-top: 1px dashed var(--line-soft);
  }
  .upl-options-label {
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(9.5px * var(--font-scale, 1));
    font-weight: 700;
    letter-spacing: .14em;
    text-transform: uppercase;
    color: var(--ink-3);
    margin-bottom: 8px;
    display: block;
  }
  .upl-options-chips {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-bottom: 10px;
  }
  .upl-opt-chip {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 4px 5px 4px 10px;
    border-radius: 5px;
    background: var(--accent-soft);
    border: 1px solid var(--accent-soft2);
    color: var(--accent);
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(11px * var(--font-scale, 1));
    font-weight: 600;
    letter-spacing: .01em;
    max-width: 240px;
  }
  .upl-opt-chip-text {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .upl-opt-chip-remove {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 16px;
    height: 16px;
    border-radius: 50%;
    border: none;
    background: color-mix(in srgb, var(--accent) 18%, transparent);
    color: inherit;
    cursor: pointer;
    padding: 0;
    flex-shrink: 0;
    transition: all .15s;
  }
  .upl-opt-chip-remove:hover {
    background: color-mix(in srgb, var(--accent) 38%, transparent);
    color: #fff;
  }
  .upl-options-empty {
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(10.5px * var(--font-scale, 1));
    color: var(--ink-3);
    padding: 6px 0 10px;
    font-style: italic;
  }
  .upl-options-add {
    display: flex;
    gap: 6px;
    align-items: stretch;
  }
  .upl-options-add input {
    flex: 1;
    padding: 7px 10px;
    background: rgba(6,7,9,.7);
    border: 1px solid rgba(255,255,255,.1);
    border-radius: 8px;
    color: var(--ink-1);
    font-size: calc(12px * var(--font-scale, 1));
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    outline: none;
    transition: border-color .15s;
  }
  .upl-options-add input:focus {
    border-color: var(--accent);
    box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 15%, transparent);
  }
  .upl-options-add button {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 7px 12px;
    border-radius: 8px;
    border: 1px solid rgba(255,255,255,.1);
    background: rgba(255,255,255,.03);
    color: var(--ink-2);
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(11px * var(--font-scale, 1));
    font-weight: 600;
    letter-spacing: .02em;
    cursor: pointer;
    transition: all .15s;
    white-space: nowrap;
  }
  .upl-options-add button:hover:not(:disabled) {
    color: var(--accent);
    background: color-mix(in srgb, var(--accent) 8%, transparent);
    border-color: var(--accent-soft2);
  }
  .upl-options-add button:disabled {
    opacity: .35;
    cursor: not-allowed;
  }

  .upl-ready {
    padding: 14px;
    border-radius: 12px;
    background: rgba(24,212,158,.06);
    border: 1px solid rgba(24,212,158,.24);
    color: #18D49E;
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(12px * var(--font-scale, 1));
    text-align: center;
    letter-spacing: .02em;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
  }

  .upl-foot {
    padding: 14px 22px;
    border-top: 1px solid var(--line-soft);
    display: flex;
    gap: 10px;
    align-items: center;
    background: rgba(0,0,0,.15);
  }

  .upl-btn {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    padding: 9px 16px;
    border-radius: 10px;
    border: 1px solid rgba(255,255,255,.1);
    background: rgba(255,255,255,.03);
    color: var(--ink-2);
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(11.5px * var(--font-scale, 1));
    font-weight: 600;
    letter-spacing: .02em;
    cursor: pointer;
    transition: all .22s var(--ease-out, cubic-bezier(0.16, 1, 0.3, 1));
    white-space: nowrap;
  }
  .upl-btn:hover {
    color: var(--ink-1);
    background: rgba(255,255,255,.06);
    border-color: rgba(255,255,255,.2);
    transform: translateY(-1px);
  }
  .upl-btn:disabled { opacity: .4; cursor: not-allowed; transform: none; }

  .upl-btn-cancel {
    border-color: rgba(244,88,102,.28);
    background: rgba(244,88,102,.05);
    color: #F45866;
  }
  .upl-btn-cancel:hover {
    background: rgba(244,88,102,.12);
    border-color: rgba(244,88,102,.55);
    color: #FF8A95;
  }

  .upl-btn-primary {
    position: relative;
    display: inline-flex;
    align-items: center;
    gap: 7px;
    padding: 9px 18px;
    border-radius: 10px;
    border: none;
    overflow: hidden;
    background: linear-gradient(135deg, var(--accent), var(--accent-2));
    color: #060709;
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(11.5px * var(--font-scale, 1));
    font-weight: 700;
    letter-spacing: .02em;
    cursor: pointer;
    box-shadow:
      0 10px 30px -8px color-mix(in srgb, var(--accent) 55%, transparent),
      inset 0 1px 0 rgba(255,255,255,.4);
    transition: transform .25s var(--ease-out, cubic-bezier(0.16, 1, 0.3, 1)), box-shadow .3s;
  }
  .upl-btn-primary::after {
    content: '';
    position: absolute;
    inset: 0;
    pointer-events: none;
    background: linear-gradient(105deg, transparent 32%, rgba(255,255,255,.3) 50%, transparent 68%);
    animation: uplShine 4.2s ease-in-out infinite;
  }
  .upl-btn-primary:hover:not(:disabled) {
    transform: translateY(-2px);
    box-shadow: 0 16px 42px -10px color-mix(in srgb, var(--accent) 70%, transparent), inset 0 1px 0 rgba(255,255,255,.5);
  }
  .upl-btn-primary:active:not(:disabled) { transform: translateY(0) scale(.98); }
  .upl-btn-primary:disabled {
    background: linear-gradient(135deg, color-mix(in srgb, var(--accent) 32%, transparent), color-mix(in srgb, var(--accent-2) 28%, transparent));
    color: rgba(10,13,19,.55);
    box-shadow: none;
    cursor: not-allowed;
  }
  .upl-btn-primary:disabled::after { display: none; }

  @keyframes uplGrad {
    0%   { background-position: 0% 50%; }
    100% { background-position: 200% 50%; }
  }
  @keyframes uplShine {
    0%,100% { transform: translateX(-130%) skewX(-18deg); }
    55%     { transform: translateX(230%) skewX(-18deg); }
  }
  @keyframes uplSpin {
    to { transform: rotate(360deg); }
  }
  @keyframes uplFade {
    from { opacity: 0; }
    to   { opacity: 1; }
  }
  @keyframes uplModalIn {
    from { opacity: 0; transform: translateY(-12px) scale(.97); }
    to   { opacity: 1; transform: none; }
  }

  :root[data-density="compact"] .upl-head { padding: 13px 16px 10px; }
  :root[data-density="compact"] .upl-body { padding: 14px 16px; gap: 12px; }
  :root[data-density="compact"] .upl-drop { padding: 30px 16px; gap: 8px; }
  :root[data-density="compact"] .upl-col-row { padding: 9px 11px; }
  :root[data-density="compact"] .upl-foot { padding: 10px 16px; gap: 8px; }
  :root[data-density="compact"] .upl-btn,
  :root[data-density="compact"] .upl-btn-primary { padding: 7px 14px; border-radius: 8px; }

  :root[data-motion="reduced"] .upl-overlay,
  :root[data-motion="reduced"] .upl-modal,
  :root[data-motion="reduced"] .upl-head::before,
  :root[data-motion="reduced"] .upl-btn-primary::after,
  :root[data-motion="reduced"] .upl-spinner { animation: none !important; }
  :root[data-motion="reduced"] .upl-btn,
  :root[data-motion="reduced"] .upl-btn-primary,
  :root[data-motion="reduced"] .upl-close,
  :root[data-motion="reduced"] .upl-drop,
  :root[data-motion="reduced"] .upl-drop-icon,
  :root[data-motion="reduced"] .upl-col-action,
  :root[data-motion="reduced"] .upl-opt-chip-remove,
  :root[data-motion="reduced"] .upl-options-add button {
    transition: none !important;
  }

  @media (prefers-reduced-motion: reduce) {
    :root:not([data-reduce-motion="off"]) .upl-overlay,
    :root:not([data-reduce-motion="off"]) .upl-modal,
    :root:not([data-reduce-motion="off"]) .upl-head::before,
    :root:not([data-reduce-motion="off"]) .upl-btn-primary::after,
    :root:not([data-reduce-motion="off"]) .upl-spinner { animation: none !important; }
    :root:not([data-reduce-motion="off"]) .upl-btn,
    :root:not([data-reduce-motion="off"]) .upl-btn-primary,
    :root:not([data-reduce-motion="off"]) .upl-close,
    :root:not([data-reduce-motion="off"]) .upl-drop,
    :root:not([data-reduce-motion="off"]) .upl-drop-icon,
    :root:not([data-reduce-motion="off"]) .upl-col-action,
    :root:not([data-reduce-motion="off"]) .upl-opt-chip-remove,
    :root:not([data-reduce-motion="off"]) .upl-options-add button {
      transition: none !important;
    }
  }
`;

function ColumnCard({
  draft,
  index,
  allDrafts,
  disabled,
  onRename,
  onDelete,
  onTypeChange,
  onOptionRemove,
  onOptionAdd,
}) {
  const [renaming, setRenaming] = useState(false);
  const [renameDraft, setRenameDraft] = useState(draft.name);
  const [renameError, setRenameError] = useState('');
  const [newOption, setNewOption] = useState('');

  useEffect(() => {
    if (!renaming) setRenameDraft(draft.name);
  }, [draft.name, renaming]);

  const startRename = () => {
    setRenameDraft(draft.name);
    setRenameError('');
    setRenaming(true);
  };

  const cancelRename = () => {
    setRenameDraft(draft.name);
    setRenameError('');
    setRenaming(false);
  };

  const commitRename = () => {
    const next = renameDraft.trim();
    if (!next) {
      setRenameError('Name cannot be empty.');
      return;
    }
    if (next.length > 40) {
      setRenameError('Name must be 40 chars or fewer.');
      return;
    }
    if (RESERVED_NAMES.has(next)) {
      setRenameError(`"${next}" is a reserved column name.`);
      return;
    }
    const collision = allDrafts.some(
      (d, i) => i !== index && d.name === next
    );
    if (collision) {
      setRenameError(`"${next}" is already used by another column.`);
      return;
    }
    onRename(next);
    setRenameError('');
    setRenaming(false);
  };

  const handleAddOption = () => {
    const val = newOption.trim();
    if (!val) return;
    if (draft.options.includes(val)) {
      setNewOption('');
      return;
    }
    onOptionAdd(val);
    setNewOption('');
  };

  const isDropdown = draft.type === 'dropdown';
  const canEdit = !disabled;

  return (
    <div className={`upl-col-row ${renaming ? 'is-renaming' : ''}`}>
      <div className="upl-col-head">
        {renaming ? (
          <>
            <input
              type="text"
              className="upl-rename-input"
              value={renameDraft}
              maxLength={40}
              autoFocus
              disabled={disabled}
              onChange={(e) => { setRenameDraft(e.target.value); setRenameError(''); }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') { e.preventDefault(); commitRename(); }
                else if (e.key === 'Escape') { e.preventDefault(); cancelRename(); }
              }}
            />
            <div className="upl-col-actions">
              <button
                type="button"
                className="upl-col-action is-ok"
                onClick={commitRename}
                disabled={disabled}
                title="Save name"
                aria-label="Save name"
              >
                <FaCheck size={11} />
              </button>
              <button
                type="button"
                className="upl-col-action"
                onClick={cancelRename}
                disabled={disabled}
                title="Cancel"
                aria-label="Cancel rename"
              >
                <FaTimes size={11} />
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="upl-col-name-wrap">
              <span className="upl-col-name">{draft.name}</span>
              <span className="upl-col-reason">{draft.reason}</span>
            </div>
            <div className="upl-col-actions">
              <button
                type="button"
                className="upl-col-action"
                onClick={startRename}
                disabled={!canEdit}
                title="Rename column"
                aria-label="Rename column"
              >
                <FaEdit size={11} />
              </button>
              <button
                type="button"
                className="upl-col-action is-danger"
                onClick={onDelete}
                disabled={!canEdit}
                title="Remove this column from the import"
                aria-label="Delete column"
              >
                <FaTrash size={11} />
              </button>
            </div>
          </>
        )}
      </div>

      {renameError && <div className="upl-rename-error">{renameError}</div>}

      {!renaming && draft.sampleValues?.length > 0 && (
        <div className="upl-col-sample">
          Sample: {draft.sampleValues.join(', ')}
        </div>
      )}

      <div className="upl-col-types">
        {draft.locked ? (
          <span className="upl-locked-pill">
             {draft.type === 'number' ? 'Number' : draft.type === 'dropdown' ? 'Dropdown' : 'Text'} (locked)
          </span>
        ) : (
          <>
            <label>
              <input
                type="radio"
                name={`col-type-${index}`}
                checked={draft.type === 'text'}
                disabled={disabled}
                onChange={() => onTypeChange('text')}
              />
              Text
            </label>
            <label>
              <input
                type="radio"
                name={`col-type-${index}`}
                checked={draft.type === 'dropdown'}
                disabled={disabled}
                onChange={() => onTypeChange('dropdown')}
              />
              Dropdown
            </label>
          </>
        )}
      </div>

      {isDropdown && (
        <div className="upl-options">
          <span className="upl-options-label">
            Dropdown options ({draft.options.length})
          </span>

          {draft.options.length > 0 ? (
            <div className="upl-options-chips">
              {draft.options.map((opt) => (
                <span key={opt} className="upl-opt-chip">
                  <span className="upl-opt-chip-text" title={opt}>{opt}</span>
                  <button
                    type="button"
                    className="upl-opt-chip-remove"
                    onClick={() => onOptionRemove(opt)}
                    disabled={disabled}
                    aria-label={`Remove option ${opt}`}
                    title={`Remove "${opt}"`}
                  >
                    <FaTimes size={8} />
                  </button>
                </span>
              ))}
            </div>
          ) : (
            <div className="upl-options-empty">
              No options yet. Add at least one, or switch to Text.
            </div>
          )}

          <div className="upl-options-add">
            <input
              type="text"
              placeholder="Add new option…"
              value={newOption}
              maxLength={60}
              disabled={disabled}
              onChange={(e) => setNewOption(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') { e.preventDefault(); handleAddOption(); }
              }}
            />
            <button
              type="button"
              onClick={handleAddOption}
              disabled={disabled || !newOption.trim() || draft.options.includes(newOption.trim())}
            >
              <FaPlus size={9} /> Add
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default function UploadModal({
  isOpen,
  onClose,
  account,
  existingTrades,
  strategies = [],
  onSuccess,
}) {
  const [parseResult, setParseResult] = useState(null);
  const [drafts, setDrafts] = useState([]);
  const [deletedOriginalNames, setDeletedOriginalNames] = useState([]);
  const [fileName, setFileName] = useState('');
  const [isParsing, setIsParsing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const fileInputRef = useRef(null);

  const isBacktest = account?.type === 'Backtest';

  const reset = useCallback(() => {
    setParseResult(null);
    setDrafts([]);
    setDeletedOriginalNames([]);
    setFileName('');
    setIsParsing(false);
    setIsSaving(false);
    if (fileInputRef.current) fileInputRef.current.value = '';
  }, []);

  useEffect(() => { if (!isOpen) reset(); }, [isOpen, reset]);
  if (!isOpen) return null;

  const handleClose = () => { if (isSaving) return; reset(); onClose(); };

  const handleFile = (file) => {
    if (!file) return;
    const isXlsx = /\.(xlsx|xls)$/i.test(file.name);
    if (!isXlsx) { setParseResult({ errors: ['Please select an .xlsx or .xls file.'] }); return; }
    setFileName(file.name);
    setIsParsing(true);
    setParseResult(null);
    setDrafts([]);
    setDeletedOriginalNames([]);

    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const wb = XLSX.read(evt.target.result, { type: 'array' });
        const result = parseFile(wb, account, existingTrades, strategies);
        setParseResult(result);
        setDrafts(buildDrafts(result.customColumns || []));
      } catch (err) {
        setParseResult({ errors: ['Error parsing file: ' + err.message] });
      } finally { setIsParsing(false); }
    };
    reader.onerror = () => { setParseResult({ errors: ['Failed to read file.'] }); setIsParsing(false); };
    reader.readAsArrayBuffer(file);
  };

  const handleRename = (index, newName) => {
    setDrafts((prev) =>
      prev.map((d, i) => (i === index ? { ...d, name: newName } : d))
    );
  };

  const handleDelete = (index) => {
    setDrafts((prev) => {
      const target = prev[index];
      if (target) {
        setDeletedOriginalNames((names) =>
          names.includes(target.originalName) ? names : [...names, target.originalName]
        );
      }
      return prev.filter((_, i) => i !== index);
    });
  };

  const handleTypeChange = (index, type) => {
    setDrafts((prev) =>
      prev.map((d, i) => (i === index ? { ...d, type } : d))
    );
  };

  const handleOptionRemove = (index, option) => {
    setDrafts((prev) =>
      prev.map((d, i) =>
        i === index
          ? { ...d, options: d.options.filter((o) => o !== option) }
          : d
      )
    );
  };

  const handleOptionAdd = (index, option) => {
    setDrafts((prev) =>
      prev.map((d, i) =>
        i === index
          ? { ...d, options: [...d.options, option] }
          : d
      )
    );
  };

  const handleUpload = async () => {
    if (!parseResult || (parseResult.errors && parseResult.errors.length > 0)) return;

    const emptyDropdowns = drafts.filter(
      (d) => d.type === 'dropdown' && d.options.length === 0 && !d.locked
    );
    if (emptyDropdowns.length > 0) {
      setParseResult((prev) => ({
        ...prev,
        errors: [
          ...(prev?.errors || []),
          `Dropdown column${emptyDropdowns.length > 1 ? 's' : ''} ` +
          emptyDropdowns.map((d) => `"${d.name}"`).join(', ') +
          ' need at least one option (or switch to Text).',
        ],
      }));
      return;
    }

    setIsSaving(true);
    try {
      const finalTrades = applyDraftsToTrades(
        parseResult.trades,
        drafts,
        deletedOriginalNames
      );

      const baseConfigs = normalizeColumnConfigs(account.columnConfigs || {});
      for (const origName of deletedOriginalNames) {
        delete baseConfigs[origName];
      }
      for (const d of drafts) {
        baseConfigs[d.name] =
          d.type === 'dropdown'
            ? { type: 'dropdown', options: [...d.options] }
            : { type: d.type };
      }

      await createTrades(account.id, finalTrades);
      queryClient.invalidateQueries({ queryKey: ['trades', account.id] });
      queryClient.invalidateQueries({ queryKey: ['strategies'] });
      await updateAccountColumnConfigs(account.id, baseConfigs);

      if (onSuccess) onSuccess(finalTrades.length);
      reset();
      onClose();
    } catch (err) {
      console.error(err);
      setParseResult((prev) => ({ ...prev, errors: [...(prev?.errors || []), 'Save failed: ' + err.message] }));
    } finally { setIsSaving(false); }
  };

  const errors = parseResult?.errors || [];
  const hasErrors = errors.length > 0;
  const canUpload = !!parseResult && !hasErrors && !isParsing && !isSaving;

  return (
    <Portal>
      <style>{UPL_CSS}</style>
      <div className="upl-overlay" onClick={(e) => { if (e.target === e.currentTarget) handleClose(); }}>
        <div className="upl-modal">

          <div className="upl-head">
            <div>
              <h2 className="upl-title">
                {isBacktest ? 'Upload Backtest Log' : 'Upload Journal Trades'}
              </h2>
              <p className="upl-sub">
                Import records from your Excel file, then adjust the custom columns below
              </p>
            </div>
            <button className="upl-close" onClick={handleClose} disabled={isSaving} aria-label="Close">
              <FaTimes />
            </button>
          </div>

          <div className="upl-body">

            {!parseResult && !isParsing && (
              <label htmlFor="upload-modal-file" className="upl-drop">
                <div className="upl-drop-icon">
                  <FaFileUpload />
                </div>
                <div className="upl-drop-title">
                  Drop an <b style={{ color: 'var(--accent)' }}>.xlsx</b> file here, or click to browse
                </div>
                <div className="upl-drop-hint">
                  Required:
                  <span className="req-list">Date</span>
                  <span className="req-list">Entry Time</span>
                  <span className="req-list">Exit Time</span>
                  <span className="req-list">Direction</span>
                  <span className="req-list">Symbol</span>
                  <span className="req-list">Quantity</span>
                  {isBacktest && (
                    <>
                      <span className="req-list">MAE</span>
                      <span className="req-list">MFE</span>
                      <span className="req-list">SL (points)</span>
                    </>
                  )}
                  {!isBacktest && (
                    <>
                      <span className="req-list">Entry Price</span>
                      <span className="req-list">Exit Price</span>
                      <span className="req-list">P&L</span>
                    </>
                  )}
                  <br />
                  Optional:
                  <span className="req-list">Strategy</span>
                  <span className="req-list">Commission</span>
                  {!isBacktest && (
                    <>
                      <span className="req-list">Take Profit</span>
                      <span className="req-list">Stop Loss</span>
                    </>
                  )}
                  {isBacktest && (
                    <span className="req-list">P&L</span>
                  )}
                  <span className="req-list">Notes</span>
                </div>
                <input
                  id="upload-modal-file"
                  type="file"
                  ref={fileInputRef}
                  accept=".xlsx,.xls"
                  onChange={(e) => { const f = e.target.files?.[0]; if (f) handleFile(f); }}
                  style={{ display: 'none' }}
                />
              </label>
            )}

            {isParsing && (
              <div className="upl-parsing">
                <div className="upl-spinner" />
                <div>Parsing file…</div>
              </div>
            )}

            {parseResult && !isParsing && (
              <>
                <div className="upl-summary">
                  <div className="upl-filename">{fileName}</div>
                  <div className="upl-chips">
                    <span className={`upl-chip ${hasErrors ? 'warn' : 'ok'}`}>
                      {hasErrors ? <FaExclamationTriangle /> : <FaCheckCircle />}
                      {parseResult.tradesCount ?? 0} {isBacktest ? 'tests' : 'trades'} detected
                    </span>
                    
                    {/* Dynamically show all found required columns */}
                    {parseResult.foundColumns?.map((col) => (
                      <span key={col} className="upl-chip ok">
                        <FaCheckCircle /> {col} column found
                      </span>
                    ))}
                  </div>
                </div>

                {hasErrors && (
                  <div className="upl-error">
                    <div className="upl-error-title">
                      <FaExclamationTriangle /> Upload Blocked
                    </div>
                    <ul>
                      {errors.map((e, i) => <li key={i}>{e}</li>)}
                    </ul>
                  </div>
                )}

                {!hasErrors && drafts.length > 0 && (
                  <div>
                    <div className="upl-section-title">
                      Custom Columns
                      <span className="upl-section-count">({drafts.length})</span>
                    </div>
                    <div className="upl-col-list">
                      {drafts.map((draft, i) => (
                        <ColumnCard
                          key={draft.originalName}
                          draft={draft}
                          index={i}
                          allDrafts={drafts}
                          disabled={isSaving}
                          onRename={(name) => handleRename(i, name)}
                          onDelete={() => handleDelete(i)}
                          onTypeChange={(type) => handleTypeChange(i, type)}
                          onOptionRemove={(opt) => handleOptionRemove(i, opt)}
                          onOptionAdd={(opt) => handleOptionAdd(i, opt)}
                        />
                      ))}
                    </div>
                  </div>
                )}

                {!hasErrors && drafts.length === 0 && (
                  <div className="upl-ready">
                    <FaCheckCircle />
                    No custom columns to configure — ready to upload.
                  </div>
                )}
              </>
            )}
          </div>

          <div className="upl-foot">
            {!parseResult && (
              <>
                <div style={{ flex: 1 }} />
                <button className="upl-btn upl-btn-cancel" onClick={handleClose}>
                  Cancel
                </button>
              </>
            )}
            {parseResult && (
              <>
                <button className="upl-btn" onClick={reset} disabled={isSaving}>
                  Choose different file
                </button>
                <div style={{ flex: 1 }} />
                <button className="upl-btn upl-btn-cancel" onClick={handleClose} disabled={isSaving}>
                  Cancel
                </button>
                <button
                  className="upl-btn-primary"
                  onClick={handleUpload}
                  disabled={!canUpload}
                >
                  {isSaving ? 'Uploading…' : `Upload ${parseResult.tradesCount || 0} ${isBacktest ? 'Tests' : 'Trades'}`}
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </Portal>
  );
}