import { describe, it, expect } from 'vitest';
import {
  PRESETS_STORAGE_KEY,
  deleteMappingPreset,
  detectBestPreset,
  detectDelimiter,
  loadSavedPresets,
  normalizeAndValidateRows,
  normalizeDateValue,
  normalizeDirectionValue,
  normalizeNumericValue,
  normalizeTimeValue,
  parseDelimitedText,
  saveMappingPreset,
  suggestColumnMapping,
} from './csvEngine';

describe('csvEngine - delimited parser', () => {
  it('auto-detects comma, semicolon, tab, and pipe delimiters', () => {
    expect(detectDelimiter('Date,Symbol,P&L\n2025-01-10,NQ,250')).toBe(',');
    expect(detectDelimiter('Date;Symbol;P&L\n2025-01-10;NQ;250')).toBe(';');
    expect(detectDelimiter('Date\tSymbol\tP&L\n2025-01-10\tNQ\t250')).toBe('\t');
    expect(detectDelimiter('Date|Symbol|P&L\n2025-01-10|NQ|250')).toBe('|');
  });

  it('parses RFC-4180 quotes, UTF-8 BOM, escaped double-quotes, and embedded newlines', () => {
    const csv =
      '\uFEFFDate,Symbol,Notes,P&L\r\n' +
      '2025-01-15,NQ,"Breakout, ""clean"" entry\nHeld to TP",450.50\r\n' +
      '2025-01-16,ES,"Single line",120\r\n';

    const { headers, rows } = parseDelimitedText(csv);
    expect(headers).toEqual(['Date', 'Symbol', 'Notes', 'P&L']);
    expect(rows).toHaveLength(2);
    expect(rows[0].Notes).toBe('Breakout, "clean" entry\nHeld to TP');
    expect(rows[0]['P&L']).toBe('450.50');
    expect(rows[1].Symbol).toBe('ES');
  });
});

describe('csvEngine - normalizers', () => {
  it('normalizes dates across ISO, MT4 dots, US MDY, and EU DMY formats', () => {
    expect(normalizeDateValue('2025-02-04')).toBe('2025-02-04');
    expect(normalizeDateValue('2025.02.04 14:30:00')).toBe('2025-02-04');
    expect(normalizeDateValue('02/15/2025', 'auto')).toBe('2025-02-15');
    expect(normalizeDateValue('25/02/2025', 'auto')).toBe('2025-02-25');
    expect(normalizeDateValue('04/05/2025', 'dmy')).toBe('2025-05-04');
    expect(normalizeDateValue('04/05/2025', 'mdy')).toBe('2025-04-05');
  });

  it('normalizes times from 24h, AM/PM, and combined date/time strings', () => {
    expect(normalizeTimeValue('9:05')).toBe('09:05');
    expect(normalizeTimeValue('02:35:12 PM')).toBe('14:35');
    expect(normalizeTimeValue('12:15 AM')).toBe('00:15');
    expect(normalizeTimeValue('2025-01-15 16:04:22')).toBe('16:04');
  });

  it('normalizes broker direction aliases', () => {
    expect(normalizeDirectionValue('Buy')).toBe('Long');
    expect(normalizeDirectionValue('BOT')).toBe('Long');
    expect(normalizeDirectionValue('Entry Long')).toBe('Long');
    expect(normalizeDirectionValue('Sell')).toBe('Short');
    expect(normalizeDirectionValue('SLD')).toBe('Short');
    expect(normalizeDirectionValue('-1')).toBe('Short');
  });

  it('parses currency, comma separators, and parenthesized negatives', () => {
    expect(normalizeNumericValue('$1,250.75')).toBe(1250.75);
    expect(normalizeNumericValue('($420.50)')).toBe(-420.5);
    expect(normalizeNumericValue('€ 980.00')).toBe(980);
    expect(normalizeNumericValue('—')).toBeNull();
  });
});

describe('csvEngine - broker presets & mapping', () => {
  it('detects NinjaTrader and TradingView headers and maps columns', () => {
    const ntHeaders = ['Instrument', 'Market pos.', 'Qty', 'Entry time', 'Exit time', 'Entry price', 'Exit price', 'Profit', 'MAE', 'MFE'];
    expect(detectBestPreset(ntHeaders)).toBe('ninjatrader');
    const { fieldMap } = suggestColumnMapping(ntHeaders, [{ Instrument: 'NQ' }], false, 'ninjatrader');
    expect(fieldMap['Instrument']).toBe('symbol');
    expect(fieldMap['Market pos.']).toBe('direction');
    expect(fieldMap['Entry time']).toBe('entryDateTime');
    expect(fieldMap['Exit time']).toBe('exitDateTime');
    expect(fieldMap['Profit']).toBe('pnl');

    const tvHeaders = ['Symbol', 'Type', 'Date/Time', 'Exit Time', 'Contracts', 'Price', 'Exit Price', 'Profit USD'];
    expect(detectBestPreset(tvHeaders)).toBe('tradingview');
  });
});

