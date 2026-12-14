import ExcelJS from 'exceljs';
import {
  MAX_DROPDOWN_UNIQUES,
  generateTradeId,
  normalizeBehaviorTags,
  normalizeColumnConfigs,
  normalizeExecutionScore,
} from '@mavrix/shared';

export const MAX_IMPORT_FILE_BYTES = 10 * 1024 * 1024; // 10 MB
export const PRESETS_STORAGE_KEY = 'mavrix:import-presets:v1';
const UNSAFE_OBJECT_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export const RESERVED_TRADE_NAMES = new Set([
  'date', 'entryTime', 'exitTime', 'entryDateTime', 'exitDateTime',
  'direction', 'symbol', 'strategyId', 'strategyName', 'strategy',
  'mae', 'mfe', 'slPoints', 'sl',
  'entryPrice', 'exitPrice', 'takeProfit', 'stopLoss',
  'pnl', 'quantity', 'commission', 'notes',
  'behaviorTags', 'executionScore',
]);

export const DELIMITER_OPTIONS = [
  { id: 'auto', label: 'Auto-detect', char: null },
  { id: ',', label: 'Comma (,)', char: ',' },
  { id: ';', label: 'Semicolon (;)', char: ';' },
  { id: '\t', label: 'Tab (TSV)', char: '\t' },
  { id: '|', label: 'Pipe (|)', char: '|' },
];

export const DATE_FORMAT_OPTIONS = [
  { id: 'auto', label: 'Auto-detect' },
  { id: 'iso', label: 'YYYY-MM-DD' },
  { id: 'mdy', label: 'MM/DD/YYYY (US)' },
  { id: 'dmy', label: 'DD/MM/YYYY (EU/UK)' },
];

