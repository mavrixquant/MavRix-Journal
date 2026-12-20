import { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import {
  FaFileUpload,
  FaFileCsv,
  FaFileExcel,
  FaTimes,
  FaCheckCircle,
  FaExclamationTriangle,
  FaEdit,
  FaTrash,
  FaPlus,
  FaCheck,
  FaArrowRight,
  FaArrowLeft,
  FaMagic,
  FaBookmark,
  FaBan,
  FaUndo,
} from 'react-icons/fa';
import { toast } from 'sonner';
import Portal from '@/shared/components/Portal';
import { createTrades, parsePdfStatement } from '@/shared/api/trades';
import { updateAccountColumnConfigs } from '@/shared/api/accounts';
import { queryClient } from '@/shared/api/queryClient';
import { normalizeColumnConfigs } from '@mavrix/shared';
import { showUndoToast } from '@/shared/lib/undo';
import {
  BROKER_PRESETS,
  DATE_FORMAT_OPTIONS,
  DELIMITER_OPTIONS,
  RESERVED_TRADE_NAMES,
  deleteMappingPreset,
  detectBestPreset,
  getTargetFields,
  loadSavedPresets,
  normalizeAndValidateRows,
  parseSourceFile,
  restoreMappingPreset,
  saveMappingPreset,
  suggestColumnMapping,
} from './csvEngine';
import { downloadTradeTemplate } from './downloadTemplate';

const IMPORT_CHUNK_SIZE = 2000;
const PREVIEW_PAGE_SIZE = 100;

const STEPS = [
  { id: 'upload', num: '01', label: 'Source File' },
  { id: 'map', num: '02', label: 'Map Columns' },
  { id: 'preview', num: '03', label: 'Review & Fix' },
  { id: 'finalize', num: '04', label: 'Import' },
];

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
    overflow-y: auto;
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
    max-width: 960px;
    max-height: 90vh; max-height: 90dvh;
    min-height: 0;
    display: flex;
    flex-direction: column;
    background: linear-gradient(180deg, #151820, #0B0D12);
    border: 1px solid var(--line);
    border-radius: 16px;
    box-shadow: 0 40px 100px -30px rgba(0,0,0,.95), 0 0 0 1px var(--accent-soft), inset 0 1px 0 rgba(255,255,255,.06);
    color: var(--ink-1);
    font-family: var(--font-sans, 'Plus Jakarta Sans', ui-sans-serif, system-ui, -apple-system, sans-serif);
    font-variant-numeric: tabular-nums;
    overflow: hidden;
    animation: uplModalIn .24s var(--ease-out, cubic-bezier(0.16, 1, 0.3, 1));
  }

  .upl-head {
    padding: 18px 24px 14px;
    border-bottom: 1px solid var(--line-soft);
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 16px;
    position: relative;
    flex-shrink: 0;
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
    font-size: calc(17px * var(--font-scale, 1));
    font-weight: 700;
    margin: 0;
    letter-spacing: -.015em;
  }
  .upl-sub {
    margin: 4px 0 0;
    font-size: calc(12px * var(--font-scale, 1));
    color: var(--ink-2);
  }
  .upl-close {
    background: none;
    border: none;
    color: var(--ink-2);
    font-size: calc(15px * var(--font-scale, 1));
    cursor: pointer;
    padding: 6px;
    border-radius: 8px;
    transition: all .18s;
    flex-shrink: 0;
  }
  .upl-close:hover { color: var(--accent); background: color-mix(in srgb, var(--accent) 8%, transparent); }
  .upl-close:disabled { opacity: .4; cursor: not-allowed; }

  /* Stepper */
  .upl-stepper {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 10px 24px;
    border-bottom: 1px solid var(--line-soft);
    background: rgba(0,0,0,.18);
    overflow-x: auto;
    flex-shrink: 0;
  }
  .upl-step {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    padding: 6px 12px;
    border-radius: 8px;
    border: 1px solid transparent;
    background: transparent;
    color: var(--ink-3);
    font-size: calc(12px * var(--font-scale, 1));
    font-weight: 600;
    white-space: nowrap;
    flex-shrink: 0;
    cursor: default;
    transition: all .15s;
  }
  .upl-step.is-clickable { cursor: pointer; color: var(--ink-2); }
  .upl-step.is-clickable:hover { color: var(--ink-1); background: rgba(255,255,255,.03); }
  .upl-step.is-active {
    color: var(--accent);
    background: color-mix(in srgb, var(--accent) 10%, transparent);
    border-color: var(--accent-soft2);
  }
  .upl-step.is-done { color: var(--win); }
  .upl-step-num {
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(11px * var(--font-scale, 1));
    opacity: .85;
  }
  .upl-step-sep {
    color: rgba(255,255,255,.14);
    font-size: 11px;
    flex-shrink: 0;
  }

  .upl-body {
    padding: 20px 24px;
    overflow-y: auto;
    overscroll-behavior: contain;
    flex: 1 1 auto;
    min-height: 0;
    display: flex;
    flex-direction: column;
    gap: 16px;
  }
  .upl-body > * {
    flex-shrink: 0;
  }
  .upl-body::-webkit-scrollbar,
  .upl-table-wrap::-webkit-scrollbar { width: 8px; height: 8px; }
  .upl-body::-webkit-scrollbar-thumb,
  .upl-table-wrap::-webkit-scrollbar-thumb {
    background: rgba(255,255,255,.14);
    border-radius: 4px;
  }
  .upl-body::-webkit-scrollbar-track,
  .upl-table-wrap::-webkit-scrollbar-track {
    background: rgba(255,255,255,.02);
  }

  /* Dropzone */
  .upl-drop {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 12px;
    padding: 44px 24px;
    border: 1.5px dashed rgba(255,255,255,.14);
    border-radius: 14px;
    background: rgba(255,255,255,.018);
    cursor: pointer;
    transition: all .2s var(--ease-out, cubic-bezier(0.16, 1, 0.3, 1));
    text-align: center;
  }
  .upl-drop:hover,
  .upl-drop.is-dragover {
    border-color: var(--accent);
    background: color-mix(in srgb, var(--accent) 6%, transparent);
    box-shadow: 0 0 30px -12px color-mix(in srgb, var(--accent) 45%, transparent);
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
    font-size: 22px;
  }
  .upl-drop-title {
    font-size: calc(14px * var(--font-scale, 1));
    font-weight: 700;
    color: var(--ink-1);
  }
  .upl-drop-sub {
    font-size: calc(12px * var(--font-scale, 1));
    color: var(--ink-2);
    max-width: 560px;
    line-height: 1.6;
  }
  .upl-template-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    flex-wrap: wrap;
    padding: 12px 16px;
    border-radius: 12px;
    background: rgba(255,255,255,.02);
    border: 1px solid var(--line-soft);
  }
  .upl-template-meta {
    font-size: calc(12px * var(--font-scale, 1));
    color: var(--ink-2);
  }
  .upl-template-actions {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
  }

  /* Controls & Inputs */
  .upl-grid-2 {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 12px;
  }
  .upl-grid-3 {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 12px;
  }
  .upl-field {
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-width: 0;
  }
  .upl-label {
    font-size: calc(11px * var(--font-scale, 1));
    font-weight: 600;
    color: var(--ink-2);
  }
  .upl-select,
  .upl-input {
    height: 38px;
    padding: 0 11px;
    border-radius: 9px;
    border: 1px solid rgba(255,255,255,.11);
    background: #0A0B0E;
    color: var(--ink-1);
    font-family: var(--font-sans, sans-serif);
    font-size: calc(12.5px * var(--font-scale, 1));
    outline: none;
    width: 100%;
    transition: border-color .15s;
  }
  .upl-select:focus,
  .upl-input:focus {
    border-color: var(--accent);
    box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 16%, transparent);
  }
  .upl-mono {
    font-family: 'JetBrains Mono', ui-monospace, monospace;
  }

  /* Metadata strip */
  .upl-meta-strip {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    flex-wrap: wrap;
    padding: 12px 16px;
    border-radius: 12px;
    background: rgba(255,255,255,.022);
    border: 1px solid var(--line-soft);
  }
  .upl-meta-items {
    display: flex;
    align-items: center;
    gap: 10px;
    flex-wrap: wrap;
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(11.5px * var(--font-scale, 1));
    color: var(--ink-2);
  }
  .upl-meta-sep { color: rgba(255,255,255,.18); }
  .upl-ok { color: var(--win); font-weight: 600; display: inline-flex; align-items: center; gap: 5px; }
  .upl-warn { color: var(--accent); font-weight: 600; display: inline-flex; align-items: center; gap: 5px; }
  .upl-err { color: var(--loss); font-weight: 600; display: inline-flex; align-items: center; gap: 5px; }

  /* Mapping table */
  .upl-map-bar {
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    gap: 12px;
    flex-wrap: wrap;
  }
  .upl-map-table {
    border: 1px solid var(--line);
    border-radius: 12px;
    background: rgba(0,0,0,.16);
  }
  .upl-map-head {
    display: grid;
    grid-template-columns: minmax(220px, 1.15fr) minmax(240px, 1fr);
    gap: 12px;
    padding: 10px 16px;
    border-bottom: 1px solid var(--line-soft);
    background: rgba(255,255,255,.025);
    font-size: calc(11px * var(--font-scale, 1));
    font-weight: 700;
    color: var(--ink-2);
  }
  .upl-map-row {
    display: grid;
    grid-template-columns: minmax(220px, 1.15fr) minmax(240px, 1fr);
    gap: 12px;
    align-items: center;
    padding: 10px 16px;
    border-bottom: 1px solid var(--line-soft);
    transition: background-color .15s;
  }
  .upl-map-row:last-child { border-bottom: none; }
  .upl-map-row:hover { background: rgba(255,255,255,.02); }
  .upl-src-name {
    font-size: calc(13px * var(--font-scale, 1));
    font-weight: 600;
    color: var(--ink-1);
    word-break: break-word;
  }
  .upl-src-samples {
    margin-top: 3px;
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(11px * var(--font-scale, 1));
    color: var(--ink-3);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .upl-map-controls {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .upl-custom-rename {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  /* Preview & Fix table */
  .upl-seg {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    padding: 3px;
    border-radius: 9px;
    background: rgba(255,255,255,.03);
    border: 1px solid var(--line-soft);
    max-width: 100%;
    overflow-x: auto;
  }
  .upl-seg button {
    height: 30px;
    padding: 0 11px;
    border-radius: 7px;
    border: none;
    background: transparent;
    color: var(--ink-2);
    font-size: calc(11.5px * var(--font-scale, 1));
    font-weight: 600;
    cursor: pointer;
    white-space: nowrap;
    flex-shrink: 0;
    transition: all .15s;
  }
  .upl-seg button:hover { color: var(--ink-1); }
  .upl-seg button.on {
    background: color-mix(in srgb, var(--accent) 16%, transparent);
    color: var(--accent);
  }

  .upl-defaults-bar {
    display: flex;
    align-items: flex-end;
    gap: 10px;
    flex-wrap: wrap;
    padding: 12px 14px;
    border-radius: 12px;
    background: rgba(255,255,255,.02);
    border: 1px solid var(--line-soft);
  }
  .upl-defaults-bar .upl-field { flex: 1; min-width: 130px; }

  .upl-table-wrap {
    border: 1px solid var(--line);
    border-radius: 12px;
    overflow: auto;
    max-height: 360px;
    min-height: 160px;
    background: rgba(0,0,0,.22);
  }
  .upl-table {
    width: 100%;
    border-collapse: collapse;
    font-size: calc(11.5px * var(--font-scale, 1));
    font-family: 'JetBrains Mono', ui-monospace, monospace;
  }
  .upl-table th {
    position: sticky;
    top: 0;
    z-index: 2;
    background: #12151D;
    color: var(--ink-2);
    font-weight: 700;
    text-align: left;
    padding: 9px 10px;
    border-bottom: 1px solid var(--line);
    white-space: nowrap;
  }
  .upl-table td {
    padding: 6px 8px;
    border-bottom: 1px solid var(--line-soft);
    vertical-align: middle;
    white-space: nowrap;
  }
  .upl-table tr:hover td { background: rgba(255,255,255,.02); }
  .upl-table tr.is-skipped td { opacity: .48; }
  .upl-cell-input {
    width: 100%;
    min-width: 68px;
    height: 28px;
    padding: 0 7px;
    border-radius: 6px;
    border: 1px solid rgba(255,255,255,.08);
    background: rgba(6,7,9,.7);
    color: var(--ink-1);
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(11.5px * var(--font-scale, 1));
    outline: none;
  }
  .upl-cell-input:focus { border-color: var(--accent); }
  .upl-cell-input.is-bad {
    border-color: rgba(244,88,102,.65);
    background: rgba(244,88,102,.08);
  }

  .upl-check-row {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    font-size: calc(12px * var(--font-scale, 1));
    color: var(--ink-2);
    cursor: pointer;
    user-select: none;
  }
  .upl-check-row input { accent-color: var(--accent); width: 15px; height: 15px; cursor: pointer; }

  .upl-error-box {
    padding: 12px 14px;
    border-radius: 12px;
    background: rgba(244,88,102,.06);
    border: 1px solid rgba(244,88,102,.25);
    color: #FF8A95;
    font-size: calc(12px * var(--font-scale, 1));
    display: flex;
    align-items: flex-start;
    gap: 10px;
    line-height: 1.5;
  }

  /* Custom Columns (Step 4) */
  .upl-col-list { display: flex; flex-direction: column; gap: 12px; }
  .upl-col-row {
    padding: 14px 16px;
    border: 1px solid var(--line-soft);
    border-radius: 11px;
    background: rgba(255,255,255,.02);
  }
  .upl-col-row.is-renaming {
    border-color: var(--accent-soft2);
    background: color-mix(in srgb, var(--accent) 4%, transparent);
  }
  .upl-col-head { display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap; }
  .upl-col-name-wrap { display: flex; align-items: baseline; gap: 8px; min-width: 0; flex: 1; flex-wrap: wrap; }
  .upl-col-name { font-size: calc(13px * var(--font-scale, 1)); font-weight: 600; color: var(--ink-1); }
  .upl-col-reason { font-family: 'JetBrains Mono', ui-monospace, monospace; font-size: calc(11px * var(--font-scale, 1)); color: var(--ink-2); }
  .upl-col-actions { display: flex; gap: 6px; flex-shrink: 0; }
  .upl-col-action {
    width: 28px; height: 28px; padding: 0;
    display: inline-flex; align-items: center; justify-content: center;
    border-radius: 7px; border: 1px solid rgba(255,255,255,.09);
    background: rgba(255,255,255,.025); color: var(--ink-2); cursor: pointer;
    transition: all .15s;
  }
  .upl-col-action:hover { color: var(--accent); border-color: var(--accent-soft2); }
  .upl-col-action.is-danger:hover { color: var(--loss); border-color: rgba(244,88,102,.45); }
  .upl-col-action.is-ok { color: var(--win); border-color: rgba(24,212,158,.4); }
  .upl-rename-input {
    flex: 1; min-width: 140px; height: 32px; padding: 0 10px;
    background: #0A0B0E; border: 1px solid rgba(255,255,255,.16); border-radius: 8px;
    color: var(--ink-1); font-size: 13px; outline: none;
  }
  .upl-rename-error { margin-top: 6px; font-size: 11px; color: var(--loss); }
  .upl-col-sample { font-family: 'JetBrains Mono', ui-monospace, monospace; font-size: 11px; color: var(--ink-3); margin-top: 5px; }
  .upl-col-types { display: flex; gap: 16px; margin-top: 10px; align-items: center; font-size: 12px; color: #cbd5e1; }
  .upl-col-types label { display: inline-flex; align-items: center; gap: 6px; cursor: pointer; }
  .upl-col-types input[type="radio"] { accent-color: var(--accent); }
  .upl-options { margin-top: 12px; padding-top: 12px; border-top: 1px dashed var(--line-soft); }
  .upl-options-label { font-size: 11px; font-weight: 600; color: var(--ink-2); margin-bottom: 8px; display: block; }
  .upl-options-chips { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 10px; }
  .upl-opt-chip {
    display: inline-flex; align-items: center; gap: 6px; padding: 4px 6px 4px 10px;
    border-radius: 6px; background: var(--accent-soft); border: 1px solid var(--accent-soft2);
    color: var(--accent); font-family: 'JetBrains Mono', ui-monospace, monospace; font-size: 11px;
  }
  .upl-opt-chip-remove {
    display: inline-flex; align-items: center; justify-content: center; width: 16px; height: 16px;
    border-radius: 50%; border: none; background: color-mix(in srgb, var(--accent) 18%, transparent);
    color: inherit; cursor: pointer; padding: 0;
  }
  .upl-options-add { display: flex; gap: 6px; }
  .upl-options-add input {
    flex: 1; height: 32px; padding: 0 10px; background: #0A0B0E;
    border: 1px solid rgba(255,255,255,.12); border-radius: 8px; color: var(--ink-1); font-size: 12px;
  }
  .upl-options-add button {
    height: 32px; padding: 0 12px; border-radius: 8px; border: 1px solid rgba(255,255,255,.1);
    background: rgba(255,255,255,.03); color: var(--ink-2); font-size: 11.5px; font-weight: 600; cursor: pointer;
  }

  .upl-ready-card {
    padding: 18px;
    border-radius: 12px;
    background: rgba(24,212,158,.05);
    border: 1px solid rgba(24,212,158,.24);
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    flex-wrap: wrap;
  }

  .upl-foot {
    padding: 14px 24px;
    border-top: 1px solid var(--line-soft);
    display: flex;
    gap: 10px;
    align-items: center;
    background: rgba(0,0,0,.22);
    flex-wrap: wrap;
    flex-shrink: 0;
  }

  .upl-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 7px;
    height: 38px;
    padding: 0 16px;
    border-radius: 9px;
    border: 1px solid rgba(255,255,255,.11);
    background: rgba(255,255,255,.03);
    color: var(--ink-2);
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(11.5px * var(--font-scale, 1));
    font-weight: 600;
    cursor: pointer;
    white-space: nowrap;
    flex-shrink: 0;
    transition: all .18s var(--ease-out, cubic-bezier(0.16, 1, 0.3, 1));
  }
  .upl-btn:hover:not(:disabled) {
    color: var(--ink-1);
    background: rgba(255,255,255,.06);
    border-color: rgba(255,255,255,.22);
  }
  .upl-btn:disabled { opacity: .4; cursor: not-allowed; }
  .upl-btn-sm { height: 30px; padding: 0 10px; font-size: 11px; }
  .upl-btn-cancel {
    border-color: rgba(244,88,102,.28);
    background: rgba(244,88,102,.05);
    color: #F45866;
  }
  .upl-btn-cancel:hover:not(:disabled) {
    background: rgba(244,88,102,.12);
    border-color: rgba(244,88,102,.5);
    color: #FF8A95;
  }

  .upl-btn-primary {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 7px;
    height: 38px;
    padding: 0 20px;
    border-radius: 9px;
    border: none;
    background: linear-gradient(135deg, var(--accent), var(--accent-2));
    color: #060709;
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(11.5px * var(--font-scale, 1));
    font-weight: 700;
    cursor: pointer;
    white-space: nowrap;
    flex-shrink: 0;
    box-shadow: 0 10px 30px -8px color-mix(in srgb, var(--accent) 55%, transparent);
    transition: transform .18s var(--ease-out, cubic-bezier(0.16, 1, 0.3, 1)), box-shadow .2s;
  }
  .upl-btn-primary:hover:not(:disabled) {
    transform: translateY(-1px);
    box-shadow: 0 14px 36px -10px color-mix(in srgb, var(--accent) 70%, transparent);
  }
  .upl-btn-primary:disabled {
    opacity: .42;
    box-shadow: none;
    cursor: not-allowed;
    transform: none;
  }

  @keyframes uplGrad {
    0%   { background-position: 0% 50%; }
    100% { background-position: 200% 50%; }
  }
  @keyframes uplFade { from { opacity: 0; } to { opacity: 1; } }
  @keyframes uplModalIn { from { opacity: 0; transform: translateY(-10px) scale(.98); } to { opacity: 1; transform: none; } }

  @media (max-width: 720px) {
    .upl-grid-2, .upl-grid-3 { grid-template-columns: 1fr; }
    .upl-map-head { display: none; }
    .upl-map-row { grid-template-columns: 1fr; gap: 8px; }
  }
  @media (prefers-reduced-motion: reduce) {
    .upl-overlay, .upl-modal, .upl-head::before { animation: none !important; }
    .upl-btn, .upl-btn-primary, .upl-drop { transition: none !important; }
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

  const commitRename = () => {
    const next = renameDraft.trim();
    if (!next) return setRenameError('Name cannot be empty.');
    if (next.length > 40) return setRenameError('Name must be 40 chars or fewer.');
    if (RESERVED_TRADE_NAMES.has(next)) return setRenameError(`"${next}" is a reserved field name.`);
    if (allDrafts.some((d, i) => i !== index && d.name === next)) {
      return setRenameError(`"${next}" is already used by another column.`);
    }
    onRename(next);
    setRenameError('');
    setRenaming(false);
  };

  const handleAddOption = () => {
    const val = newOption.trim();
    if (!val || draft.options.includes(val)) {
      setNewOption('');
      return;
    }
    onOptionAdd(val);
    setNewOption('');
  };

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
                else if (e.key === 'Escape') { e.preventDefault(); setRenaming(false); }
              }}
            />
            <div className="upl-col-actions">
              <button type="button" className="upl-col-action is-ok" onClick={commitRename} disabled={disabled} aria-label="Save column name">
                <FaCheck size={11} />
              </button>
              <button type="button" className="upl-col-action" onClick={() => setRenaming(false)} disabled={disabled} aria-label="Cancel rename">
                <FaTimes size={11} />
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="upl-col-name-wrap">
              <span className="upl-col-name">{draft.name}</span>
              <span className="upl-col-reason">· {draft.reason}</span>
            </div>
            <div className="upl-col-actions">
              <button type="button" className="upl-col-action" onClick={() => setRenaming(true)} disabled={disabled} title="Rename column" aria-label="Rename column">
                <FaEdit size={11} />
              </button>
              <button type="button" className="upl-col-action is-danger" onClick={onDelete} disabled={disabled} title="Remove custom column" aria-label="Delete column">
                <FaTrash size={11} />
              </button>
            </div>
          </>
        )}
      </div>

      {renameError && <div className="upl-rename-error">{renameError}</div>}

      {!renaming && draft.sampleValues?.length > 0 && (
        <div className="upl-col-sample">Sample: {draft.sampleValues.join(', ')}</div>
      )}

      <div className="upl-col-types">
        {draft.locked ? (
          <span className="upl-col-reason">
            Type: {draft.type === 'number' ? 'Number' : draft.type === 'dropdown' ? 'Dropdown' : 'Text'} (auto-locked)
          </span>
        ) : (
          <>
            <label>
              <input type="radio" name={`col-type-${index}`} checked={draft.type === 'text'} disabled={disabled} onChange={() => onTypeChange('text')} />
              Text
            </label>
            <label>
              <input type="radio" name={`col-type-${index}`} checked={draft.type === 'dropdown'} disabled={disabled} onChange={() => onTypeChange('dropdown')} />
              Dropdown
            </label>
          </>
        )}
      </div>

      {draft.type === 'dropdown' && (
        <div className="upl-options">
          <span className="upl-options-label">Dropdown options ({draft.options.length})</span>
          {draft.options.length > 0 ? (
            <div className="upl-options-chips">
              {draft.options.map((opt) => (
                <span key={opt} className="upl-opt-chip">
                  <span>{opt}</span>
                  <button type="button" className="upl-opt-chip-remove" onClick={() => onOptionRemove(opt)} disabled={disabled} aria-label={`Remove option ${opt}`}>
                    <FaTimes size={8} />
                  </button>
                </span>
              ))}
            </div>
          ) : (
            <div className="upl-col-sample" style={{ marginBottom: 8 }}>No options yet — add at least one or switch to Text.</div>
          )}

          <div className="upl-options-add">
            <input
              type="text"
              placeholder="Add option…"
              value={newOption}
              maxLength={60}
              disabled={disabled}
              onChange={(e) => setNewOption(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); handleAddOption(); } }}
            />
            <button type="button" onClick={handleAddOption} disabled={disabled || !newOption.trim() || draft.options.includes(newOption.trim())}>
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
  existingTrades = [],
  strategies = [],
  onSuccess,
}) {
  const isBacktest = account?.type === 'Backtest';
  const fileInputRef = useRef(null);

  const [step, setStep] = useState('upload');
  const [rawFile, setRawFile] = useState(null);
  const [sourceData, setSourceData] = useState(null);
  const [delimiter, setDelimiter] = useState('auto');
  const [dateFormat, setDateFormat] = useState('auto');
  const [presetId, setPresetId] = useState('auto');
  const [savedPresets, setSavedPresets] = useState([]);

  const [fieldMap, setFieldMap] = useState({});
  const [customColumnNames, setCustomColumnNames] = useState({});
  const [savePresetOpen, setSavePresetOpen] = useState(false);
  const [presetNameInput, setPresetNameInput] = useState('');

  const [rowOverrides, setRowOverrides] = useState({});
  const [skippedRows, setSkippedRows] = useState(() => new Set());
  const [skipDuplicates, setSkipDuplicates] = useState(true);
  const [previewFilter, setPreviewFilter] = useState('all');
  const [previewPage, setPreviewPage] = useState(0);
  const [batchDefaults, setBatchDefaults] = useState({ symbol: '', quantity: '', strategyId: '' });

  const [customDrafts, setCustomDrafts] = useState([]);
  const [deletedCustomNames, setDeletedCustomNames] = useState([]);

  const [isDragOver, setIsDragOver] = useState(false);
  const [isParsing, setIsParsing] = useState(false);
  const [parseError, setParseError] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [saveProgress, setSaveProgress] = useState('');

  const reset = useCallback(() => {
    setStep('upload');
    setRawFile(null);
    setSourceData(null);
    setDelimiter('auto');
    setDateFormat('auto');
    setPresetId('auto');
    setFieldMap({});
    setCustomColumnNames({});
    setSavePresetOpen(false);
    setPresetNameInput('');
    setRowOverrides({});
    setSkippedRows(new Set());
    setSkipDuplicates(true);
    setPreviewFilter('all');
    setPreviewPage(0);
    setBatchDefaults({ symbol: '', quantity: '', strategyId: '' });
    setCustomDrafts([]);
    setDeletedCustomNames([]);
    setIsDragOver(false);
    setIsParsing(false);
    setParseError('');
    setIsSaving(false);
    setSaveProgress('');
    if (fileInputRef.current) fileInputRef.current.value = '';
  }, []);

  useEffect(() => {
    if (isOpen) {
      setSavedPresets(loadSavedPresets(account?.type));
    } else {
      reset();
    }
  }, [isOpen, account?.type, reset]);

  const targetFields = useMemo(() => getTargetFields(isBacktest), [isBacktest]);

  const applyPresetToSource = useCallback((data, chosenPresetId, currentSavedPresets) => {
    const saved = currentSavedPresets.find((p) => p.id === chosenPresetId);
    if (saved) {
      const nextMap = {};
      const nextCustom = {};
      for (const h of data.headers) {
        nextMap[h] = saved.fieldMap?.[h] || '__ignore__';
        if (nextMap[h] === '__custom__') {
          nextCustom[h] = saved.customColumnNames?.[h] || h;
        }
      }
      setFieldMap(nextMap);
      setCustomColumnNames(nextCustom);
      if (saved.dateFormat) setDateFormat(saved.dateFormat);
      return;
    }

    const effectiveId = chosenPresetId === 'auto' ? detectBestPreset(data.headers) : chosenPresetId;
    const broker = BROKER_PRESETS.find((p) => p.id === effectiveId);
    const { fieldMap: suggested, customColumnNames: customSuggested } = suggestColumnMapping(
      data.headers,
      data.rows.slice(0, 20),
      isBacktest,
      effectiveId
    );
    setFieldMap(suggested);
    setCustomColumnNames(customSuggested);
    if (broker?.dateFormat) setDateFormat(broker.dateFormat);
  }, [isBacktest]);

  const loadFile = useCallback(async (file, opts = {}) => {
    if (!file) return;
    setIsParsing(true);
    setParseError('');
    try {
      const isPdf = file.name.toLowerCase().endsWith('.pdf') || file.type === 'application/pdf';
      if (isPdf) {
        if (file.size > 10 * 1024 * 1024) {
          throw new Error('PDF statement exceeds 10 MB limit.');
        }
        const base64Data = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onerror = () => reject(new Error('Could not read PDF file.'));
          reader.onload = () => resolve(String(reader.result || ''));
          reader.readAsDataURL(file);
        });
        const pdfRes = await parsePdfStatement({ fileName: file.name, base64Data });
        const headers = ['date', 'entryTime', 'exitTime', 'direction', 'symbol', 'quantity', 'entryPrice', 'exitPrice', 'commission', 'pnl', 'notes'];
        const rows = (pdfRes.trades || []).map((t) => ({
          date: t.date || '',
          entryTime: t.entryTime || '09:30',
          exitTime: t.exitTime || '09:30',
          direction: t.direction || 'Long',
          symbol: t.symbol || '',
          quantity: t.quantity != null ? String(t.quantity) : '1',
          entryPrice: t.entryPrice != null ? String(t.entryPrice) : '',
          exitPrice: t.exitPrice != null ? String(t.exitPrice) : '',
          commission: t.commission != null ? String(t.commission) : '0',
          pnl: t.pnl != null ? String(t.pnl) : '0',
          notes: t.notes || '',
          __optionsDetails: Array.isArray(t.optionsDetails) ? t.optionsDetails : null,
        }));
        const parsed = {
          kind: 'pdf',
          fileName: file.name,
          headers,
          rows,
          sheetNames: [],
          detectedDelimiter: null,
          pdfFormatDetected: pdfRes.formatDetected || 'generic',
        };
        setRawFile(file);
        setSourceData(parsed);
        setRowOverrides({});
        setSkippedRows(new Set());
        setPreviewPage(0);
        setDateFormat('YYYY-MM-DD');
        setPresetId('auto');
        const directMap = Object.fromEntries(headers.map((h) => [h, h]));
        setFieldMap(directMap);
        setCustomColumnNames({});
        if (rows.length === 0) {
          setParseError(pdfRes.warnings?.[0] || 'No structured trade rows found in PDF.');
        } else {
          toast.success(`Extracted ${rows.length} trades from PDF (${parsed.pdfFormatDetected})`);
        }
        return;
      }

      const nextDelim = opts.delimiter ?? delimiter;
      const parsed = await parseSourceFile(file, {
        delimiter: nextDelim,
        sheetName: opts.sheetName ?? null,
      });
      setRawFile(file);
      setSourceData(parsed);
      setRowOverrides({});
      setSkippedRows(new Set());
      setPreviewPage(0);

      const detectedPreset = opts.presetId ?? (presetId === 'auto' ? detectBestPreset(parsed.headers) : presetId);
      setPresetId(detectedPreset);
      const currentSaved = loadSavedPresets(account?.type);
      setSavedPresets(currentSaved);
      applyPresetToSource(parsed, detectedPreset, currentSaved);
    } catch (err) {
      setParseError(err?.message || 'Unable to parse file.');
    } finally {
      setIsParsing(false);
    }
  }, [delimiter, presetId, account?.type, applyPresetToSource]);

  const handlePresetChange = (nextPresetId) => {
    setPresetId(nextPresetId);
    if (sourceData) {
      applyPresetToSource(sourceData, nextPresetId, savedPresets);
    }
  };

  const handleSavePreset = () => {
    try {
      const created = saveMappingPreset({
        name: presetNameInput,
        accountType: account?.type,
        dateFormat,
        delimiter,
        fieldMap,
        customColumnNames,
      });
      const updated = loadSavedPresets(account?.type);
      setSavedPresets(updated);
      setPresetId(created.id);
      setSavePresetOpen(false);
      setPresetNameInput('');
      toast.success(`Saved preset "${created.name}"`);
    } catch (err) {
      toast.error(err?.message || 'Could not save preset');
    }
  };

  const handleDeleteSavedPreset = (id) => {
    const deleted = savedPresets.find((p) => p.id === id);
    deleteMappingPreset(id);
    const updated = loadSavedPresets(account?.type);
    setSavedPresets(updated);
    if (presetId === id) setPresetId('auto');
    if (deleted) {
      showUndoToast({
        message: `Deleted preset "${deleted.name}"`,
        onUndo: () => {
          restoreMappingPreset(deleted);
          setSavedPresets(loadSavedPresets(account?.type));
          setPresetId(deleted.id);
        },
      });
    } else {
      toast.success('Preset deleted');
    }
  };

  const mappingStatus = useMemo(() => {
    const mappedTargets = new Set(Object.values(fieldMap).filter((v) => v && v !== '__ignore__' && v !== '__custom__'));
    const hasEntryDT = mappedTargets.has('entryDateTime');
    const hasExitDT = mappedTargets.has('exitDateTime');

    const missingRequired = [];
    if (!mappedTargets.has('date') && !hasEntryDT && !hasExitDT) missingRequired.push('Date');
    if (!mappedTargets.has('entryTime') && !hasEntryDT) missingRequired.push('Entry Time');
    if (!mappedTargets.has('exitTime') && !hasExitDT) missingRequired.push('Exit Time');
    if (!mappedTargets.has('direction')) missingRequired.push('Direction');
    if (!mappedTargets.has('symbol')) missingRequired.push('Symbol (or set default)');
    if (!mappedTargets.has('quantity')) missingRequired.push('Quantity (or set default)');

    if (isBacktest) {
      if (!mappedTargets.has('mae')) missingRequired.push('MAE');
      if (!mappedTargets.has('mfe')) missingRequired.push('MFE');
      if (!mappedTargets.has('sl')) missingRequired.push('SL (points)');
    } else {
      if (!mappedTargets.has('entryPrice')) missingRequired.push('Entry Price');
      if (!mappedTargets.has('exitPrice')) missingRequired.push('Exit Price');
      if (!mappedTargets.has('pnl')) missingRequired.push('P&L');
    }

    const customCount = Object.values(fieldMap).filter((v) => v === '__custom__').length;
    return {
      mappedCount: mappedTargets.size,
      customCount,
      missingRequired,
      canProceedToPreview: mappedTargets.size > 0,
    };
  }, [fieldMap, isBacktest]);

  const validation = useMemo(() => {
    if (!sourceData) return null;
    return normalizeAndValidateRows({
      rows: sourceData.rows,
      headers: sourceData.headers,
      fieldMap,
      customColumnNames,
      dateFormat,
      account,
      existingTrades,
      strategies,
      rowOverrides,
      skippedRowIndices: skippedRows,
      skipDuplicates,
      batchDefaults,
    });
  }, [
    sourceData,
    fieldMap,
    customColumnNames,
    dateFormat,
    account,
    existingTrades,
    strategies,
    rowOverrides,
    skippedRows,
    skipDuplicates,
    batchDefaults,
  ]);

  const syncCustomDrafts = useCallback(() => {
    if (!validation) return;
    setCustomDrafts(
      validation.customColumns.map((col) => ({
        originalName: col.name,
        name: col.name,
        type: col.type,
        locked: col.locked,
        reason: col.reason,
        uniqueCount: col.uniqueCount,
        sampleValues: col.sampleValues || [],
        options: col.options || [],
      }))
    );
    setDeletedCustomNames([]);
  }, [validation]);

  const goToStep = (nextStep) => {
    if (nextStep === 'finalize') syncCustomDrafts();
    setStep(nextStep);
  };

  const filteredPreviewRows = useMemo(() => {
    if (!validation) return [];
    const list = validation.previewRows;
    if (previewFilter === 'ready') return list.filter((r) => r.status === 'ready');
    if (previewFilter === 'errors') return list.filter((r) => r.status === 'error');
    if (previewFilter === 'duplicates') return list.filter((r) => r.isDuplicate);
    if (previewFilter === 'skipped') return list.filter((r) => r.status === 'skipped');
    return list;
  }, [validation, previewFilter]);

  const totalPreviewPages = Math.max(1, Math.ceil(filteredPreviewRows.length / PREVIEW_PAGE_SIZE));
  const pagedPreviewRows = useMemo(() => {
    const start = previewPage * PREVIEW_PAGE_SIZE;
    return filteredPreviewRows.slice(start, start + PREVIEW_PAGE_SIZE);
  }, [filteredPreviewRows, previewPage]);

  useEffect(() => {
    if (previewPage >= totalPreviewPages) setPreviewPage(0);
  }, [previewPage, totalPreviewPages]);

  const handleCellEdit = (rowIdx, field, val) => {
    setRowOverrides((prev) => ({
      ...prev,
      [rowIdx]: {
        ...(prev[rowIdx] || {}),
        [field]: val,
      },
    }));
  };

  const toggleSkipRow = (rowIdx) => {
    setSkippedRows((prev) => {
      const next = new Set(prev);
      if (next.has(rowIdx)) next.delete(rowIdx);
      else next.add(rowIdx);
      return next;
    });
  };

  const skipAllErrorRows = () => {
    if (!validation) return;
    setSkippedRows((prev) => {
      const next = new Set(prev);
      validation.errorRows.forEach((r) => next.add(r.idx));
      return next;
    });
  };

  const restoreAllSkipped = () => {
    setSkippedRows(new Set());
  };

  const handleCommitImport = async () => {
    if (!validation || validation.readyRows.length === 0) return;

    const emptyDropdowns = customDrafts.filter((d) => d.type === 'dropdown' && d.options.length === 0 && !d.locked);
    if (emptyDropdowns.length > 0) {
      toast.error(`Dropdown column "${emptyDropdowns[0].name}" needs at least one option or switch it to Text.`);
      return;
    }

    setIsSaving(true);
    try {
      const deletedSet = new Set(deletedCustomNames);
      const preparedTrades = validation.readyRows.map((row) => {
        const next = { ...row.normalized };
        const rawSrcRow = sourceData?.rows?.[row.idx - 1];
        if (rawSrcRow && Array.isArray(rawSrcRow.__optionsDetails) && rawSrcRow.__optionsDetails.length > 0) {
          next.optionsDetails = rawSrcRow.__optionsDetails;
        }
        for (const d of customDrafts) {
          if (d.originalName !== d.name && d.originalName in next) {
            next[d.name] = next[d.originalName];
            delete next[d.originalName];
          }
          if (d.type === 'dropdown') {
            const v = next[d.name];
            if (v !== '' && v != null && !d.options.includes(String(v).trim())) {
              next[d.name] = '';
            }
          }
        }
        for (const orig of deletedSet) delete next[orig];
        Object.keys(next).forEach((k) => {
          if (next[k] === undefined || next[k] === null) {
            if (k !== 'strategyId') delete next[k];
          }
        });
        return next;
      });

      const totalChunks = Math.ceil(preparedTrades.length / IMPORT_CHUNK_SIZE);
      for (let i = 0; i < totalChunks; i++) {
        const chunk = preparedTrades.slice(i * IMPORT_CHUNK_SIZE, (i + 1) * IMPORT_CHUNK_SIZE);
        if (totalChunks > 1) {
          setSaveProgress(`Importing batch ${i + 1} of ${totalChunks}…`);
        } else {
          setSaveProgress(`Importing ${chunk.length} ${isBacktest ? 'tests' : 'trades'}…`);
        }
        await createTrades(account.id, chunk);
      }

      if (customDrafts.length > 0 || deletedCustomNames.length > 0) {
        const baseConfigs = normalizeColumnConfigs(account.columnConfigs || {});
        for (const orig of deletedCustomNames) delete baseConfigs[orig];
        for (const d of customDrafts) {
          baseConfigs[d.name] = d.type === 'dropdown' ? { type: 'dropdown', options: [...d.options] } : { type: d.type };
        }
        await updateAccountColumnConfigs(account.id, baseConfigs);
      }

      queryClient.invalidateQueries({ queryKey: ['trades', account.id] });
      queryClient.invalidateQueries({ queryKey: ['accounts'] });
      queryClient.invalidateQueries({ queryKey: ['strategies'] });
      toast.success(`Imported ${preparedTrades.length} ${isBacktest ? 'tests' : 'trades'}`);

      if (onSuccess) onSuccess(preparedTrades.length);
      reset();
      onClose();
    } catch (err) {
      toast.error(err?.message || 'Import failed');
    } finally {
      setIsSaving(false);
      setSaveProgress('');
    }
  };

  if (!isOpen) return null;

  const stepIndex = STEPS.findIndex((s) => s.id === step);
  const canMoveFromStep1 = !!sourceData && !isParsing && !parseError;
  const canMoveToFinalize = !!validation && validation.counts.ready > 0 && validation.counts.errors === 0;

  return (
    <Portal>
      <style>{UPL_CSS}</style>
      <div className="upl-overlay" onClick={(e) => { if (e.target === e.currentTarget && !isSaving) onClose(); }}>
        <div className="upl-modal" role="dialog" aria-modal="true" aria-labelledby="upl-wizard-title">

          <div className="upl-head">
            <div>
              <h2 id="upl-wizard-title" className="upl-title">
                {isBacktest ? 'Universal Backtest Import' : 'Universal CSV & Excel Import'}
              </h2>
              <p className="upl-sub">
                Import CSV, TSV, or Excel trade logs from any broker into {account?.name || 'your account'}
              </p>
            </div>
            <button type="button" className="upl-close" onClick={onClose} disabled={isSaving} aria-label="Close">
              <FaTimes />
            </button>
          </div>

          <nav className="upl-stepper" aria-label="Import steps">
            {STEPS.map((s, idx) => {
              const isActive = s.id === step;
              const isDone = idx < stepIndex;
              const clickable = !isSaving && (
                s.id === 'upload' ||
                (s.id === 'map' && canMoveFromStep1) ||
                (s.id === 'preview' && canMoveFromStep1 && mappingStatus.canProceedToPreview) ||
                (s.id === 'finalize' && canMoveToFinalize)
              );
              return (
                <div key={s.id} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  {idx > 0 && <span className="upl-step-sep" aria-hidden="true">/</span>}
                  <button
                    type="button"
                    disabled={!clickable}
                    onClick={() => clickable && goToStep(s.id)}
                    className={`upl-step ${isActive ? 'is-active' : isDone ? 'is-done' : ''} ${clickable ? 'is-clickable' : ''}`}
                  >
                    <span className="upl-step-num">{s.num}</span>
                    <span>{s.label}</span>
                  </button>
                </div>
              );
            })}
          </nav>

          <div className="upl-body">
            {/* STEP 1: UPLOAD & DETECT */}
            {step === 'upload' && (
              <>
                <label
                  htmlFor="upl-universal-file"
                  className={`upl-drop ${isDragOver ? 'is-dragover' : ''}`}
                  onDragOver={(e) => { e.preventDefault(); setIsDragOver(true); }}
                  onDragLeave={() => setIsDragOver(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setIsDragOver(false);
                    const file = e.dataTransfer?.files?.[0];
                    if (file) loadFile(file);
                  }}
                >
                  <div className="upl-drop-icon">
                    <FaFileUpload />
                  </div>
                  <div className="upl-drop-title">
                    {sourceData ? `Loaded: ${sourceData.fileName}` : 'Drop a CSV, TSV, Excel, HTML, or Broker PDF statement here'}
                  </div>
                  <div className="upl-drop-sub">
                    Supports .csv, .tsv, .txt, .xlsx, .htm/.html, and selectable-text .pdf statements from IBKR, Schwab, Tradovate, Apex, FTMO, MT4/MT5, NinjaTrader, Coinbase, or Binance (max 10 MB).
                  </div>
                  <input
                    id="upl-universal-file"
                    ref={fileInputRef}
                    type="file"
                    accept=".csv,.tsv,.txt,.xlsx,.xlsm,.htm,.html,.pdf"
                    style={{ display: 'none' }}
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) loadFile(f);
                    }}
                  />
                </label>

                {parseError && (
                  <div className="upl-error-box" role="alert">
                    <FaExclamationTriangle style={{ flexShrink: 0, marginTop: 2 }} />
                    <span>{parseError}</span>
                  </div>
                )}

                {sourceData && !isParsing && (
                  <>
                    <div className="upl-meta-strip">
                      <div className="upl-meta-items">
                        <span className="upl-ok"><FaCheckCircle /> File parsed</span>
                        <span className="upl-meta-sep">·</span>
                        <span>{sourceData.rows.length} rows</span>
                        <span className="upl-meta-sep">·</span>
                        <span>{sourceData.headers.length} columns</span>
                        {sourceData.detectedDelimiter && (
                          <>
                            <span className="upl-meta-sep">·</span>
                            <span>
                              Delimiter: {sourceData.detectedDelimiter === '\t' ? 'Tab' : `"${sourceData.detectedDelimiter}"`}
                            </span>
                          </>
                        )}
                      </div>
                    </div>

                    <div className={sourceData.sheetNames.length > 1 ? 'upl-grid-3' : 'upl-grid-3'}>
                      <div className="upl-field">
                        <label className="upl-label" htmlFor="upl-preset-select">Broker or Saved Preset</label>
                        <select
                          id="upl-preset-select"
                          className="upl-select"
                          value={presetId}
                          onChange={(e) => handlePresetChange(e.target.value)}
                        >
                          <optgroup label="Broker & Platform Presets">
                            {BROKER_PRESETS.map((p) => (
                              <option key={p.id} value={p.id}>{p.name}</option>
                            ))}
                          </optgroup>
                          {savedPresets.length > 0 && (
                            <optgroup label="Your Saved Presets">
                              {savedPresets.map((p) => (
                                <option key={p.id} value={p.id}>{p.name}</option>
                              ))}
                            </optgroup>
                          )}
                        </select>
                      </div>

                      <div className="upl-field">
                        <label className="upl-label" htmlFor="upl-date-format">Date Format</label>
                        <select
                          id="upl-date-format"
                          className="upl-select"
                          value={dateFormat}
                          onChange={(e) => setDateFormat(e.target.value)}
                        >
                          {DATE_FORMAT_OPTIONS.map((d) => (
                            <option key={d.id} value={d.id}>{d.label}</option>
                          ))}
                        </select>
                      </div>

                      {sourceData.kind === 'delimited' ? (
                        <div className="upl-field">
                          <label className="upl-label" htmlFor="upl-delimiter">Delimiter</label>
                          <select
                            id="upl-delimiter"
                            className="upl-select"
                            value={delimiter}
                            onChange={(e) => {
                              const next = e.target.value;
                              setDelimiter(next);
                              if (rawFile) loadFile(rawFile, { delimiter: next });
                            }}
                          >
                            {DELIMITER_OPTIONS.map((d) => (
                              <option key={d.id} value={d.id}>{d.label}</option>
                            ))}
                          </select>
                        </div>
                      ) : sourceData.sheetNames?.length > 0 ? (
                        <div className="upl-field">
                          <label className="upl-label" htmlFor="upl-sheet">Worksheet</label>
                          <select
                            id="upl-sheet"
                            className="upl-select"
                            value={sourceData.activeSheet || ''}
                            onChange={(e) => {
                              if (rawFile) loadFile(rawFile, { sheetName: e.target.value });
                            }}
                          >
                            {sourceData.sheetNames.map((s) => (
                              <option key={s} value={s}>{s}</option>
                            ))}
                          </select>
                        </div>
                      ) : (
                        <div className="upl-field">
                          <span className="upl-label">Statement Type</span>
                          <div className="rounded-lg border border-white/10 bg-black/40 px-3 py-2 font-mono text-xs text-[#E4B45A]">
                            {sourceData.kind === 'pdf'
                              ? `Broker PDF (${sourceData.pdfFormatDetected || 'generic'})`
                              : 'MT4 / MT5 HTML Statement'}
                          </div>
                        </div>
                      )}
                    </div>
                  </>
                )}

                <div className="upl-template-row">
                  <span className="upl-template-meta">
                    Need a clean starting file for {isBacktest ? 'Backtest' : 'Live / Demo'} trades?
                  </span>
                  <div className="upl-template-actions">
                    <button
                      type="button"
                      className="upl-btn upl-btn-sm"
                      onClick={() => downloadTradeTemplate({ account, format: 'csv' }).catch((e) => toast.error(e?.message || 'Failed to download template'))}
                    >
                      <FaFileCsv size={12} /> CSV Template
                    </button>
                    <button
                      type="button"
                      className="upl-btn upl-btn-sm"
                      onClick={() => downloadTradeTemplate({ account, format: 'xlsx' }).catch((e) => toast.error(e?.message || 'Failed to download template'))}
                    >
                      <FaFileExcel size={12} /> Excel Template
                    </button>
                  </div>
                </div>
              </>
            )}

            {/* STEP 2: COLUMN MAPPING MATRIX */}
            {step === 'map' && sourceData && (
              <>
                <div className="upl-map-bar">
                  <div className="upl-grid-2" style={{ flex: 1, minWidth: 280 }}>
                    <div className="upl-field">
                      <label className="upl-label" htmlFor="upl-map-preset">Preset</label>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <select
                          id="upl-map-preset"
                          className="upl-select"
                          value={presetId}
                          onChange={(e) => handlePresetChange(e.target.value)}
                        >
                          <optgroup label="Broker & Platform Presets">
                            {BROKER_PRESETS.map((p) => (
                              <option key={p.id} value={p.id}>{p.name}</option>
                            ))}
                          </optgroup>
                          {savedPresets.length > 0 && (
                            <optgroup label="Your Saved Presets">
                              {savedPresets.map((p) => (
                                <option key={p.id} value={p.id}>{p.name}</option>
                              ))}
                            </optgroup>
                          )}
                        </select>
                        {presetId.startsWith('custom-') && (
                          <button
                            type="button"
                            className="upl-btn upl-btn-sm upl-btn-cancel"
                            onClick={() => handleDeleteSavedPreset(presetId)}
                            title="Delete saved preset"
                            aria-label="Delete saved preset"
                          >
                            <FaTrash size={11} />
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="upl-field">
                      <label className="upl-label" htmlFor="upl-map-datefmt">Date Parsing</label>
                      <select
                        id="upl-map-datefmt"
                        className="upl-select"
                        value={dateFormat}
                        onChange={(e) => setDateFormat(e.target.value)}
                      >
                        {DATE_FORMAT_OPTIONS.map((d) => (
                          <option key={d.id} value={d.id}>{d.label}</option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="upl-btn upl-btn-sm"
                      onClick={() => handlePresetChange('auto')}
                    >
                      <FaMagic size={11} /> Auto-Match
                    </button>
                    <button
                      type="button"
                      className="upl-btn upl-btn-sm"
                      onClick={() => setSavePresetOpen((v) => !v)}
                    >
                      <FaBookmark size={11} /> Save Preset
                    </button>
                  </div>
                </div>

                {savePresetOpen && (
                  <div className="upl-meta-strip">
                    <input
                      type="text"
                      className="upl-input"
                      style={{ flex: 1, minWidth: 200 }}
                      placeholder="Preset name (e.g. My NinjaTrader Account)…"
                      value={presetNameInput}
                      maxLength={48}
                      onChange={(e) => setPresetNameInput(e.target.value)}
                      onKeyDown={(e) => { if (e.key === 'Enter') handleSavePreset(); }}
                    />
                    <div style={{ display: 'flex', gap: 8 }}>
                      <button type="button" className="upl-btn upl-btn-sm" onClick={() => setSavePresetOpen(false)}>Cancel</button>
                      <button type="button" className="upl-btn-primary upl-btn-sm" style={{ height: 30 }} onClick={handleSavePreset}>Save</button>
                    </div>
                  </div>
                )}

                <div className="upl-meta-strip">
                  <div className="upl-meta-items">
                    <span>{sourceData.headers.length} source columns</span>
                    <span className="upl-meta-sep">·</span>
                    <span className="upl-ok">{mappingStatus.mappedCount} mapped</span>
                    <span className="upl-meta-sep">·</span>
                    <span>{mappingStatus.customCount} custom</span>
                    {mappingStatus.missingRequired.length > 0 && (
                      <>
                        <span className="upl-meta-sep">·</span>
                        <span className="upl-warn">
                          <FaExclamationTriangle size={11} /> Unmapped: {mappingStatus.missingRequired.join(', ')}
                        </span>
                      </>
                    )}
                  </div>
                </div>

                <div className="upl-map-table">
                  <div className="upl-map-head">
                    <span>Source Column &amp; Sample Values</span>
                    <span>Map To MavRix Field</span>
                  </div>
                  {sourceData.headers.map((header) => {
                    const samples = sourceData.rows
                      .map((r) => r[header])
                      .filter((v) => v !== '' && v != null)
                      .slice(0, 3)
                      .map((v) => String(v).trim());
                    const currentTarget = fieldMap[header] || '__ignore__';
                    const usedElsewhere = new Set(
                      Object.entries(fieldMap)
                        .filter(([h, t]) => h !== header && t && t !== '__ignore__' && t !== '__custom__')
                        .map(([, t]) => t)
                    );

                    return (
                      <div key={header} className="upl-map-row">
                        <div style={{ minWidth: 0 }}>
                          <div className="upl-src-name">{header}</div>
                          <div className="upl-src-samples" title={samples.join(' · ')}>
                            {samples.length > 0 ? samples.join(' · ') : 'No non-empty sample values'}
                          </div>
                        </div>
                        <div className="upl-map-controls">
                          <select
                            className="upl-select"
                            aria-label={`Map ${header}`}
                            value={currentTarget}
                            onChange={(e) => {
                              const val = e.target.value;
                              setFieldMap((prev) => ({ ...prev, [header]: val }));
                              if (val === '__custom__' && !customColumnNames[header]) {
                                setCustomColumnNames((prev) => ({ ...prev, [header]: header }));
                              }
                            }}
                          >
                            <option value="__ignore__">Ignore column</option>
                            <option value="__custom__">Import as Custom Column</option>
                            <optgroup label="Required Fields">
                              {targetFields.filter((f) => f.group === 'required').map((f) => (
                                <option key={f.key} value={f.key} disabled={usedElsewhere.has(f.key)}>
                                  {f.label} ({f.hint}){usedElsewhere.has(f.key) ? ' — mapped' : ''}
                                </option>
                              ))}
                            </optgroup>
                            <optgroup label="Optional & Timestamp Helpers">
                              {targetFields.filter((f) => f.group === 'optional').map((f) => (
                                <option key={f.key} value={f.key} disabled={usedElsewhere.has(f.key)}>
                                  {f.label} ({f.hint}){usedElsewhere.has(f.key) ? ' — mapped' : ''}
                                </option>
                              ))}
                            </optgroup>
                          </select>

                          {currentTarget === '__custom__' && (
                            <div className="upl-custom-rename">
                              <input
                                type="text"
                                className="upl-input"
                                style={{ height: 32, fontSize: 12 }}
                                maxLength={40}
                                value={customColumnNames[header] ?? header}
                                placeholder="Custom column name"
                                onChange={(e) =>
                                  setCustomColumnNames((prev) => ({ ...prev, [header]: e.target.value }))
                                }
                              />
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}

            {/* STEP 3: PREVIEW, INLINE FIX & DUPLICATES */}
            {step === 'preview' && validation && (
              <>
                <div className="upl-meta-strip">
                  <div className="upl-meta-items">
                    <span>{validation.counts.total} rows</span>
                    <span className="upl-meta-sep">·</span>
                    <span className="upl-ok"><FaCheckCircle size={11} /> {validation.counts.ready} ready</span>
                    <span className="upl-meta-sep">·</span>
                    <span className={validation.counts.errors > 0 ? 'upl-err' : ''}>
                      {validation.counts.errors} needs fix
                    </span>
                    <span className="upl-meta-sep">·</span>
                    <span className={validation.counts.duplicates > 0 ? 'upl-warn' : ''}>
                      {validation.counts.duplicates} duplicate{validation.counts.duplicates === 1 ? '' : 's'}
                    </span>
                    <span className="upl-meta-sep">·</span>
                    <span>{validation.counts.skipped} skipped</span>
                  </div>

                  <div className="upl-seg" role="group" aria-label="Filter preview rows">
                    {[
                      ['all', `All (${validation.counts.total})`],
                      ['errors', `Issues (${validation.counts.errors})`],
                      ['duplicates', `Dupes (${validation.counts.duplicates})`],
                      ['ready', `Ready (${validation.counts.ready})`],
                      ['skipped', `Skipped (${validation.counts.skipped})`],
                    ].map(([k, lbl]) => (
                      <button
                        key={k}
                        type="button"
                        className={previewFilter === k ? 'on' : ''}
                        onClick={() => { setPreviewFilter(k); setPreviewPage(0); }}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
                  <label className="upl-check-row">
                    <input
                      type="checkbox"
                      checked={skipDuplicates}
                      onChange={(e) => setSkipDuplicates(e.target.checked)}
                    />
                    <span>Skip duplicate trades automatically</span>
                  </label>

                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    {validation.counts.errors > 0 && (
                      <button type="button" className="upl-btn upl-btn-sm" onClick={skipAllErrorRows}>
                        <FaBan size={10} /> Skip Invalid Rows ({validation.counts.errors})
                      </button>
                    )}
                    {skippedRows.size > 0 && (
                      <button type="button" className="upl-btn upl-btn-sm" onClick={restoreAllSkipped}>
                        <FaUndo size={10} /> Restore Skipped
                      </button>
                    )}
                  </div>
                </div>

                <div className="upl-defaults-bar">
                  <div className="upl-field">
                    <label className="upl-label" htmlFor="upl-def-sym">Fallback Symbol</label>
                    <input
                      id="upl-def-sym"
                      type="text"
                      className="upl-input upl-mono"
                      style={{ height: 34 }}
                      placeholder="e.g. NQ"
                      value={batchDefaults.symbol}
                      onChange={(e) => setBatchDefaults((p) => ({ ...p, symbol: e.target.value }))}
                    />
                  </div>
                  <div className="upl-field">
                    <label className="upl-label" htmlFor="upl-def-qty">Fallback Qty</label>
                    <input
                      id="upl-def-qty"
                      type="number"
                      min="0.0001"
                      step="any"
                      className="upl-input upl-mono"
                      style={{ height: 34 }}
                      placeholder="e.g. 1"
                      value={batchDefaults.quantity}
                      onChange={(e) => setBatchDefaults((p) => ({ ...p, quantity: e.target.value }))}
                    />
                  </div>
                  <div className="upl-field">
                    <label className="upl-label" htmlFor="upl-def-strat">Fallback Strategy</label>
                    <select
                      id="upl-def-strat"
                      className="upl-select"
                      style={{ height: 34 }}
                      value={batchDefaults.strategyId}
                      onChange={(e) => setBatchDefaults((p) => ({ ...p, strategyId: e.target.value }))}
                    >
                      <option value="">None</option>
                      {strategies.map((s) => (
                        <option key={s.id} value={s.id}>{s.name}</option>
                      ))}
                    </select>
                  </div>
                </div>

                {validation.counts.errors > 0 && (
                  <div className="upl-error-box">
                    <FaExclamationTriangle style={{ flexShrink: 0, marginTop: 2 }} />
                    <span>
                      {validation.counts.errors} row{validation.counts.errors === 1 ? ' has' : 's have'} missing or invalid required fields. Edit highlighted cells directly below or click Skip Invalid Rows to import only valid trades.
                    </span>
                  </div>
                )}

                <div className="upl-table-wrap">
                  <table className="upl-table">
                    <thead>
                      <tr>
                        <th>Row</th>
                        <th>Status</th>
                        <th>Date</th>
                        <th>Entry</th>
                        <th>Exit</th>
                        <th>Dir</th>
                        <th>Symbol</th>
                        <th>Qty</th>
                        {isBacktest ? (
                          <>
                            <th>MAE</th>
                            <th>MFE</th>
                            <th>SL</th>
                          </>
                        ) : (
                          <>
                            <th>Entry $</th>
                            <th>Exit $</th>
                            <th>P&amp;L</th>
                          </>
                        )}
                        <th>Issues</th>
                        <th>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pagedPreviewRows.map((r) => {
                        const n = r.normalized;
                        const isSkipped = r.status === 'skipped';
                        return (
                          <tr key={r.idx} className={isSkipped ? 'is-skipped' : ''}>
                            <td>{r.rowNum}</td>
                            <td>
                              {r.status === 'ready' && <span className="upl-ok">Ready</span>}
                              {r.status === 'error' && <span className="upl-err">Fix</span>}
                              {r.status === 'duplicate' && <span className="upl-warn">Duplicate</span>}
                              {r.status === 'skipped' && (
                                <span style={{ color: 'var(--ink-3)' }}>
                                  {r.isDuplicate && skipDuplicates && !r.manuallySkipped ? 'Dupe skipped' : 'Skipped'}
                                </span>
                              )}
                            </td>
                            <td>
                              <input
                                type="text"
                                className={`upl-cell-input ${!n.date ? 'is-bad' : ''}`}
                                style={{ width: 98 }}
                                value={n.date}
                                placeholder="YYYY-MM-DD"
                                onChange={(e) => handleCellEdit(r.idx, 'date', e.target.value)}
                              />
                            </td>
                            <td>
                              <input
                                type="text"
                                className={`upl-cell-input ${!n.entryTime ? 'is-bad' : ''}`}
                                style={{ width: 64 }}
                                value={n.entryTime}
                                placeholder="HH:MM"
                                onChange={(e) => handleCellEdit(r.idx, 'entryTime', e.target.value)}
                              />
                            </td>
                            <td>
                              <input
                                type="text"
                                className={`upl-cell-input ${!n.exitTime ? 'is-bad' : ''}`}
                                style={{ width: 64 }}
                                value={n.exitTime}
                                placeholder="HH:MM"
                                onChange={(e) => handleCellEdit(r.idx, 'exitTime', e.target.value)}
                              />
                            </td>
                            <td>
                              <select
                                className={`upl-cell-input ${!n.direction ? 'is-bad' : ''}`}
                                style={{ width: 76 }}
                                value={n.direction}
                                onChange={(e) => handleCellEdit(r.idx, 'direction', e.target.value)}
                              >
                                <option value="">—</option>
                                <option value="Long">Long</option>
                                <option value="Short">Short</option>
                              </select>
                            </td>
                            <td>
                              <input
                                type="text"
                                className={`upl-cell-input ${!n.symbol ? 'is-bad' : ''}`}
                                style={{ width: 74 }}
                                value={n.symbol}
                                placeholder="SYM"
                                onChange={(e) => handleCellEdit(r.idx, 'symbol', e.target.value)}
                              />
                            </td>
                            <td>
                              <input
                                type="text"
                                className={`upl-cell-input ${n.quantity == null ? 'is-bad' : ''}`}
                                style={{ width: 58 }}
                                value={n.quantity ?? ''}
                                onChange={(e) => handleCellEdit(r.idx, 'quantity', e.target.value)}
                              />
                            </td>
                            {isBacktest ? (
                              <>
                                <td>
                                  <input
                                    type="text"
                                    className={`upl-cell-input ${n.mae == null ? 'is-bad' : ''}`}
                                    style={{ width: 64 }}
                                    value={n.mae ?? ''}
                                    onChange={(e) => handleCellEdit(r.idx, 'mae', e.target.value)}
                                  />
                                </td>
                                <td>
                                  <input
                                    type="text"
                                    className={`upl-cell-input ${n.mfe == null ? 'is-bad' : ''}`}
                                    style={{ width: 64 }}
                                    value={n.mfe ?? ''}
                                    onChange={(e) => handleCellEdit(r.idx, 'mfe', e.target.value)}
                                  />
                                </td>
                                <td>
                                  <input
                                    type="text"
                                    className={`upl-cell-input ${n.slPoints == null ? 'is-bad' : ''}`}
                                    style={{ width: 64 }}
                                    value={n.slPoints ?? ''}
                                    onChange={(e) => handleCellEdit(r.idx, 'slPoints', e.target.value)}
                                  />
                                </td>
                              </>
                            ) : (
                              <>
                                <td>
                                  <input
                                    type="text"
                                    className={`upl-cell-input ${n.entryPrice == null ? 'is-bad' : ''}`}
                                    style={{ width: 82 }}
                                    value={n.entryPrice ?? ''}
                                    onChange={(e) => handleCellEdit(r.idx, 'entryPrice', e.target.value)}
                                  />
                                </td>
                                <td>
                                  <input
                                    type="text"
                                    className={`upl-cell-input ${n.exitPrice == null ? 'is-bad' : ''}`}
                                    style={{ width: 82 }}
                                    value={n.exitPrice ?? ''}
                                    onChange={(e) => handleCellEdit(r.idx, 'exitPrice', e.target.value)}
                                  />
                                </td>
                                <td>
                                  <input
                                    type="text"
                                    className={`upl-cell-input ${n.pnl == null ? 'is-bad' : ''}`}
                                    style={{
                                      width: 82,
                                      color: n.pnl > 0 ? 'var(--win)' : n.pnl < 0 ? 'var(--loss)' : 'var(--ink-1)',
                                    }}
                                    value={n.pnl ?? ''}
                                    onChange={(e) => handleCellEdit(r.idx, 'pnl', e.target.value)}
                                  />
                                </td>
                              </>
                            )}
                            <td style={{ color: r.errors.length ? '#FF8A95' : r.isDuplicate ? 'var(--accent)' : 'var(--ink-3)', maxWidth: 220, overflow: 'hidden', textOverflow: 'ellipsis' }} title={[...r.errors, r.duplicateReason].filter(Boolean).join('; ')}>
                              {r.errors.length > 0 ? r.errors[0] : r.isDuplicate ? r.duplicateReason : '—'}
                            </td>
                            <td>
                              <button
                                type="button"
                                className="upl-btn upl-btn-sm"
                                style={{ height: 26, padding: '0 8px' }}
                                onClick={() => toggleSkipRow(r.idx)}
                              >
                                {r.manuallySkipped ? 'Restore' : 'Skip'}
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                      {pagedPreviewRows.length === 0 && (
                        <tr>
                          <td colSpan={13} style={{ textAlign: 'center', padding: 24, color: 'var(--ink-3)' }}>
                            No rows match this filter.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>

                {totalPreviewPages > 1 && (
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 12, color: 'var(--ink-2)' }}>
                    <span>Page {previewPage + 1} of {totalPreviewPages} ({filteredPreviewRows.length} rows)</span>
                    <div style={{ display: 'flex', gap: 8 }}>
                      <button type="button" className="upl-btn upl-btn-sm" disabled={previewPage === 0} onClick={() => setPreviewPage((p) => p - 1)}>Prev</button>
                      <button type="button" className="upl-btn upl-btn-sm" disabled={previewPage >= totalPreviewPages - 1} onClick={() => setPreviewPage((p) => p + 1)}>Next</button>
                    </div>
                  </div>
                )}
              </>
            )}

            {/* STEP 4: CUSTOM COLUMNS & FINALIZE */}
            {step === 'finalize' && validation && (
              <>
                <div className="upl-ready-card">
                  <div>
                    <div className="upl-ok" style={{ fontSize: 14 }}>
                      <FaCheckCircle /> Ready to import {validation.counts.ready} {isBacktest ? 'backtest' : ''} trade{validation.counts.ready === 1 ? '' : 's'}
                    </div>
                    <div className="upl-sub" style={{ marginTop: 4 }}>
                      Target account: {account?.name} · {validation.counts.skipped} skipped · {customDrafts.length} custom column{customDrafts.length === 1 ? '' : 's'}
                    </div>
                  </div>
                </div>

                {customDrafts.length > 0 ? (
                  <div>
                    <div className="upl-label" style={{ marginBottom: 10 }}>
                      Configure Custom Columns ({customDrafts.length})
                    </div>
                    <div className="upl-col-list">
                      {customDrafts.map((draft, i) => (
                        <ColumnCard
                          key={draft.originalName}
                          draft={draft}
                          index={i}
                          allDrafts={customDrafts}
                          disabled={isSaving}
                          onRename={(name) => setCustomDrafts((prev) => prev.map((d, idx) => (idx === i ? { ...d, name } : d)))}
                          onDelete={() => {
                            setDeletedCustomNames((prev) => [...prev, draft.originalName]);
                            setCustomDrafts((prev) => prev.filter((_, idx) => idx !== i));
                          }}
                          onTypeChange={(type) => setCustomDrafts((prev) => prev.map((d, idx) => (idx === i ? { ...d, type } : d)))}
                          onOptionRemove={(opt) => setCustomDrafts((prev) => prev.map((d, idx) => (idx === i ? { ...d, options: d.options.filter((o) => o !== opt) } : d)))}
                          onOptionAdd={(opt) => setCustomDrafts((prev) => prev.map((d, idx) => (idx === i ? { ...d, options: [...d.options, opt] } : d)))}
                        />
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="upl-meta-strip">
                    <span className="upl-meta-items">No custom columns mapped — all fields map directly to standard trade attributes.</span>
                  </div>
                )}
              </>
            )}
          </div>

          <div className="upl-foot">
            {step !== 'upload' && (
              <button
                type="button"
                className="upl-btn"
                disabled={isSaving}
                onClick={() => {
                  const prevMap = { map: 'upload', preview: 'map', finalize: 'preview' };
                  setStep(prevMap[step] || 'upload');
                }}
              >
                <FaArrowLeft size={11} /> Back
              </button>
            )}
            {step === 'upload' && sourceData && (
              <button type="button" className="upl-btn" onClick={reset} disabled={isSaving}>
                Choose different file
              </button>
            )}
            <div style={{ flex: 1 }} />
            <button type="button" className="upl-btn upl-btn-cancel" onClick={onClose} disabled={isSaving}>
              Cancel
            </button>

            {step === 'upload' && (
              <button
                type="button"
                className="upl-btn-primary"
                disabled={!canMoveFromStep1}
                onClick={() => goToStep('map')}
              >
                Map Columns <FaArrowRight size={11} />
              </button>
            )}

            {step === 'map' && (
              <button
                type="button"
                className="upl-btn-primary"
                disabled={!mappingStatus.canProceedToPreview}
                onClick={() => goToStep('preview')}
              >
                Review Rows <FaArrowRight size={11} />
              </button>
            )}

            {step === 'preview' && (
              <button
                type="button"
                className="upl-btn-primary"
                disabled={!canMoveToFinalize}
                onClick={() => goToStep('finalize')}
              >
                Continue ({validation?.counts.ready || 0}) <FaArrowRight size={11} />
              </button>
            )}

            {step === 'finalize' && (
              <button
                type="button"
                className="upl-btn-primary"
                disabled={isSaving || !validation || validation.counts.ready === 0}
                onClick={handleCommitImport}
              >
                {isSaving
                  ? saveProgress || 'Importing…'
                  : `Import ${validation?.counts.ready || 0} ${isBacktest ? 'Tests' : 'Trades'}`}
              </button>
            )}
          </div>
        </div>
      </div>
    </Portal>
  );
}