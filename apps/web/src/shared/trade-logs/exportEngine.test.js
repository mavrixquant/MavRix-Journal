import { describe, it, expect } from 'vitest';
import {
  buildExportColumns,
  buildExportFileName,
  generateCleanCsv,
  sanitizeCsvCell,
} from './exportEngine';

describe('exportEngine - sanitizeCsvCell', () => {
  it('wraps cells with commas, quotes, or newlines according to RFC-4180', () => {
    expect(sanitizeCsvCell('simple')).toBe('simple');
    expect(sanitizeCsvCell('a, b')).toBe('"a, b"');
    expect(sanitizeCsvCell('say "hi"')).toBe('"say ""hi"""');
    expect(sanitizeCsvCell('line1\nline2')).toBe('"line1\nline2"');
  });

  it('guards formula-injection on text cells while keeping negative numeric values intact', () => {
    expect(sanitizeCsvCell('=SUM(A1:A2)', { formulaSafe: true, numeric: false })).toBe("'=SUM(A1:A2)");
    expect(sanitizeCsvCell('+cmd|calc', { formulaSafe: true, numeric: false })).toBe("'+cmd|calc");
    expect(sanitizeCsvCell('@evil', { formulaSafe: true, numeric: false })).toBe("'@evil");
    expect(sanitizeCsvCell(-125.5, { formulaSafe: true, numeric: true })).toBe('-125.5');
    expect(sanitizeCsvCell('-125.5', { formulaSafe: true, numeric: true })).toBe('-125.5');
  });
});

describe('exportEngine - buildExportColumns & generateCleanCsv', () => {
  it('generates clean CSV with BOM, readable strategy/tags, computed Net P&L, and custom fields', () => {
    const columns = buildExportColumns({
      isBacktest: false,
      dynamicKeys: ['Session'],
      includeComputed: true,
    });

    const trades = [
      {
        id: 't1',
        date: '2025-02-01',
        entry: '09:35',
        exit: '10:05',
        dir: 'Long',
        symbol: 'NQ',
        strategy: { id: 's1', name: 'ORB Breakout' },
        quantity: 2,
        entryPrice: 21000,
        exitPrice: 21050,
        stopLoss: 20975,
        takeProfit: 21050,
        pnl: 500,
        commission: 4.5,
        realizedR: 2.0,
        durationMinutes: 30,
        executionScore: 5,
        behaviorTags: ['followed_plan'],
        customTagIds: ['tag-1'],
        notes: 'Clean pullback, "textbook" fill',
        dynamic: { Session: 'NY AM' },
      },
    ];

    const selectedIds = new Set([
      'date',
      'symbol',
      'strategy',
      'pnl',
      'commission',
      'netPnl',
      'realizedR',
      'customTags',
      'notes',
      'dyn:Session',
    ]);
    const activeCols = columns.filter((c) => selectedIds.has(c.id));

    const csv = generateCleanCsv({
      trades,
      columns: activeCols,
      userTagMap: { 'tag-1': { id: 'tag-1', name: 'A+ Setup' } },
      includeBom: true,
      formulaSafe: true,
    });

    expect(csv.startsWith('\uFEFFDate,Symbol,Strategy,P&L,Commission,Net P&L,Realized R,Custom Tags,Notes,Session\r\n')).toBe(true);
    expect(csv).toContain('2025-02-01,NQ,ORB Breakout,500,4.5,495.5,2,A+ Setup,"Clean pullback, ""textbook"" fill",NY AM');
  });

  it('builds sanitized export file names with scope and date', () => {
    const file = buildExportFileName({
      account: { name: 'Live NQ / Futures #1' },
      scope: 'selected',
      format: 'csv',
    });
    expect(file).toMatch(/^Live_NQ_Futures_1-selected-\d{4}-\d{2}-\d{2}\.csv$/);
  });
});