export const BROKER_PRESETS = [
  {
    id: 'auto',
    name: 'Auto-Detect Columns',
    description: 'Matches standard headers and common broker column names automatically.',
    dateFormat: 'auto',
    aliases: {},
  },
  {
    id: 'mavrix',
    name: 'MavRix Standard Template',
    description: 'Native MavRix CSV / Excel template columns.',
    dateFormat: 'iso',
    aliases: {
      date: ['date'],
      entryTime: ['entry time'],
      exitTime: ['exit time'],
      direction: ['direction'],
      symbol: ['symbol'],
      strategyName: ['strategy'],
      sl: ['sl', 'sl (points)', 'stop loss (points)'],
      mae: ['mae'],
      mfe: ['mfe'],
      entryPrice: ['entry price'],
      exitPrice: ['exit price'],
      stopLoss: ['stop loss'],
      takeProfit: ['take profit'],
      quantity: ['quantity', 'qty'],
      pnl: ['p&l', 'p&l (optional)', 'pnl'],
      commission: ['commission', 'commission (optional)'],
      executionScore: ['execution score', 'execution score (1-5)', 'discipline score'],
      behaviorTags: ['behavior tags', 'behavior tags (optional)', 'psychology tags', 'mistakes'],
      notes: ['notes'],
    },
  },
  {
    id: 'tradingview',
    name: 'TradingView',
    description: 'Strategy Tester List of Trades & Paper Trading exports.',
    dateFormat: 'auto',
    aliases: {
      symbol: ['symbol', 'ticker'],
      direction: ['type', 'side', 'direction'],
      entryDateTime: ['date/time', 'entry time', 'open time'],
      exitDateTime: ['exit time', 'close time'],
      entryPrice: ['entry price', 'price', 'fill price'],
      exitPrice: ['exit price'],
      quantity: ['contracts', 'qty', 'quantity', 'shares', 'size'],
      pnl: ['profit usd', 'profit', 'net p&l', 'p&l', 'net profit'],
      commission: ['commission', 'comm'],
      notes: ['signal', 'comment', 'notes'],
    },
  },
  {
    id: 'mt45',
    name: 'MetaTrader 4 / 5',
    description: 'MT4 & MT5 Account History CSV/XLSX statements.',
    dateFormat: 'auto',
    aliases: {
      symbol: ['symbol', 'item'],
      direction: ['type', 'direction'],
      quantity: ['volume', 'lots', 'size'],
      entryDateTime: ['time', 'open time', 'open date'],
      exitDateTime: ['close time', 'exit time'],
      entryPrice: ['price', 'open price'],
      exitPrice: ['close price', 'exit price'],
      stopLoss: ['s / l', 'sl', 'stop loss'],
      takeProfit: ['t / p', 'tp', 'take profit'],
      commission: ['commission'],
      pnl: ['profit', 'net profit'],
      notes: ['comment'],
    },
  },
  {
    id: 'ninjatrader',
    name: 'NinjaTrader 8',
    description: 'Trade Performance tab exports with MAE/MFE support.',
    dateFormat: 'mdy',
    aliases: {
      symbol: ['instrument', 'symbol'],
      direction: ['market pos.', 'market pos', 'side'],
      quantity: ['qty', 'quantity'],
      entryDateTime: ['entry time'],
      exitDateTime: ['exit time'],
      entryPrice: ['entry price'],
      exitPrice: ['exit price'],
      pnl: ['profit', 'net profit'],
      commission: ['commission'],
      strategyName: ['strategy', 'entry name'],
      mae: ['mae'],
      mfe: ['mfe'],
      notes: ['exit name', 'notes'],
    },
  },
  {
    id: 'tradovate',
    name: 'Tradovate',
    description: 'Tradovate Performance & Paired Orders CSV exports.',
    dateFormat: 'mdy',
    aliases: {
      symbol: ['symbol', 'contract', 'product'],
      direction: ['b/s', 'buy/sell', 'side'],
      quantity: ['qty', 'quantity'],
      entryDateTime: ['bought timestamp', 'fill time', 'entry time'],
      exitDateTime: ['sold timestamp', 'exit time'],
      entryPrice: ['buy price', 'avg price', 'entry price'],
      exitPrice: ['sell price', 'exit price'],
      pnl: ['pnl', 'p&l', 'gross pnl', 'net pnl'],
      commission: ['fees', 'commission'],
    },
  },
  {
    id: 'thinkorswim',
    name: 'ThinkorSwim',
    description: 'Account Statement trade history exports.',
    dateFormat: 'mdy',
    aliases: {
      entryDateTime: ['exec time', 'time'],
      direction: ['side', 'pos effect'],
      quantity: ['qty', 'quantity'],
      symbol: ['symbol'],
      entryPrice: ['price', 'net price'],
      pnl: ['net p/l', 'p/l', 'profit'],
      commission: ['commissions & fees', 'commission', 'fees'],
    },
  },
  {
    id: 'ibkr',
    name: 'Interactive Brokers',
    description: 'Flex Query & Activity Statement trade exports.',
    dateFormat: 'auto',
    aliases: {
      symbol: ['symbol', 'underlying symbol'],
      entryDateTime: ['date/time', 'trade date', 'datetime'],
      quantity: ['quantity', 'qty'],
      entryPrice: ['t. price', 'trade price', 'price'],
      exitPrice: ['c. price', 'close price'],
      pnl: ['realized p/l', 'realized p&l', 'mtm p/l'],
      commission: ['comm/fee', 'commission', 'ibcommission'],
      direction: ['buy/sell', 'side'],
    },
  },
  {
    id: 'rithmic',
    name: 'Rithmic / Quantower',
    description: 'R Trader Pro & Quantower execution performance CSV exports.',
    dateFormat: 'auto',
    aliases: {
      symbol: ['symbol', 'contract', 'instrument'],
      direction: ['side', 'buy/sell', 'direction', 'bs'],
      quantity: ['qty', 'filled qty', 'volume', 'quantity'],
      entryDateTime: ['entry time', 'open time', 'fill time', 'time'],
      exitDateTime: ['exit time', 'close time'],
      entryPrice: ['entry price', 'avg fill price', 'open price', 'price'],
      exitPrice: ['exit price', 'close price'],
      pnl: ['gross p&l', 'realized pnl', 'net p&l', 'pnl', 'profit'],
      commission: ['commission', 'fees', 'exchange fee'],
    },
  },
  {
    id: 'schwab',
    name: 'Charles Schwab',
    description: 'Schwab & StreetSmart realized gain/loss and transaction CSV exports.',
    dateFormat: 'mdy',
    aliases: {
      symbol: ['symbol'],
      direction: ['action', 'side'],
      quantity: ['quantity', 'qty'],
      date: ['date', 'trade date', 'closed date'],
      entryPrice: ['price', 'cost per share', 'open price'],
      exitPrice: ['proceeds per share', 'close price'],
      pnl: ['gain/loss ($)', 'realized gain/loss', 'gain/loss', 'amount'],
      commission: ['fees & comm', 'commission', 'fees'],
      notes: ['description'],
    },
  },
  {
    id: 'coinbase',
    name: 'Coinbase',
    description: 'Coinbase Advanced Trade / Pro fills & statement CSV exports.',
    dateFormat: 'auto',
    aliases: {
      symbol: ['product', 'market', 'asset', 'symbol'],
      direction: ['side', 'transaction type', 'type'],
      quantity: ['size', 'quantity transacted', 'amount', 'qty'],
      entryDateTime: ['created at', 'timestamp', 'time'],
      entryPrice: ['price', 'spot price at transaction', 'fill price'],
      pnl: ['total', 'realized pnl', 'pnl'],
      commission: ['fee', 'fees and/or spread'],
    },
  },
  {
    id: 'binance',
    name: 'Binance',
    description: 'Binance Futures & Spot trade history CSV/XLSX exports.',
    dateFormat: 'auto',
    aliases: {
      symbol: ['symbol', 'market', 'pair'],
      direction: ['side', 'direction'],
      quantity: ['executed', 'qty', 'amount', 'quantity'],
      entryDateTime: ['date(utc)', 'time', 'create time'],
      entryPrice: ['price', 'avgprice', 'entry price'],
      pnl: ['realized profit', 'realized pnl', 'pnl'],
      commission: ['fee', 'commission'],
    },
  },
];

const GENERAL_SYNONYMS = {
  date: ['date', 'trade date', 'session date', 'trading day'],
  entryTime: ['entry time', 'open time', 'start time', 'time in', 'entry_time'],
  exitTime: ['exit time', 'close time', 'end time', 'time out', 'exit_time'],
  entryDateTime: ['entry datetime', 'open datetime', 'date/time', 'timestamp', 'exec time', 'bought timestamp', 'filled time'],
  exitDateTime: ['exit datetime', 'close datetime', 'sold timestamp'],
  direction: ['direction', 'dir', 'side', 'type', 'b/s', 'buy/sell', 'market pos.', 'market pos', 'action'],
  symbol: ['symbol', 'ticker', 'instrument', 'contract', 'asset', 'pair', 'underlying symbol'],
  strategyName: ['strategy', 'setup', 'playbook', 'system', 'model'],
  quantity: ['quantity', 'qty', 'contracts', 'size', 'volume', 'lots', 'shares', 'units'],
  entryPrice: ['entry price', 'open price', 'buy price', 'avg entry', 'price in', 't. price'],
  exitPrice: ['exit price', 'close price', 'sell price', 'avg exit', 'price out', 'c. price'],
  stopLoss: ['stop loss', 'sl price', 's / l', 'stop'],
  takeProfit: ['take profit', 'tp price', 't / p', 'target'],
  sl: ['sl', 'sl (points)', 'stop loss (points)', 'sl points', 'risk points'],
  mae: ['mae', 'max adverse excursion'],
  mfe: ['mfe', 'max favorable excursion'],
  pnl: ['p&l', 'pnl', 'p&l (optional)', 'profit', 'net p&l', 'net pnl', 'net profit', 'realized p/l', 'realized p&l', 'gross pnl', 'profit usd'],
  commission: ['commission', 'commission (optional)', 'comm', 'fees', 'comm/fee', 'commissions & fees', 'fee'],
  executionScore: ['execution score', 'execution score (1-5)', 'discipline score', 'score', 'rating'],
  behaviorTags: ['behavior tags', 'behavior tags (optional)', 'psychology tags', 'mistakes', 'tags'],
  notes: ['notes', 'comment', 'comments', 'journal', 'memo', 'remark'],
};

