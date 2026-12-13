import ExcelJS from 'exceljs';
import { sanitizeCsvCell } from './exportEngine';

const SAMPLE_DATE  = '2025-01-15';
const SAMPLE_ENTRY = '09:35';
const SAMPLE_EXIT  = '10:15';

function backtestHeaders() {
  return [
    'Date', 'Entry Time', 'Exit Time', 'Direction', 'Symbol', 'Strategy',
    'SL (points)', 'MAE', 'MFE',
    'Quantity', 'P&L (optional)', 'Commission (optional)',
    'Execution Score (1-5)', 'Behavior Tags', 'Notes',
    'Custom Columns',
  ];
}
function backtestSample() {
  return [
    SAMPLE_DATE, SAMPLE_ENTRY, SAMPLE_EXIT, 'Long', 'NQ', '',
    12.5, 8.2, 15.4,
    2, 125.5, 2.5,
    4, 'Followed Plan, Patient Entry', 'Breakout above VWAP',
    '',
  ];
}

function journalHeaders() {
  return [
    'Date', 'Entry Time', 'Exit Time', 'Direction', 'Symbol', 'Strategy',
    'Entry Price', 'Stop Loss', 'Take Profit', 'Exit Price',
    'Quantity', 'P&L', 'Commission (optional)',
    'Execution Score (1-5)', 'Behavior Tags', 'Notes',
    'Custom Columns',
  ];
}
function journalSample() {
  return [
    SAMPLE_DATE, SAMPLE_ENTRY, SAMPLE_EXIT, 'Long', 'NQ', '',
    20150.25, 20120.0, 20200.0, 20200.0,
    2, 125.5, 2.5,
    4, 'Followed Plan, Patient Entry', 'Breakout above VWAP',
    '',
  ];
}

export async function downloadTradeTemplate({ account, format = 'xlsx' }) {
  const isBacktest = account?.type === 'Backtest';
  const headers = isBacktest ? backtestHeaders() : journalHeaders();
  const sample  = isBacktest ? backtestSample()  : journalSample();

  const date = new Date().toISOString().slice(0, 10);
  const safeName = (account?.name || 'account')
    .replace(/[^a-z0-9-_]+/gi, '_').slice(0, 40);
  const kind = isBacktest ? 'backtest' : 'journal';

  if (format === 'csv') {
    const cleanHeaders = headers.slice(0, -1); // Omit placeholder 'Custom Columns' in CSV template
    const cleanSample = sample.slice(0, -1);
    const lines = [
      cleanHeaders.map((h) => sanitizeCsvCell(h)).join(','),
      cleanSample.map((v) => sanitizeCsvCell(v, { numeric: typeof v === 'number' })).join(','),
    ];
    const blob = new Blob([`\uFEFF${lines.join('\r\n')}`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${kind}-template-${safeName}-${date}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    return;
  }

  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Trades');
  ws.addRow(headers);
  ws.addRow(sample);
  headers.forEach((h, idx) => {
    ws.getColumn(idx + 1).width = Math.max(12, String(h).length + 4);
  });

  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${kind}-template-${safeName}-${date}.xlsx`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}