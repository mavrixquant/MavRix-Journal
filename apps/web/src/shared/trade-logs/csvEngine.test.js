import { describe, it, expect } from 'vitest';
import ExcelJS from 'exceljs';
import {
  MAX_IMPORT_FILE_BYTES,
  normalizeDateValue,
  parseDelimitedText,
  parseSourceFile,
} from './csvEngine';

describe('csvEngine (ExcelJS & sanitization)', () => {
  it('parses an ExcelJS .xlsx workbook safely', async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Trades');
    ws.addRow(['Date', 'Entry Time', 'Exit Time', 'Direction', 'Symbol', 'Quantity', 'P&L', '__proto__']);
    ws.addRow(['2026-03-10', '09:30', '10:00', 'Long', 'NQ', 2, 350, 'x']);

    const buf = await wb.xlsx.writeBuffer();
    const file = {
      name: 'trades.xlsx',
      size: buf.byteLength,
      arrayBuffer: async () => buf,
    };

    const parsed = await parseSourceFile(file);
    expect(parsed.kind).toBe('excel');
    expect(parsed.sheetNames).toEqual(['Trades']);
    expect(parsed.headers).toContain('Column___proto__');
    expect(parsed.headers).not.toContain('__proto__');
    expect(parsed.rows).toHaveLength(1);
    expect(parsed.rows[0].Symbol).toBe('NQ');
  });

  it('rejects oversized files over 10 MB and legacy .xls files', async () => {
    await expect(
      parseSourceFile({ name: 'huge.csv', size: MAX_IMPORT_FILE_BYTES + 1 })
    ).rejects.toThrow(/10 MB/i);

    await expect(
      parseSourceFile({ name: 'legacy.xls', size: 1024 })
    ).rejects.toThrow(/not supported/i);
  });

  it('sanitizes prototype-polluting CSV headers and converts Excel serial dates', () => {
    const { headers } = parseDelimitedText('__proto__,Symbol\na,ES\n', ',');
    expect(headers).toEqual(['Column___proto__', 'Symbol']);
    expect(normalizeDateValue(46092)).toBe('2026-03-11');
  });
});