export function getTargetFields(isBacktest) {
  const commonStart = [
    { key: 'date', label: 'Date', group: 'required', hint: 'YYYY-MM-DD' },
    { key: 'entryTime', label: 'Entry Time', group: 'required', hint: 'HH:MM' },
    { key: 'exitTime', label: 'Exit Time', group: 'required', hint: 'HH:MM' },
    { key: 'entryDateTime', label: 'Entry Date + Time (Auto-split)', group: 'optional', hint: 'Splits Date & Entry Time' },
    { key: 'exitDateTime', label: 'Exit Date + Time (Auto-split)', group: 'optional', hint: 'Extracts Exit Time' },
    { key: 'direction', label: 'Direction', group: 'required', hint: 'Long / Short' },
    { key: 'symbol', label: 'Symbol', group: 'required', hint: 'e.g. NQ, ES, EURUSD' },
    { key: 'quantity', label: 'Quantity', group: 'required', hint: 'Contracts / lots / shares' },
  ];

  const modeFields = isBacktest
    ? [
        { key: 'mae', label: 'MAE', group: 'required', hint: 'Points >= 0' },
        { key: 'mfe', label: 'MFE', group: 'required', hint: 'Points >= 0' },
        { key: 'sl', label: 'SL (points)', group: 'required', hint: 'Points > 0' },
        { key: 'pnl', label: 'P&L', group: 'optional', hint: 'Optional in Backtest' },
      ]
    : [
        { key: 'entryPrice', label: 'Entry Price', group: 'required', hint: 'Numeric fill price' },
        { key: 'exitPrice', label: 'Exit Price', group: 'required', hint: 'Numeric exit price' },
        { key: 'pnl', label: 'P&L', group: 'required', hint: 'Realized profit/loss' },
        { key: 'stopLoss', label: 'Stop Loss', group: 'optional', hint: 'Price level' },
        { key: 'takeProfit', label: 'Take Profit', group: 'optional', hint: 'Price level' },
      ];

  const commonEnd = [
    { key: 'strategyName', label: 'Strategy', group: 'optional', hint: 'Matched by strategy name' },
    { key: 'commission', label: 'Commission', group: 'optional', hint: 'Fees >= 0' },
    { key: 'executionScore', label: 'Execution Score (1-5)', group: 'optional', hint: 'Integer 1 to 5' },
    { key: 'behaviorTags', label: 'Behavior Tags', group: 'optional', hint: 'Comma-separated labels' },
    { key: 'notes', label: 'Notes', group: 'optional', hint: 'Trade notes' },
  ];

  return [...commonStart, ...modeFields, ...commonEnd];
}

export function detectDelimiter(text) {
  const sample = String(text || '')
    .replace(/^\uFEFF/, '')
    .split(/\r\n|\n|\r/)
    .filter((l) => l.trim().length > 0)
    .slice(0, 12);

  if (sample.length === 0) return ',';
  const candidates = [',', ';', '\t', '|'];
  let bestDelim = ',';
  let bestScore = -1;

  for (const d of candidates) {
    const counts = sample.map((line) => {
      let inQuotes = false;
      let count = 0;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (ch === '"') {
          if (inQuotes && line[i + 1] === '"') i++;
          else inQuotes = !inQuotes;
        } else if (!inQuotes && ch === d) {
          count++;
        }
      }
      return count;
    });

    const first = counts[0];
    if (first === 0) continue;
    const consistent = counts.filter((c) => c === first).length;
    const score = consistent * 100 + first;
    if (score > bestScore) {
      bestScore = score;
      bestDelim = d;
    }
  }

  return bestDelim;
}

