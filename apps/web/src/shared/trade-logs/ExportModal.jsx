import { useState, useMemo, useEffect } from 'react';
import {
  FaDownload,
  FaFileCsv,
  FaFileExcel,
  FaTimes,
  FaShieldAlt,
} from 'react-icons/fa';
import { toast } from 'sonner';
import Portal from '@/shared/components/Portal';
import {
  buildExportColumns,
  buildExportFileName,
  exportTradesFile,
} from './exportEngine';

const ESSENTIAL_IDS = new Set([
  'date',
  'entry',
  'exit',
  'dir',
  'symbol',
  'strategy',
  'quantity',
  'entryPrice',
  'exitPrice',
  'slPoints',
  'pnl',
  'commission',
  'netPnl',
]);

const GROUP_ORDER = ['Core', 'Execution', 'Financial', 'Computed', 'Review', 'Custom Columns'];

const EXP_CSS = `
  .exp-overlay {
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
    animation: expFade .18s ease;
  }

  .exp-modal {
    --line: rgba(255,255,255,.085);
    --line-soft: rgba(255,255,255,.05);
    --ink-1: #EEF0F5;
    --ink-2: #949CAB;
    --ink-3: #5B6474;
    --win: #18D49E;
    --loss: #F45866;

    width: 100%;
    max-width: 820px;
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
    animation: expModalIn .24s var(--ease-out, cubic-bezier(0.16, 1, 0.3, 1));
  }

  .exp-head {
    padding: 18px 24px 14px;
    border-bottom: 1px solid var(--line-soft);
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 16px;
    position: relative;
    flex-shrink: 0;
  }
  .exp-head::before {
    content: '';
    position: absolute;
    left: 0; right: 0; top: 0; height: 2px;
    background: linear-gradient(90deg, transparent, var(--accent), var(--accent-2), var(--accent), transparent);
    background-size: 200% 100%;
  }
  .exp-title {
    font-family: var(--font-display, 'Outfit', system-ui, sans-serif);
    font-size: calc(17px * var(--font-scale, 1));
    font-weight: 700;
    margin: 0;
    letter-spacing: -.015em;
  }
  .exp-sub {
    margin: 4px 0 0;
    font-size: calc(12px * var(--font-scale, 1));
    color: var(--ink-2);
  }
  .exp-close {
    width: 32px; height: 32px; border-radius: 8px; flex-shrink: 0;
    border: 1px solid var(--line);
    background: rgba(255,255,255,.03);
    color: var(--ink-2);
    cursor: pointer; display: grid; place-items: center;
    transition: all .15s;
  }
  .exp-close:hover { color: var(--ink-1); border-color: rgba(255,255,255,.22); background: rgba(255,255,255,.07); }

  .exp-body {
    flex: 1 1 auto;
    min-height: 0;
    overflow-y: auto;
    overscroll-behavior: contain;
    padding: 18px 24px;
    display: flex;
    flex-direction: column;
    gap: 16px;
  }
  .exp-body > * {
    flex-shrink: 0;
  }
  .exp-body::-webkit-scrollbar,
  .exp-table-scroll::-webkit-scrollbar { width: 8px; height: 8px; }
  .exp-body::-webkit-scrollbar-thumb,
  .exp-table-scroll::-webkit-scrollbar-thumb {
    background: rgba(255,255,255,.14);
    border-radius: 4px;
  }

  .exp-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 14px;
  }

  .exp-panel {
    background: rgba(255,255,255,.02);
    border: 1px solid var(--line-soft);
    border-radius: 12px;
    padding: 14px 16px;
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .exp-label {
    font-size: calc(11px * var(--font-scale, 1));
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: .07em;
    color: var(--ink-3);
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }

  .exp-seg {
    display: grid;
    grid-auto-flow: column;
    grid-auto-columns: 1fr;
    background: #0A0B0E;
    border: 1px solid var(--line);
    border-radius: 9px;
    padding: 3px;
    gap: 3px;
  }
  .exp-seg button {
    border: 0;
    background: transparent;
    color: var(--ink-2);
    font-size: calc(12px * var(--font-scale, 1));
    font-weight: 600;
    padding: 7px 10px;
    border-radius: 7px;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    white-space: nowrap;
    transition: all .14s;
  }
  .exp-seg button:hover:not(:disabled) { color: var(--ink-1); }
  .exp-seg button:disabled { opacity: .38; cursor: not-allowed; }
  .exp-seg button.on {
    background: var(--accent-soft);
    color: var(--ink-1);
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--accent) 42%, transparent);
  }
  .exp-seg-count {
    font-family: var(--font-mono, 'JetBrains Mono', monospace);
    font-size: calc(11px * var(--font-scale, 1));
    color: var(--ink-2);
  }
  .exp-seg button.on .exp-seg-count { color: var(--accent-2); }

  .exp-options {
    display: flex;
    flex-wrap: wrap;
    gap: 14px;
    padding: 12px 14px;
    background: rgba(255,255,255,.02);
    border: 1px solid var(--line-soft);
    border-radius: 12px;
  }
  .exp-check {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    font-size: calc(12.5px * var(--font-scale, 1));
    color: var(--ink-2);
    cursor: pointer;
    user-select: none;
  }
  .exp-check input[type="checkbox"] {
    accent-color: var(--accent);
    width: 15px;
    height: 15px;
    cursor: pointer;
  }
  .exp-check:hover { color: var(--ink-1); }

  .exp-cols-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 10px;
  }
  .exp-col-actions {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .exp-mini-btn {
    padding: 4px 10px;
    border-radius: 7px;
    border: 1px solid var(--line);
    background: rgba(255,255,255,.03);
    color: var(--ink-2);
    font-size: calc(11.5px * var(--font-scale, 1));
    font-weight: 600;
    cursor: pointer;
    white-space: nowrap;
    flex-shrink: 0;
    transition: all .14s;
  }
  .exp-mini-btn:hover { color: var(--ink-1); border-color: rgba(255,255,255,.22); background: rgba(255,255,255,.06); }

  .exp-groups {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
    gap: 10px;
  }
  .exp-group {
    background: #0A0B0E;
    border: 1px solid var(--line-soft);
    border-radius: 10px;
    padding: 10px 12px;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .exp-group-title {
    font-size: calc(10.5px * var(--font-scale, 1));
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: .07em;
    color: var(--ink-3);
    margin-bottom: 2px;
  }
  .exp-col-item {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: calc(12px * var(--font-scale, 1));
    color: var(--ink-2);
    cursor: pointer;
    padding: 2px 0;
  }
  .exp-col-item:hover { color: var(--ink-1); }
  .exp-col-item input[type="checkbox"] {
    accent-color: var(--accent);
    width: 14px;
    height: 14px;
    cursor: pointer;
    flex-shrink: 0;
  }

  .exp-preview-wrap {
    border: 1px solid var(--line);
    border-radius: 10px;
    background: #0A0B0E;
    overflow: hidden;
  }
  .exp-preview-bar {
    padding: 8px 12px;
    border-bottom: 1px solid var(--line-soft);
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    font-size: calc(11.5px * var(--font-scale, 1));
    color: var(--ink-2);
  }
  .exp-filename {
    font-family: var(--font-mono, 'JetBrains Mono', monospace);
    font-size: calc(11.5px * var(--font-scale, 1));
    color: var(--ink-1);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .exp-table-scroll {
    overflow-x: auto;
  }
  .exp-table {
    width: 100%;
    border-collapse: collapse;
    font-family: var(--font-mono, 'JetBrains Mono', monospace);
    font-size: calc(11.5px * var(--font-scale, 1));
    font-variant-numeric: tabular-nums;
  }
  .exp-table th,
  .exp-table td {
    padding: 7px 11px;
    border-bottom: 1px solid var(--line-soft);
    text-align: left;
    white-space: nowrap;
    max-width: 180px;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .exp-table th {
    font-family: var(--font-sans, system-ui, sans-serif);
    font-size: calc(10.5px * var(--font-scale, 1));
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: .05em;
    color: var(--ink-3);
    background: rgba(255,255,255,.02);
  }
  .exp-table td.num,
  .exp-table th.num {
    text-align: right;
  }
  .exp-table tbody tr:last-child td { border-bottom: 0; }
  .exp-empty-preview {
    padding: 18px 14px;
    text-align: center;
    font-size: calc(12px * var(--font-scale, 1));
    color: var(--ink-3);
  }

  .exp-foot {
    padding: 14px 24px;
    border-top: 1px solid var(--line-soft);
    background: rgba(0,0,0,.22);
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    flex-wrap: wrap;
    flex-shrink: 0;
  }
  .exp-foot-meta {
    font-size: calc(12px * var(--font-scale, 1));
    color: var(--ink-2);
    display: inline-flex;
    align-items: center;
    gap: 7px;
  }
  .exp-foot-actions {
    display: flex;
    align-items: center;
    gap: 10px;
  }
  .exp-btn {
    height: 36px;
    padding: 0 16px;
    border-radius: 9px;
    border: 1px solid var(--line);
    background: rgba(255,255,255,.03);
    color: var(--ink-2);
    font-size: calc(13px * var(--font-scale, 1));
    font-weight: 600;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    gap: 7px;
    white-space: nowrap;
    flex-shrink: 0;
    transition: all .15s;
  }
  .exp-btn:hover { color: var(--ink-1); border-color: rgba(255,255,255,.22); background: rgba(255,255,255,.06); }

  .exp-btn-primary {
    height: 36px;
    padding: 0 20px;
    border-radius: 9px;
    border: 1px solid var(--accent-soft);
    background: linear-gradient(135deg, var(--accent), var(--accent-2));
    color: #fff;
    font-size: calc(13px * var(--font-scale, 1));
    font-weight: 700;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    gap: 8px;
    white-space: nowrap;
    flex-shrink: 0;
    box-shadow: 0 6px 20px -6px var(--accent-glow);
    transition: transform .15s, opacity .15s;
  }
  .exp-btn-primary:hover:not(:disabled) { transform: translateY(-1px); }
  .exp-btn-primary:disabled { opacity: .45; cursor: not-allowed; box-shadow: none; }

  @media (max-width: 680px) {
    .exp-grid { grid-template-columns: 1fr; }
  }
  @keyframes expFade { from { opacity: 0; } to { opacity: 1; } }
  @keyframes expModalIn { from { opacity: 0; transform: translateY(8px) scale(.985); } to { opacity: 1; transform: none; } }
  @media (prefers-reduced-motion: reduce) {
    .exp-overlay, .exp-modal { animation: none; }
    .exp-btn-primary:hover:not(:disabled) { transform: none; }
  }
`;

