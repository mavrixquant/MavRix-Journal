import { describe, it, expect } from 'vitest';
import {
  decodeAndValidatePdfBase64,
  detectStatementFormat,
  parseStatementLines,
} from './pdfParser.js';

describe('pdfParser (Wave 2 Pure-JS Statement Parser)', () => {
  it('rejects non-PDF spoofing payloads lacking the %PDF- 5-byte magic header', () => {
    const fakeExecutable = Buffer.from('MZfake-binary-not-a-pdf-payload').toString('base64');
    expect(() => decodeAndValidatePdfBase64(fakeExecutable)).toThrow(/%PDF-/);

    const fakeCsv = Buffer.from('Symbol,Qty,PnL\nNQ,1,250\n').toString('base64');
    expect(() => decodeAndValidatePdfBase64(fakeCsv)).toThrow(/%PDF-/);
  });

  it('rejects empty or undersized payloads cleanly', () => {
    expect(() => decodeAndValidatePdfBase64('')).toThrow(/empty/i);
    expect(() => decodeAndValidatePdfBase64(Buffer.from('%PDF-').toString('base64'))).toThrow(/small/i);
  });

  it('accepts valid base64 PDF payloads starting with %PDF- (including data URL prefix)', () => {
    const valid = `data:application/pdf;base64,${Buffer.from('%PDF-1.7\n1 0 obj\n<<>>\nendobj\n').toString('base64')}`;
    const bytes = decodeAndValidatePdfBase64(valid);
    expect(bytes).toBeInstanceOf(Uint8Array);
    expect(String.fromCharCode(...bytes.slice(0, 5))).toBe('%PDF-');
  });

  it('detects statement broker formats from extracted text headers', () => {
    expect(detectStatementFormat('Interactive Brokers Activity Statement U12345')).toBe('ibkr');
    expect(detectStatementFormat('Charles Schwab ThinkOrSwim Statement')).toBe('schwab');
    expect(detectStatementFormat('Tradovate Performance Report Apex Trader')).toBe('tradovate_performance');
    expect(detectStatementFormat('MetaTrader 5 Trade History Report FTMO')).toBe('mt5_statement');
    expect(detectStatementFormat('Random Broker Export')).toBe('generic');
  });

  it('parses equity, futures, and options trade lines into normalized journal rows', () => {
    const lines = [
      'Interactive Brokers Activity Statement',
      '2026-12-10 09:35:00 10:15:00 BOT NQ 2 21450.00 21480.00 4.80 1200.00',
      '2026-12-11 10:00:00 14:20:00 SLD EURUSD 1 1.0550 1.0510 (350.00)',
      '12/12/2026 09:45 11:30 BTO SPY 2026-12-18 600 CALL 5 3.20 4.40 3.25 596.75',
    ];

    const res = parseStatementLines(lines, 'ibkr_dec.pdf');
    expect(res.formatDetected).toBe('ibkr');
    expect(res.warnings).toHaveLength(0);
    expect(res.trades).toHaveLength(3);

    expect(res.trades[0]).toMatchObject({
      date: '2026-12-10',
      entryTime: '09:35',
      exitTime: '10:15',
      direction: 'Long',
      symbol: 'NQ',
      quantity: 2,
      entryPrice: 21450,
      exitPrice: 21480,
      commission: 4.8,
      pnl: 1200,
      source: 'pdf_import',
    });

    expect(res.trades[1]).toMatchObject({
      date: '2026-12-11',
      direction: 'Short',
      symbol: 'EURUSD',
      pnl: -350,
    });

    expect(res.trades[2].symbol).toBe('SPY');
    expect(res.trades[2].optionsDetails).toHaveLength(1);
    expect(res.trades[2].optionsDetails[0]).toMatchObject({
      optionType: 'call',
      strike: 600,
      expiration: '2026-12-18',
      side: 'long',
    });
  });

  it('returns actionable warning when no structured rows match', () => {
    const res = parseStatementLines(['Page 1 of 1', 'Net Liquidity $50,000.00'], 'scan.pdf');
    expect(res.trades).toHaveLength(0);
    expect(res.warnings[0]).toMatch(/selectable text/i);
  });
});