export function parseDelimitedText(text, delimiter) {
  const clean = String(text || '').replace(/^\uFEFF/, '');
  const delim = delimiter || detectDelimiter(clean);
  const rows = [];
  let row = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    const next = clean[i + 1];

    if (inQuotes) {
      if (ch === '"') {
        if (next === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === delim) {
      row.push(cell);
      cell = '';
    } else if (ch === '\r') {
      if (next === '\n') i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else if (ch === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }

  const nonEmptyRows = rows.filter((r) => r.some((v) => String(v).trim() !== ''));
  if (nonEmptyRows.length === 0) {
    return { headers: [], rows: [], delimiter: delim };
  }

  const rawHeaders = nonEmptyRows[0];
  const seen = new Map();
  const headers = [];
  const headerIndices = [];
  rawHeaders.forEach((h, idx) => {
    const rawBase = String(h || '').trim() || `Column ${idx + 1}`;
    const base = UNSAFE_OBJECT_KEYS.has(rawBase) ? `Column_${rawBase}` : rawBase;
    const count = (seen.get(base) || 0) + 1;
    seen.set(base, count);
    headers.push(count === 1 ? base : `${base} (${count})`);
    headerIndices.push(idx);
  });

  const dataRows = nonEmptyRows.slice(1).map((r) => {
    const obj = {};
    headers.forEach((h, i) => {
      const idx = headerIndices[i];
      obj[h] = r[idx] !== undefined ? r[idx] : '';
    });
    return obj;
  });

  return { headers, rows: dataRows, delimiter: delim };
}

function unwrapExcelCell(value) {
  if (value === null || value === undefined) return '';
  if (value instanceof Date) return value;
  if (typeof value === 'object') {
    if ('result' in value) return unwrapExcelCell(value.result);
    if (Array.isArray(value.richText)) {
      return value.richText.map((part) => (part && typeof part.text === 'string' ? part.text : '')).join('');
    }
    if (typeof value.text === 'string') return value.text;
    if (typeof value.hyperlink === 'string') return value.hyperlink;
    if (value.error) return '';
    return String(value);
  }
  return value;
}

export function parseMtHtmlStatement(htmlText) {
  if (typeof DOMParser === 'undefined') {
    throw new Error('HTML statement parsing requires a browser DOM parser.');
  }
  const doc = new DOMParser().parseFromString(String(htmlText || ''), 'text/html');
  const tables = [...doc.querySelectorAll('table')];
  if (tables.length === 0) {
    throw new Error('No trade tables found in this HTML statement.');
  }

  let bestHeaders = [];
  let bestRows = [];

  for (const table of tables) {
    const trList = [...table.querySelectorAll('tr')];
    if (trList.length < 2) continue;

    let headerRowIdx = -1;
    let rawHeaders = [];
    for (let i = 0; i < trList.length; i++) {
      const cells = [...trList[i].querySelectorAll('th, td')].map((c) =>
        String(c.textContent || '').replace(/\s+/g, ' ').trim()
      );
      if (cells.length < 5) continue;
      const joined = cells.join(' ').toLowerCase();
      const hasSymbol = joined.includes('symbol') || joined.includes('item');
      const hasType = joined.includes('type');
      const hasProfit = joined.includes('profit') || joined.includes('pnl');
      if (hasSymbol && (hasType || hasProfit)) {
        headerRowIdx = i;
        rawHeaders = cells;
        break;
      }
    }

    if (headerRowIdx === -1) continue;

    // MT4/MT5 statements repeat "Time" and "Price" for open & close columns
    let timeCount = 0;
    let priceCount = 0;
    const seen = new Map();
    const headers = rawHeaders.map((raw, idx) => {
      let base = raw || `Column ${idx + 1}`;
      const lower = base.toLowerCase();
      if (lower === 'time') {
        timeCount += 1;
        base = timeCount === 1 ? 'Open Time' : timeCount === 2 ? 'Close Time' : `Time (${timeCount})`;
      } else if (lower === 'price') {
        priceCount += 1;
        base = priceCount === 1 ? 'Open Price' : priceCount === 2 ? 'Close Price' : `Price (${priceCount})`;
      }
      if (UNSAFE_OBJECT_KEYS.has(base)) base = `Column_${base}`;
      const cnt = (seen.get(base) || 0) + 1;
      seen.set(base, cnt);
      return cnt === 1 ? base : `${base} (${cnt})`;
    });

    const parsedRows = [];
    for (let r = headerRowIdx + 1; r < trList.length; r++) {
      const cells = [...trList[r].querySelectorAll('td, th')].map((c) =>
        String(c.textContent || '').replace(/\s+/g, ' ').trim()
      );
      if (cells.length < Math.min(5, headers.length)) continue;
      const firstLower = String(cells[0] || '').toLowerCase();
      if (
        firstLower.includes('open positions') ||
        firstLower.includes('working orders') ||
        firstLower.includes('summary') ||
        firstLower.includes('total') ||
        firstLower.includes('closed transactions')
      ) {
        if (parsedRows.length > 0 && (firstLower.includes('open positions') || firstLower.includes('summary'))) {
          break;
        }
        continue;
      }

      const obj = {};
      headers.forEach((h, i) => {
        obj[h] = cells[i] ?? '';
      });

      const typeVal = String(obj.Type || obj.type || obj.Direction || '').toLowerCase();
      if (typeVal === 'balance' || typeVal === 'credit' || typeVal === 'deposit' || typeVal === 'withdrawal') {
        continue;
      }
      const symVal = String(obj.Symbol || obj.Item || '').trim();
      if (!symVal && !typeVal) continue;

      parsedRows.push(obj);
    }

    if (parsedRows.length > bestRows.length) {
      bestHeaders = headers;
      bestRows = parsedRows;
    }
  }

  return { headers: bestHeaders, rows: bestRows };
}

export async function parseSourceFile(file, { delimiter = 'auto', sheetName = null } = {}) {
  if (!file) throw new Error('No file selected.');
  if (typeof file.size === 'number' && file.size > MAX_IMPORT_FILE_BYTES) {
    throw new Error('File exceeds the 10 MB import size limit.');
  }

  const name = file.name || '';
  if (/\.(xls|ods)$/i.test(name)) {
    throw new Error('Legacy .xls and .ods formats are not supported. Please save as .xlsx or .csv.');
  }

  const isHtml = /\.(html|htm)$/i.test(name);
  const isExcel = /\.(xlsx|xlsm)$/i.test(name);
  const isDelimited = /\.(csv|tsv|txt)$/i.test(name);

  if (!isExcel && !isDelimited && !isHtml) {
    throw new Error('Unsupported file format. Choose .csv, .tsv, .txt, .xlsx, or .html/.htm statement.');
  }

  if (isHtml) {
    const html = await file.text();
    const { headers, rows } = parseMtHtmlStatement(html);
    if (headers.length === 0 || rows.length === 0) {
      throw new Error('No closed trades found in this HTML statement.');
    }
    return {
      kind: 'html',
      fileName: name,
      detectedDelimiter: null,
      sheetNames: [],
      activeSheet: null,
      headers,
      rows,
    };
  }

  if (isDelimited) {
    const text = await file.text();
    const resolvedDelim = delimiter === 'auto' ? detectDelimiter(text) : delimiter;
    const { headers, rows } = parseDelimitedText(text, resolvedDelim);
    if (headers.length === 0 || rows.length === 0) {
      throw new Error('The file contains no data rows.');
    }
    return {
      kind: 'delimited',
      fileName: name,
      detectedDelimiter: resolvedDelim,
      sheetNames: [],
      activeSheet: null,
      headers,
      rows,
    };
  }

  const buf = await file.arrayBuffer();
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf);
  const sheetNames = (wb.worksheets || []).map((w) => w.name).filter(Boolean);
  if (sheetNames.length === 0) {
    throw new Error('The workbook has no sheets.');
  }
  const activeSheet = sheetName && sheetNames.includes(sheetName) ? sheetName : sheetNames[0];
  const ws = wb.getWorksheet(activeSheet);
  if (!ws) {
    throw new Error(`Sheet "${activeSheet}" is empty.`);
  }

  let headerCols = null;
  const rawRows = [];

  ws.eachRow({ includeEmpty: false }, (row) => {
    const rawValues = Array.isArray(row.values) ? row.values : [];
    const maxCol = Math.max(0, rawValues.length - 1);
    const cells = [];
    let hasValue = false;
    for (let c = 1; c <= maxCol; c++) {
      const val = unwrapExcelCell(rawValues[c]);
      cells.push(val);
      if (val !== '' && val !== null && val !== undefined && String(val).trim() !== '') {
        hasValue = true;
      }
    }
    if (!hasValue) return;

    if (!headerCols) {
      const seen = new Map();
      headerCols = cells.map((h, idx) => {
        const rawBase = String(h || '').trim() || `Column ${idx + 1}`;
        const base = UNSAFE_OBJECT_KEYS.has(rawBase) ? `Column_${rawBase}` : rawBase;
        const count = (seen.get(base) || 0) + 1;
        seen.set(base, count);
        return count === 1 ? base : `${base} (${count})`;
      });
      return;
    }

    const obj = {};
    headerCols.forEach((h, idx) => {
      obj[h] = cells[idx] !== undefined ? cells[idx] : '';
    });
    rawRows.push(obj);
  });

  if (!headerCols || rawRows.length === 0) {
    throw new Error(`Sheet "${activeSheet}" is empty.`);
  }

  const headers = headerCols.filter((h) => {
    if (h !== 'Custom Columns') return true;
    return rawRows.some((r) => {
      const v = r[h];
      return v !== '' && v !== null && v !== undefined;
    });
  });

  const rows = rawRows.map((r) => {
    const obj = {};
    headers.forEach((h) => {
      obj[h] = r[h] !== undefined ? r[h] : '';
    });
    return obj;
  });

  return {
    kind: 'excel',
    fileName: name,
    detectedDelimiter: null,
    sheetNames,
    activeSheet,
    headers,
    rows,
  };
}

function cleanHeaderKey(h) {
  return String(h || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

export function detectBestPreset(headers) {
  const lower = new Set(headers.map(cleanHeaderKey));
  if (lower.has('market pos.') || lower.has('market pos')) return 'ninjatrader';
  if (lower.has('bought timestamp') || lower.has('sold timestamp')) return 'tradovate';
  if (lower.has('s / l') || lower.has('t / p') || lower.has('open time')) return 'mt45';
  if (lower.has('exec time') && lower.has('net p/l')) return 'thinkorswim';
  if (lower.has('t. price') || lower.has('realized p/l')) return 'ibkr';
  if (lower.has('filled qty') || (lower.has('gross p&l') && lower.has('exchange fee'))) return 'rithmic';
  if (lower.has('fees & comm') || lower.has('gain/loss ($)')) return 'schwab';
  if (lower.has('quantity transacted') || lower.has('fees and/or spread')) return 'coinbase';
  if (lower.has('date(utc)') || lower.has('realized profit')) return 'binance';
  if (lower.has('sl (points)') || lower.has('execution score (1-5)')) return 'mavrix';
  if (lower.has('contracts') && lower.has('profit usd')) return 'tradingview';
  return 'auto';
}

export function suggestColumnMapping(headers, sampleRows, isBacktest, presetId = 'auto') {
  const preset = BROKER_PRESETS.find((p) => p.id === presetId) || BROKER_PRESETS[0];
  const validTargets = new Set(getTargetFields(isBacktest).map((f) => f.key));
  const fieldMap = {};
  const customColumnNames = {};
  const usedTargets = new Set();

  const tryAssign = (header, candidates) => {
    for (const target of candidates) {
      if (!validTargets.has(target)) continue;
      if (usedTargets.has(target)) continue;
      usedTargets.add(target);
      fieldMap[header] = target;
      return true;
    }
    return false;
  };

  for (const h of headers) {
    const key = cleanHeaderKey(h);
    if (!key) {
      fieldMap[h] = '__ignore__';
      continue;
    }

    if (key === 'custom columns') {
      const hasVal = sampleRows.some((r) => r[h] !== '' && r[h] != null);
      if (!hasVal) {
        fieldMap[h] = '__ignore__';
        continue;
      }
    }

    let matched = false;
    if (preset.aliases && Object.keys(preset.aliases).length > 0) {
      const candidates = [];
      for (const [target, list] of Object.entries(preset.aliases)) {
        if (list.includes(key)) candidates.push(target);
      }
      matched = tryAssign(h, candidates);
    }

    if (!matched) {
      const candidates = [];
      for (const [target, list] of Object.entries(GENERAL_SYNONYMS)) {
        if (list.includes(key)) candidates.push(target);
      }
      matched = tryAssign(h, candidates);
    }

    if (!matched) {
      const hasAnyData = sampleRows.some((r) => r[h] !== '' && r[h] != null);
      if (!hasAnyData) {
        fieldMap[h] = '__ignore__';
      } else {
        fieldMap[h] = '__custom__';
        customColumnNames[h] = h;
      }
    }
  }

  // Upgrade entryTime/exitTime to entryDateTime/exitDateTime when no date column is mapped
  // and sample values contain a date + time together.
  if (!usedTargets.has('date') && !usedTargets.has('entryDateTime')) {
    const entryHeader = headers.find((h) => fieldMap[h] === 'entryTime');
    if (entryHeader) {
      const sample = sampleRows.map((r) => String(r[entryHeader] ?? '')).find((v) => v.trim());
      if (sample && (/^\d{4}[-/.]\d{1,2}[-/.]\d{1,2}/.test(sample) || /^\d{1,2}[-/]\d{1,2}[-/]\d{2,4}/.test(sample))) {
        fieldMap[entryHeader] = 'entryDateTime';
      }
    }
  }

  return { fieldMap, customColumnNames };
}

export function normalizeDateValue(value, dateFormat = 'auto') {
  if (value === null || value === undefined || value === '') return '';

  if (typeof value === 'number' && Number.isFinite(value) && value > 0 && value < 2958466) {
    const serial = Math.floor(value);
    const adjusted = serial < 60 ? serial + 1 : serial;
    const d = new Date(Date.UTC(1899, 11, 30) + adjusted * 86_400_000);
    if (!Number.isNaN(d.getTime())) {
      return d.toISOString().slice(0, 10);
    }
  }

  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString().slice(0, 10);
  }

  const raw = String(value).trim();
  if (!raw) return '';

  // ISO / dot-separated (MT4/5 YYYY.MM.DD)
  const ymd = raw.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (ymd) {
    const [, y, m, d] = ymd;
    return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  }

  // Slash or dash numeric: MM/DD/YYYY or DD/MM/YYYY
  const dmyOrMdy = raw.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})/);
  if (dmyOrMdy) {
    const p1 = Number(dmyOrMdy[1]);
    const p2 = Number(dmyOrMdy[2]);
    let y = Number(dmyOrMdy[3]);
    if (y < 100) y += y >= 70 ? 1900 : 2000;

    let month;
    let day;
    if (dateFormat === 'dmy') {
      day = p1;
      month = p2;
    } else if (dateFormat === 'mdy') {
      month = p1;
      day = p2;
    } else {
      if (p1 > 12) {
        day = p1;
        month = p2;
      } else if (p2 > 12) {
        month = p1;
        day = p2;
      } else {
        month = p1;
        day = p2;
      }
    }

    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${String(y).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }

  const parsed = new Date(raw);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toISOString().slice(0, 10);
  }

  return '';
}