describe('csvEngine - validation, duplicates, overrides, and custom columns', () => {
  it('validates Journal rows, splits datetimes, flags duplicates, and honors overrides and batch defaults', () => {
    const headers = ['Ticker', 'Side', 'Entry Timestamp', 'Exit Timestamp', 'Entry Price', 'Exit Price', 'P&L', 'Session'];
    const rows = [
      {
        Ticker: 'nq',
        Side: 'Buy',
        'Entry Timestamp': '2025-01-15 09:35',
        'Exit Timestamp': '2025-01-15 10:15',
        'Entry Price': '20100',
        'Exit Price': '20125',
        'P&L': '$500.00',
        Session: 'NY AM',
      },
      // Duplicate within file
      {
        Ticker: 'NQ',
        Side: 'Long',
        'Entry Timestamp': '2025-01-15 09:35',
        'Exit Timestamp': '2025-01-15 10:15',
        'Entry Price': '20100',
        'Exit Price': '20125',
        'P&L': '$500.00',
        Session: 'NY AM',
      },
      // Missing symbol & qty -> resolved by batchDefaults and rowOverrides
      {
        Ticker: '',
        Side: 'Sell',
        'Entry Timestamp': '2025-01-16 11:00',
        'Exit Timestamp': '2025-01-16 11:30',
        'Entry Price': '5900',
        'Exit Price': '5890',
        'P&L': '',
        Session: 'London',
      },
    ];

    const fieldMap = {
      Ticker: 'symbol',
      Side: 'direction',
      'Entry Timestamp': 'entryDateTime',
      'Exit Timestamp': 'exitDateTime',
      'Entry Price': 'entryPrice',
      'Exit Price': 'exitPrice',
      'P&L': 'pnl',
      Session: '__custom__',
    };

    const result = normalizeAndValidateRows({
      rows,
      headers,
      fieldMap,
      dateFormat: 'iso',
      account: { id: 'acc-1', type: 'Live' },
      existingTrades: [],
      strategies: [],
      batchDefaults: { symbol: 'ES', quantity: '2' },
      rowOverrides: { 2: { pnl: '350' } },
      skipDuplicates: true,
    });

    expect(result.counts.ready).toBe(2);
    expect(result.counts.duplicates).toBe(1);
    expect(result.counts.skipped).toBe(1);
    expect(result.counts.errors).toBe(0);

    expect(result.readyRows[0].normalized.symbol).toBe('NQ');
    expect(result.readyRows[0].normalized.date).toBe('2025-01-15');
    expect(result.readyRows[0].normalized.entryTime).toBe('09:35');
    expect(result.readyRows[0].normalized.pnl).toBe(500);
    expect(result.readyRows[0].normalized.Session).toBe('NY AM');

    expect(result.readyRows[1].normalized.symbol).toBe('ES');
    expect(result.readyRows[1].normalized.quantity).toBe(2);
    expect(result.readyRows[1].normalized.pnl).toBe(350);

    expect(result.customColumns).toHaveLength(1);
    expect(result.customColumns[0]).toMatchObject({
      name: 'Session',
      type: 'dropdown',
      options: ['London', 'NY AM'],
    });
  });

  it('saves, loads, and deletes mapping presets in localStorage', () => {
    localStorage.removeItem(PRESETS_STORAGE_KEY);
    const saved = saveMappingPreset({
      name: 'My Tradovate',
      accountType: 'Live',
      dateFormat: 'mdy',
      delimiter: ',',
      fieldMap: { Contract: 'symbol' },
      customColumnNames: {},
    });

    const loaded = loadSavedPresets('Live');
    expect(loaded).toHaveLength(1);
    expect(loaded[0].name).toBe('My Tradovate');
    expect(loaded[0].fieldMap).toEqual({ Contract: 'symbol' });

    deleteMappingPreset(saved.id);
    expect(loadSavedPresets('Live')).toHaveLength(0);
  });
});
