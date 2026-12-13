import ExcelJS from 'exceljs';
import { getBehaviorTagMeta } from '@mavrix/shared';

const RESERVED_TRADE_FIELDS = new Set([
  'id', 'accountId', 'tradeId', 'strategyId', 'date', 'entryTime', 'exitTime', 'direction', 'symbol',
  'mae', 'mfe', 'slPoints', 'entryPrice', 'exitPrice', 'takeProfit', 'stopLoss',
  'pnl', 'quantity', 'commission', 'notes', 'behaviorTags', 'customTagIds', 'executionScore',
  'playbookChecks', 'dynamic', 'strategy', 'createdAt', 'updatedAt',
]);

export function buildExportColumns({ isBacktest = false, dynamicKeys = [], includeComputed = true } = {}) {
  const core = [
    {
      id: 'date',
      header: 'Date',
      group: 'Core',
      numeric: false,
      defaultSelected: true,
      accessor: (t) => t.date || '',
    },
    {
      id: 'entry',
      header: 'Entry Time',
      group: 'Core',
      numeric: false,
      defaultSelected: true,
      accessor: (t) => t.entry ?? t.entryTime ?? '',
    },
    {
      id: 'exit',
      header: 'Exit Time',
      group: 'Core',
      numeric: false,
      defaultSelected: true,
      accessor: (t) => t.exit ?? t.exitTime ?? '',
    },
    {
      id: 'dir',
      header: 'Direction',
      group: 'Core',
      numeric: false,
      defaultSelected: true,
      accessor: (t) => {
        const d = t.dir ?? t.direction ?? '';
        return d === '—' ? '' : d;
      },
    },
    {
      id: 'symbol',
      header: 'Symbol',
      group: 'Core',
      numeric: false,
      defaultSelected: true,
      accessor: (t) => (t.symbol && t.symbol !== '—' ? t.symbol : ''),
    },
    {
      id: 'strategy',
      header: 'Strategy',
      group: 'Core',
      numeric: false,
      defaultSelected: true,
      accessor: (t) => t.strategy?.name || '',
    },
    {
      id: 'quantity',
      header: 'Quantity',
      group: 'Core',
      numeric: true,
      defaultSelected: true,
      accessor: (t) => (t.quantity != null && Number.isFinite(Number(t.quantity)) ? Number(t.quantity) : ''),
    },
  ];

  const modeCols = isBacktest
    ? [
        {
          id: 'slPoints',
          header: 'SL (points)',
          group: 'Execution',
          numeric: true,
          defaultSelected: true,
          accessor: (t) => (t.slPoints != null && Number.isFinite(Number(t.slPoints)) ? Number(t.slPoints) : ''),
        },
        {
          id: 'mae',
          header: 'MAE',
          group: 'Execution',
          numeric: true,
          defaultSelected: true,
          accessor: (t) => (t.mae != null && Number.isFinite(Number(t.mae)) ? Number(t.mae) : ''),
        },
        {
          id: 'mfe',
          header: 'MFE',
          group: 'Execution',
          numeric: true,
          defaultSelected: true,
          accessor: (t) => (t.mfe != null && Number.isFinite(Number(t.mfe)) ? Number(t.mfe) : ''),
        },
      ]
    : [
        {
          id: 'entryPrice',
          header: 'Entry Price',
          group: 'Execution',
          numeric: true,
          defaultSelected: true,
          accessor: (t) => (t.entryPrice != null && Number.isFinite(Number(t.entryPrice)) ? Number(t.entryPrice) : ''),
        },
        {
          id: 'exitPrice',
          header: 'Exit Price',
          group: 'Execution',
          numeric: true,
          defaultSelected: true,
          accessor: (t) => (t.exitPrice != null && Number.isFinite(Number(t.exitPrice)) ? Number(t.exitPrice) : ''),
        },
        {
          id: 'stopLoss',
          header: 'Stop Loss',
          group: 'Execution',
          numeric: true,
          defaultSelected: true,
          accessor: (t) => (t.stopLoss != null && Number.isFinite(Number(t.stopLoss)) ? Number(t.stopLoss) : ''),
        },
        {
          id: 'takeProfit',
          header: 'Take Profit',
          group: 'Execution',
          numeric: true,
          defaultSelected: true,
          accessor: (t) => (t.takeProfit != null && Number.isFinite(Number(t.takeProfit)) ? Number(t.takeProfit) : ''),
        },
      ];

  const financialCols = [
    {
      id: 'pnl',
      header: 'P&L',
      group: 'Financial',
      numeric: true,
      defaultSelected: true,
      accessor: (t) => (t.pnl != null && Number.isFinite(Number(t.pnl)) ? Number(t.pnl) : 0),
    },
    {
      id: 'commission',
      header: 'Commission',
      group: 'Financial',
      numeric: true,
      defaultSelected: true,
      accessor: (t) => (t.commission != null && Number.isFinite(Number(t.commission)) ? Number(t.commission) : ''),
    },
  ];

  const computedCols = includeComputed
    ? [
        {
          id: 'netPnl',
          header: 'Net P&L',
          group: 'Computed',
          numeric: true,
          defaultSelected: true,
          accessor: (t) => {
            const pnl = Number(t.pnl) || 0;
            const comm = Number(t.commission) || 0;
            return +(pnl - comm).toFixed(4);
          },
        },
        {
          id: 'realizedR',
          header: 'Realized R',
          group: 'Computed',
          numeric: true,
          defaultSelected: true,
          accessor: (t) => (t.realizedR != null && Number.isFinite(Number(t.realizedR)) ? +Number(t.realizedR).toFixed(2) : ''),
        },
        {
          id: 'durationMinutes',
          header: 'Hold Duration (min)',
          group: 'Computed',
          numeric: true,
          defaultSelected: false,
          accessor: (t) => (t.durationMinutes != null && Number.isFinite(Number(t.durationMinutes)) ? Number(t.durationMinutes) : ''),
        },
      ]
    : [];

  const reviewCols = [
    {
      id: 'executionScore',
      header: 'Execution Score',
      group: 'Review',
      numeric: true,
      defaultSelected: true,
      accessor: (t) => (t.executionScore != null ? Number(t.executionScore) : ''),
    },
    {
      id: 'behaviorTags',
      header: 'Behavior Tags',
      group: 'Review',
      numeric: false,
      defaultSelected: true,
      accessor: (t) =>
        (Array.isArray(t.behaviorTags) ? t.behaviorTags : [])
          .map((id) => getBehaviorTagMeta(id)?.label || id)
          .join(', '),
    },
    {
      id: 'customTags',
      header: 'Custom Tags',
      group: 'Review',
      numeric: false,
      defaultSelected: true,
      accessor: (t, ctx) =>
        (Array.isArray(t.customTagIds) ? t.customTagIds : [])
          .map((id) => ctx?.userTagMap?.[id]?.name)
          .filter(Boolean)
          .join(', '),
    },
    {
      id: 'notes',
      header: 'Notes',
      group: 'Review',
      numeric: false,
      defaultSelected: true,
      accessor: (t) => (t.notes ? String(t.notes).trim() : ''),
    },
  ];

  const customCols = (dynamicKeys || [])
    .filter((k) => !RESERVED_TRADE_FIELDS.has(k))
    .map((key) => ({
      id: `dyn:${key}`,
      header: key,
      group: 'Custom Columns',
      numeric: false,
      defaultSelected: true,
      accessor: (t) => {
        const v = t.dynamic ? t.dynamic[key] : t[key];
        return v === undefined || v === null || v === '—' ? '' : v;
      },
    }));

  return [...core, ...modeCols, ...financialCols, ...computedCols, ...reviewCols, ...customCols];
}