export function normalizeTimeValue(value) {
  if (value === null || value === undefined || value === '') return '';

  if (typeof value === 'number' && Number.isFinite(value)) {
    const frac = value >= 1 ? value % 1 : value;
    const totalMinutes = Math.round(frac * 24 * 60) % (24 * 60);
    const h = Math.floor(totalMinutes / 60);
    const m = totalMinutes % 60;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }

  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return `${String(value.getHours()).padStart(2, '0')}:${String(value.getMinutes()).padStart(2, '0')}`;
  }

  const raw = String(value).trim();
  if (!raw) return '';

  // Match HH:MM(:SS)? with optional AM/PM anywhere after date or standalone
  const ampmMatch = raw.match(/(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)\b/i);
  if (ampmMatch) {
    let h = Number(ampmMatch[1]);
    const m = Number(ampmMatch[2]);
    const meridiem = ampmMatch[3].toUpperCase();
    if (meridiem === 'PM' && h < 12) h += 12;
    if (meridiem === 'AM' && h === 12) h = 0;
    if (h >= 0 && h <= 23 && m >= 0 && m <= 59) {
      return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
    }
  }

  const h24Match = raw.match(/(?:^|[\sT])(\d{1,2}):(\d{2})(?::\d{2})?/);
  if (h24Match) {
    const h = Number(h24Match[1]);
    const m = Number(h24Match[2]);
    if (h >= 0 && h <= 23 && m >= 0 && m <= 59) {
      return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
    }
  }

  return '';
}