export default function ExportModal({
  isOpen,
  onClose,
  account,
  allTrades = [],
  filteredTrades = [],
  selectedTrades = [],
  dynamicKeys = [],
  userTagMap = {},
}) {
  const isBacktest = account?.type === 'Backtest';

  const [scope, setScope] = useState('all');
  const [format, setFormat] = useState('csv');
  const [includeComputed, setIncludeComputed] = useState(true);
  const [includeBom, setIncludeBom] = useState(true);
  const [formulaSafe, setFormulaSafe] = useState(true);
  const [selectedColIds, setSelectedColIds] = useState(() => new Set());

  const availableColumns = useMemo(
    () => buildExportColumns({ isBacktest, dynamicKeys, includeComputed }),
    [isBacktest, dynamicKeys, includeComputed]
  );

  // Initialize defaults whenever modal opens
  useEffect(() => {
    if (!isOpen) return;
    if (selectedTrades.length > 0) {
      setScope('selected');
    } else if (filteredTrades.length !== allTrades.length) {
      setScope('filtered');
    } else {
      setScope('all');
    }

    const cols = buildExportColumns({ isBacktest, dynamicKeys, includeComputed });
    setSelectedColIds(new Set(cols.filter((c) => c.defaultSelected).map((c) => c.id)));
  }, [isOpen, account?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Close on Escape
  useEffect(() => {
    if (!isOpen) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  // Keep computed default columns active when includeComputed is toggled back on
  const handleToggleComputed = (checked) => {
    setIncludeComputed(checked);
    if (checked) {
      setSelectedColIds((prev) => {
        const next = new Set(prev);
        next.add('netPnl');
        next.add('realizedR');
        return next;
      });
    }
  };

  const targetTrades = useMemo(() => {
    if (scope === 'selected') return selectedTrades;
    if (scope === 'filtered') return filteredTrades;
    return allTrades;
  }, [scope, selectedTrades, filteredTrades, allTrades]);

  const activeColumns = useMemo(
    () => availableColumns.filter((c) => selectedColIds.has(c.id)),
    [availableColumns, selectedColIds]
  );

  const groupedColumns = useMemo(() => {
    const map = new Map();
    for (const g of GROUP_ORDER) map.set(g, []);
    for (const col of availableColumns) {
      if (!map.has(col.group)) map.set(col.group, []);
      map.get(col.group).push(col);
    }
    return [...map.entries()].filter(([, cols]) => cols.length > 0);
  }, [availableColumns]);

  const previewRows = useMemo(() => targetTrades.slice(0, 3), [targetTrades]);

  const fileName = useMemo(
    () => buildExportFileName({ account, scope, format }),
    [account, scope, format]
  );

  if (!isOpen) return null;

  const toggleColumn = (id) => {
    setSelectedColIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectAllCols = () => {
    setSelectedColIds(new Set(availableColumns.map((c) => c.id)));
  };

  const selectEssentialCols = () => {
    setSelectedColIds(
      new Set(availableColumns.filter((c) => ESSENTIAL_IDS.has(c.id)).map((c) => c.id))
    );
  };

  const resetDefaultCols = () => {
    setSelectedColIds(new Set(availableColumns.filter((c) => c.defaultSelected).map((c) => c.id)));
  };

  const handleExport = async () => {
    if (targetTrades.length === 0) {
      toast.error('No trades available in the selected scope');
      return;
    }
    if (activeColumns.length === 0) {
      toast.error('Select at least one column to export');
      return;
    }

    try {
      const result = await exportTradesFile({
        trades: targetTrades,
        account,
        userTagMap,
        columns: activeColumns,
        format,
        scope,
        includeBom,
        formulaSafe,
      });
      toast.success(
        `Exported ${result.rowCount} ${result.rowCount === 1 ? 'trade' : 'trades'} (${result.columnCount} columns) to ${result.fileName}`
      );
      onClose();
    } catch (err) {
      toast.error(err?.message || 'Could not generate export file');
    }
  };

  return (
    <Portal>
      <style>{EXP_CSS}</style>
      <div
        className="exp-overlay"
        role="dialog"
        aria-modal="true"
        aria-labelledby="exp-modal-title"
        onMouseDown={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div className="exp-modal">
          <div className="exp-head">
            <div>
              <h2 id="exp-modal-title" className="exp-title">Clean Export</h2>
              <p className="exp-sub">
                {account?.name || 'Account'} · {activeColumns.length} of {availableColumns.length} columns selected
              </p>
            </div>
            <button type="button" className="exp-close" onClick={onClose} aria-label="Close export modal">
              <FaTimes size={13} />
            </button>
          </div>

          <div className="exp-body">
            {/* Scope & Format */}
            <div className="exp-grid">
              <div className="exp-panel">
                <span className="exp-label">Export Scope</span>
                <div className="exp-seg" role="group" aria-label="Export scope">
                  <button
                    type="button"
                    className={scope === 'selected' ? 'on' : ''}
                    disabled={selectedTrades.length === 0}
                    onClick={() => setScope('selected')}
                  >
                    <span>Selected</span>
                    <span className="exp-seg-count">{selectedTrades.length}</span>
                  </button>
                  <button
                    type="button"
                    className={scope === 'filtered' ? 'on' : ''}
                    disabled={filteredTrades.length === 0}
                    onClick={() => setScope('filtered')}
                  >
                    <span>Filtered</span>
                    <span className="exp-seg-count">{filteredTrades.length}</span>
                  </button>
                  <button
                    type="button"
                    className={scope === 'all' ? 'on' : ''}
                    disabled={allTrades.length === 0}
                    onClick={() => setScope('all')}
                  >
                    <span>All</span>
                    <span className="exp-seg-count">{allTrades.length}</span>
                  </button>
                </div>
              </div>

              <div className="exp-panel">
                <span className="exp-label">File Format</span>
                <div className="exp-seg" role="group" aria-label="Export file format">
                  <button
                    type="button"
                    className={format === 'csv' ? 'on' : ''}
                    onClick={() => setFormat('csv')}
                  >
                    <FaFileCsv size={13} />
                    <span>Clean CSV (.csv)</span>
                  </button>
                  <button
                    type="button"
                    className={format === 'xlsx' ? 'on' : ''}
                    onClick={() => setFormat('xlsx')}
                  >
                    <FaFileExcel size={13} />
                    <span>Excel (.xlsx)</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Cleanliness options */}
            <div className="exp-options">
              <label className="exp-check">
                <input
                  type="checkbox"
                  checked={includeComputed}
                  onChange={(e) => handleToggleComputed(e.target.checked)}
                />
                <span>Include computed metrics (Net P&amp;L, Realized R, Hold Duration)</span>
              </label>

              <label className="exp-check" title="Prevents Excel/Sheets from interpreting leading =, +, -, or @ text as formulas">
                <input
                  type="checkbox"
                  checked={formulaSafe}
                  onChange={(e) => setFormulaSafe(e.target.checked)}
                />
                <span>Spreadsheet formula-injection guard</span>
              </label>

              {format === 'csv' && (
                <label className="exp-check" title="Ensures Excel opens UTF-8 currency symbols and Unicode notes cleanly">
                  <input
                    type="checkbox"
                    checked={includeBom}
                    onChange={(e) => setIncludeBom(e.target.checked)}
                  />
                  <span>UTF-8 BOM (Excel compatibility)</span>
                </label>
              )}
            </div>

            {/* Column selector */}
            <div className="exp-panel">
              <div className="exp-cols-head">
                <span className="exp-label">
                  Columns to Include · {activeColumns.length} selected
                </span>
                <div className="exp-col-actions">
                  <button type="button" className="exp-mini-btn" onClick={selectAllCols}>
                    Select All
                  </button>
                  <button type="button" className="exp-mini-btn" onClick={selectEssentialCols}>
                    Essential Only
                  </button>
                  <button type="button" className="exp-mini-btn" onClick={resetDefaultCols}>
                    Reset
                  </button>
                </div>
              </div>

              <div className="exp-groups">
                {groupedColumns.map(([groupName, cols]) => (
                  <div key={groupName} className="exp-group">
                    <span className="exp-group-title">{groupName}</span>
                    {cols.map((col) => (
                      <label key={col.id} className="exp-col-item">
                        <input
                          type="checkbox"
                          checked={selectedColIds.has(col.id)}
                          onChange={() => toggleColumn(col.id)}
                        />
                        <span>{col.header}</span>
                      </label>
                    ))}
                  </div>
                ))}
              </div>
            </div>

            {/* Live Preview */}
            <div className="exp-preview-wrap">
              <div className="exp-preview-bar">
                <span>
                  Preview · First {previewRows.length} of {targetTrades.length}{' '}
                  {targetTrades.length === 1 ? 'row' : 'rows'}
                </span>
                <span className="exp-filename" title={fileName}>{fileName}</span>
              </div>
              {activeColumns.length === 0 ? (
                <div className="exp-empty-preview">Select at least one column above to preview your export.</div>
              ) : previewRows.length === 0 ? (
                <div className="exp-empty-preview">No trades match the selected scope.</div>
              ) : (
                <div className="exp-table-scroll">
                  <table className="exp-table">
                    <thead>
                      <tr>
                        {activeColumns.map((col) => (
                          <th key={col.id} className={col.numeric ? 'num' : ''}>
                            {col.header}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {previewRows.map((trade, idx) => (
                        <tr key={trade.id ?? idx}>
                          {activeColumns.map((col) => {
                            const rawVal = col.accessor(trade, { userTagMap });
                            const display =
                              rawVal === '' || rawVal === null || rawVal === undefined
                                ? '—'
                                : String(rawVal);
                            return (
                              <td
                                key={col.id}
                                className={col.numeric ? 'num' : ''}
                                title={display}
                              >
                                {display}
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>

          <div className="exp-foot">
            <span className="exp-foot-meta">
              <FaShieldAlt size={12} style={{ color: 'var(--accent-2)' }} />
              <span>
                {format === 'csv'
                  ? 'RFC-4180 clean CSV · human-readable strategies & tags'
                  : 'Formatted Excel workbook · auto-sized columns'}
              </span>
            </span>

            <div className="exp-foot-actions">
              <button type="button" className="exp-btn" onClick={onClose}>
                Cancel
              </button>
              <button
                type="button"
                className="exp-btn-primary"
                disabled={targetTrades.length === 0 || activeColumns.length === 0}
                onClick={handleExport}
              >
                <FaDownload size={12} color="black" />
                <span style={{ color: 'black' }}>
                  Download {format === 'csv' ? 'CSV' : 'Excel'} ({targetTrades.length})
                </span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </Portal>
  );
}
  