export function sanitizeCsvCell(value, { formulaSafe = true, numeric = false } = {}) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : '';
  }

  let str = String(value);
  if (str === '') return '';

  // Keep numeric-looking strings in numeric columns unprefixed
  if (formulaSafe && !numeric && /^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }

  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function generateCleanCsv({
  trades,
  columns,
  userTagMap = {},
  includeBom = true,
  formulaSafe = true,
}) {
  const ctx = { userTagMap };
  const headerLine = columns
    .map((col) => sanitizeCsvCell(col.header, { formulaSafe, numeric: false }))
    .join(',');

  const lines = [headerLine];
  for (const trade of trades) {
    const line = columns
      .map((col) => {
        const val = col.accessor(trade, ctx);
        return sanitizeCsvCell(val, { formulaSafe, numeric: col.numeric });
      })
      .join(',');
    lines.push(line);
  }

  const csv = lines.join('\r\n');
  return includeBom ? `\uFEFF${csv}` : csv;
}

export function buildExportFileName({ account, scope = 'filtered', format = 'csv' }) {
  const date = new Date().toISOString().slice(0, 10);
  const safeName = (account?.name || 'trades')
    .replace(/[^a-z0-9-_]+/gi, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40) || 'trades';
  const ext = format === 'xlsx' ? 'xlsx' : 'csv';
  return `${safeName}-${scope}-${date}.${ext}`;
}

export async function exportTradesFile({
  trades,
  account,
  userTagMap = {},
  columns,
  format = 'csv',
  scope = 'filtered',
  includeBom = true,
  formulaSafe = true,
}) {
  const fileName = buildExportFileName({ account, scope, format });
  const ctx = { userTagMap };

  if (format === 'xlsx') {
    const headers = columns.map((c) => c.header);
    const dataRows = trades.map((trade) =>
      columns.map((col) => {
        const val = col.accessor(trade, ctx);
        if (val === '' || val === null || val === undefined) return '';
        if (col.numeric && typeof val === 'number') return val;
        let str = String(val);
        if (formulaSafe && !col.numeric && /^[=+\-@\t\r]/.test(str)) {
          str = `'${str}`;
        }
        return str;
      })
    );

    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Trades');
    ws.addRow(headers);
    for (const row of dataRows) {
      ws.addRow(row);
    }
    headers.forEach((h, colIdx) => {
      let maxLen = String(h).length;
      for (let r = 0; r < Math.min(dataRows.length, 200); r++) {
        const len = String(dataRows[r][colIdx] ?? '').length;
        if (len > maxLen) maxLen = len;
      }
      ws.getColumn(colIdx + 1).width = Math.min(48, Math.max(11, maxLen + 3));
    });

    const buffer = await wb.xlsx.writeBuffer();
    const blob = new Blob([buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = fileName;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    URL.revokeObjectURL(url);
    return { fileName, rowCount: trades.length, columnCount: columns.length };
  }

  const csvContent = generateCleanCsv({
    trades,
    columns,
    userTagMap,
    includeBom,
    formulaSafe,
  });

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);

  return { fileName, rowCount: trades.length, columnCount: columns.length };
}