export function normalizeDirectionValue(value) {
  if (value === null || value === undefined) return '';
  const s = String(value).trim().toLowerCase();
  if (!s) return '';
  if (['long', 'buy', 'b', 'bot', 'bull', 'call', '+1', '1', 'entry long', 'buy to open'].includes(s)) {
    return 'Long';
  }
  if (['short', 'sell', 's', 'sld', 'bear', 'put', '-1', 'entry short', 'sell to open'].includes(s)) {
    return 'Short';
  }
  if (s.includes('long') || s.startsWith('buy')) return 'Long';
  if (s.includes('short') || s.startsWith('sell')) return 'Short';
  return '';
}

export function normalizeNumericValue(value) {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;

  let s = String(value).trim();
  if (!s || s === '—' || s === '-') return null;

  let negative = false;
  if (/^\(.*\)$/.test(s)) {
    negative = true;
    s = s.slice(1, -1);
  }
  s = s.replace(/[$€£₹,\s]/g, '');
  if (!/^[+-]?\d*(\.\d+)?$/.test(s)) return null;
  const n = Number(s);
  if (!Number.isFinite(n)) return null;
  return negative ? -Math.abs(n) : n;
}

function isNumericCustom(v) {
  if (v === '' || v === null || v === undefined) return true;
  if (typeof v === 'number') return Number.isFinite(v);
  const t = String(v).trim();
  if (t === '') return true;
  return /^-?\d+(\.\d+)?$/.test(t);
}

export function normalizeAndValidateRows({
  rows,
  headers,
  fieldMap,
  customColumnNames = {},
  dateFormat = 'auto',
  account,
  existingTrades = [],
  strategies = [],
  rowOverrides = {},
  skippedRowIndices = new Set(),
  skipDuplicates = true,
  batchDefaults = {},
}) {
  const isBacktest = account?.type === 'Backtest';
  const strategyByName = new Map();
  for (const s of strategies) {
    strategyByName.set(String(s.name).trim().toLowerCase(), s.id);
  }

  const existingIds = new Set((existingTrades || []).map((t) => t.tradeId).filter(Boolean));
  const seenBatchIds = new Set();

  const customHeaders = headers.filter((h) => fieldMap[h] === '__custom__');
  const resolvedCustomMap = {};
  for (const h of customHeaders) {
    const clean = String(customColumnNames[h] || h).trim() || h;
    if (!RESERVED_TRADE_NAMES.has(clean)) {
      resolvedCustomMap[h] = clean;
    }
  }

  const previewRows = [];

  rows.forEach((rawRow, idx) => {
    const rowNum = idx + 2;
    const base = {};
    const customValues = {};

    for (const h of headers) {
      const target = fieldMap[h];
      if (!target || target === '__ignore__') continue;
      const val = rawRow[h];

      if (target === '__custom__') {
        const colName = resolvedCustomMap[h];
        if (colName) customValues[colName] = val == null ? '' : String(val);
        continue;
      }

      if (target === 'entryDateTime') {
        if (!base.date) base.date = normalizeDateValue(val, dateFormat);
        if (!base.entryTime) base.entryTime = normalizeTimeValue(val);
      } else if (target === 'exitDateTime') {
        if (!base.exitTime) base.exitTime = normalizeTimeValue(val);
        if (!base.date) base.date = normalizeDateValue(val, dateFormat);
      } else if (target === 'date') {
        base.date = normalizeDateValue(val, dateFormat);
      } else if (target === 'entryTime' || target === 'exitTime') {
        base[target] = normalizeTimeValue(val);
      } else {
        base[target] = val;
      }
    }

    // Apply row overrides from inline editor
    const override = rowOverrides[idx] || {};
    const merged = { ...base, ...override };

    const date = /^\d{4}-\d{2}-\d{2}$/.test(String(merged.date || ''))
      ? String(merged.date)
      : normalizeDateValue(merged.date, dateFormat);
    const entryTime = /^\d{2}:\d{2}$/.test(String(merged.entryTime || ''))
      ? String(merged.entryTime)
      : normalizeTimeValue(merged.entryTime);
    const exitTime = /^\d{2}:\d{2}$/.test(String(merged.exitTime || ''))
      ? String(merged.exitTime)
      : normalizeTimeValue(merged.exitTime);

    const direction = merged.direction === 'Long' || merged.direction === 'Short'
      ? merged.direction
      : normalizeDirectionValue(merged.direction);

    const symbolRaw = String(merged.symbol ?? '').trim() || String(batchDefaults.symbol ?? '').trim();
    const symbol = symbolRaw ? symbolRaw.toUpperCase() : '';

    const rawQty = normalizeNumericValue(merged.quantity);
    const defaultQty = normalizeNumericValue(batchDefaults.quantity);
    const quantity = rawQty != null && rawQty > 0
      ? rawQty
      : defaultQty != null && defaultQty > 0
        ? defaultQty
        : null;

    let strategyId = merged.strategyId ?? null;
    if (!strategyId && merged.strategyName) {
      strategyId = strategyByName.get(String(merged.strategyName).trim().toLowerCase()) || null;
    }
    if (!strategyId && batchDefaults.strategyId) {
      strategyId = batchDefaults.strategyId;
    }

    const commissionNum = normalizeNumericValue(merged.commission);
    const commission = commissionNum != null && commissionNum >= 0 ? commissionNum : null;

    const notes = merged.notes != null ? String(merged.notes).trim() : '';
    const behaviorTags = normalizeBehaviorTags(merged.behaviorTags);
    const executionScore = normalizeExecutionScore(merged.executionScore);

    const normalized = {
      date,
      entryTime,
      exitTime,
      direction,
      symbol,
      strategyId,
      quantity,
      commission,
      notes,
      behaviorTags,
      executionScore,
      ...customValues,
    };

    const rowErrors = [];
    if (!date) rowErrors.push('Missing or invalid Date');
    if (!entryTime) rowErrors.push('Missing or invalid Entry Time');
    if (!exitTime) rowErrors.push('Missing or invalid Exit Time');
    if (!direction) rowErrors.push('Direction must be Long or Short');
    if (!symbol) rowErrors.push('Missing Symbol');
    if (quantity === null) rowErrors.push('Quantity must be > 0');

    if (isBacktest) {
      const mae = normalizeNumericValue(merged.mae);
      const mfe = normalizeNumericValue(merged.mfe);
      const slRaw = normalizeNumericValue(merged.slPoints ?? merged.sl);
      const pnlNum = normalizeNumericValue(merged.pnl);

      normalized.mae = mae != null && mae >= 0 ? mae : null;
      normalized.mfe = mfe != null && mfe >= 0 ? mfe : null;
      normalized.slPoints = slRaw != null && slRaw > 0 ? +slRaw.toFixed(4) : null;
      normalized.pnl = pnlNum != null ? pnlNum : 0;

      if (normalized.mae === null) rowErrors.push('Missing or invalid MAE');
      if (normalized.mfe === null) rowErrors.push('Missing or invalid MFE');
      if (normalized.slPoints === null) rowErrors.push('SL (points) must be > 0');
    } else {
      const ep = normalizeNumericValue(merged.entryPrice);
      const xp = normalizeNumericValue(merged.exitPrice);
      const tp = normalizeNumericValue(merged.takeProfit);
      const sl = normalizeNumericValue(merged.stopLoss);
      const pnlNum = normalizeNumericValue(merged.pnl);

      normalized.entryPrice = ep;
      normalized.exitPrice = xp;
      normalized.takeProfit = tp;
      normalized.stopLoss = sl;
      normalized.pnl = pnlNum;

      if (ep === null) rowErrors.push('Missing Entry Price');
      if (xp === null) rowErrors.push('Missing Exit Price');
      if (pnlNum === null) rowErrors.push('Missing P&L');
    }

    const tradeId = date && entryTime && exitTime && direction && symbol
      ? generateTradeId(normalized)
      : '';

    let isDuplicate = false;
    let duplicateReason = '';
    if (tradeId) {
      if (existingIds.has(tradeId)) {
        isDuplicate = true;
        duplicateReason = 'Already exists in account';
      } else if (seenBatchIds.has(tradeId)) {
        isDuplicate = true;
        duplicateReason = 'Duplicate row within file';
      } else if (!skippedRowIndices.has(idx)) {
        seenBatchIds.add(tradeId);
      }
    }

    const manuallySkipped = skippedRowIndices.has(idx);
    let status = 'ready';
    if (manuallySkipped || (isDuplicate && skipDuplicates)) {
      status = 'skipped';
    } else if (isDuplicate) {
      status = 'duplicate';
    } else if (rowErrors.length > 0) {
      status = 'error';
    }

    previewRows.push({
      idx,
      rowNum,
      tradeId,
      raw: rawRow,
      normalized,
      errors: rowErrors,
      isDuplicate,
      duplicateReason,
      manuallySkipped,
      status,
    });
  });

  const activeRows = previewRows.filter((r) => r.status === 'ready');
  const errorRows = previewRows.filter((r) => r.status === 'error');
  const duplicateRows = previewRows.filter((r) => r.isDuplicate);
  const skippedRows = previewRows.filter((r) => r.status === 'skipped');

  // Build custom column definitions for Step 4
  const storedConfigs = normalizeColumnConfigs(account?.columnConfigs || {});
  const uniqueCustomNames = [...new Set(Object.values(resolvedCustomMap))];
  const customColumns = uniqueCustomNames.map((col) => {
    const fileVals = activeRows
      .map((r) => r.normalized[col])
      .filter((v) => v !== '' && v !== null && v !== undefined)
      .map(String);
    const existingVals = (existingTrades || [])
      .map((t) => t[col])
      .filter((v) => v !== '' && v !== null && v !== undefined)
      .map(String);
    const unionVals = [...fileVals, ...existingVals];

    if (unionVals.length === 0) {
      return { name: col, type: 'text', locked: true, reason: 'No data — defaults to Text', uniqueCount: 0, sampleValues: [], options: [] };
    }
    if (unionVals.every(isNumericCustom)) {
      return {
        name: col,
        type: 'number',
        locked: true,
        reason: 'All values numeric',
        uniqueCount: new Set(unionVals.map((v) => v.trim())).size,
        sampleValues: unionVals.slice(0, 5),
        options: [],
      };
    }

    const uniqueSet = new Set(unionVals.map((v) => v.trim()));
    const uniqueCount = uniqueSet.size;
    if (uniqueCount > MAX_DROPDOWN_UNIQUES) {
      return {
        name: col,
        type: 'text',
        locked: true,
        reason: `${uniqueCount} unique values (over ${MAX_DROPDOWN_UNIQUES}) — Text required`,
        uniqueCount,
        sampleValues: [...uniqueSet].slice(0, 5),
        options: [],
      };
    }

    const stored = storedConfigs[col];
    const initial = stored?.type === 'text' || stored?.type === 'dropdown' ? stored.type : 'dropdown';
    const sorted = [...uniqueSet].sort();
    return {
      name: col,
      type: initial,
      locked: false,
      reason: `${uniqueCount} unique value${uniqueCount === 1 ? '' : 's'}`,
      uniqueCount,
      sampleValues: sorted.slice(0, 5),
      options: sorted,
    };
  });

  return {
    previewRows,
    readyRows: activeRows,
    errorRows,
    duplicateRows,
    skippedRows,
    customColumns,
    counts: {
      total: previewRows.length,
      ready: activeRows.length,
      errors: errorRows.length,
      duplicates: duplicateRows.length,
      skipped: skippedRows.length,
    },
  };
}

export function loadSavedPresets(accountType) {
  try {
    const raw = localStorage.getItem(PRESETS_STORAGE_KEY);
    if (!raw) return [];
    const list = JSON.parse(raw);
    if (!Array.isArray(list)) return [];
    const kind = accountType === 'Backtest' ? 'Backtest' : 'Journal';
    return list.filter((p) => !p.accountKind || p.accountKind === kind);
  } catch {
    return [];
  }
}

export function saveMappingPreset({ name, accountType, dateFormat, delimiter, fieldMap, customColumnNames }) {
  const cleanName = String(name || '').trim();
  if (!cleanName) throw new Error('Preset name is required.');

  let all = [];
  try {
    const raw = localStorage.getItem(PRESETS_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    if (Array.isArray(parsed)) all = parsed;
  } catch {
    all = [];
  }

  const kind = accountType === 'Backtest' ? 'Backtest' : 'Journal';
  const item = {
    id: `custom-${Date.now().toString(36)}`,
    name: cleanName,
    accountKind: kind,
    dateFormat: dateFormat || 'auto',
    delimiter: delimiter || 'auto',
    fieldMap: { ...(fieldMap || {}) },
    customColumnNames: { ...(customColumnNames || {}) },
    createdAt: new Date().toISOString(),
  };

  const next = [item, ...all.filter((p) => !(p.name === cleanName && p.accountKind === kind))].slice(0, 25);
  localStorage.setItem(PRESETS_STORAGE_KEY, JSON.stringify(next));
  return item;
}

export function deleteMappingPreset(id) {
  try {
    const raw = localStorage.getItem(PRESETS_STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return;
    localStorage.setItem(PRESETS_STORAGE_KEY, JSON.stringify(parsed.filter((p) => p.id !== id)));
  } catch {}
}

export function restoreMappingPreset(item) {
  if (!item || typeof item !== 'object' || typeof item.id !== 'string') return;
  try {
    const raw = localStorage.getItem(PRESETS_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    const list = Array.isArray(parsed) ? parsed : [];
    if (list.some((p) => p.id === item.id)) return;
    const next = [item, ...list].slice(0, 25);
    localStorage.setItem(PRESETS_STORAGE_KEY, JSON.stringify(next));
  } catch {}
}
