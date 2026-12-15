import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.stubEnv('DATABASE_URL', 'postgresql://test:test@localhost:5432/test');
vi.stubEnv('JWT_ACCESS_SECRET', 'unit-test-access-secret');
vi.stubEnv('JWT_REFRESH_SECRET', 'unit-test-refresh-secret');
vi.stubEnv('NODE_ENV', 'test');

const mockBroadcastToAll = vi.fn();
vi.mock('../broadcaster.js', () => ({
  broadcastToAll: mockBroadcastToAll,
  broadcastToUser: vi.fn(),
  getTotalClientCount: () => 1,
}));

const mockPrisma = {
  gexDay: {
    findUnique: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
  },
  $transaction: vi.fn((fn) => fn(mockPrisma)),
  $executeRawUnsafe: vi.fn().mockResolvedValue(0),
  alertRule: {
    findMany: vi.fn().mockResolvedValue([]),
  },
  userKillzone: {
    findMany: vi.fn().mockResolvedValue([]),
  },
  marketNewsItem: {
    createMany: vi.fn().mockResolvedValue({ count: 0 }),
    deleteMany: vi.fn().mockResolvedValue({ count: 0 }),
  },
};

vi.mock('../prisma.js', () => ({
  prisma: mockPrisma,
}));

const { resolveSymbol, isSupported } = await import('./symbolMap.js');
const {
  normalizeBinanceKlines,
  normalizeCoinbaseCandles,
  aggregateTo4h,
  getBars: getCryptoBars,
  getQuote: getCryptoQuote,
} = await import('./cryptoProvider.js');
const {
  normalizeFaireconomyItem,
  fetchFaireconomyWeekEvents,
  clearFaireconomyCache,
} = await import('../faireconomyCalendar.js');
const { parseDukascopyCandles } = await import('./dukascopyProvider.js');
const { getDailySeries, getLatestFxQuote } = await import('./frankfurterProvider.js');
const {
  parseCboeOptionSymbol,
  computeOptionGamma,
  computeOptionDelta,
  computeGammaLevelsFromChain,
} = await import('../cboeGex.js');
const {
  upsertAutoGexDay,
  fetchCboeChain,
  syncCboeGexNow,
  requestUserGexRefresh,
} = await import('../../services/cboeGexSync.service.js');
const {
  stripHtmlAndDecode,
  sanitizeSafeHttpUrl,
  classifyHeadline,
  parseRssXml,
} = await import('../newsSync.js');
const {
  normalizeBinanceTicker,
  normalizeCoinbaseTicker,
  shouldEmitTick,
  getAlertUsersForSymbol,
  resetAlertCacheForTests,
} = await import('../liveTickBridge.js');
const { ensureExtensionTables, EXTENSION_DDL_STATEMENTS } = await import('../ensureExtensionTables.js');
const { getKillzonesForUser } = await import('../../services/quant.service.js');

describe('free data providers & feeds', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    clearFaireconomyCache();
  });

  it('routes Forex pairs through keyless Biquote first and never Alpha Vantage primary', () => {
    const eurusd = resolveSymbol('EURUSD');
    expect(eurusd?.provider).toBe('biquote');
    expect(eurusd?.fallbackProviders).toContain('dukascopy');
    expect(eurusd?.fallbackProviders.indexOf('dukascopy')).toBeLessThan(
      eurusd?.fallbackProviders.indexOf('alphavantage')
    );

    const btc = resolveSymbol('BTCUSD');
    expect(btc?.provider).toBe('crypto');
    expect(btc?.fallbackProviders).toContain('yahoo');

    expect(isSupported('SPY')).toBe(true);
    expect(isSupported('NVDA')).toBe(true);
    expect(resolveSymbol('QQQ')?.category).toBe('equities');
  });

  it('normalizes Binance klines, aggregates Coinbase 1h into 4h, and falls back to Coinbase on Binance 451', async () => {
    const binanceBars = normalizeBinanceKlines(
      [[1_700_000_000_000, '90000', '90500', '89800', '90300', '12.5']],
      '1h'
    );
    expect(binanceBars).toEqual([
      { time: 1_700_000_000, open: 90000, high: 90500, low: 89800, close: 90300, volume: 12.5 },
    ]);

    const baseHour = 1_700_006_400; // aligned to 4h boundary (1700006400 % 14400 === 0)
    const cbRaw = [
      [baseHour + 3600, 90100, 90600, 90200, 90500, 5],
      [baseHour, 89900, 90300, 90000, 90200, 4],
    ];
    const bars4h = normalizeCoinbaseCandles(cbRaw, '4h', { aggregate4h: true });
    expect(bars4h).toHaveLength(1);
    expect(bars4h[0]).toEqual({
      time: baseHour,
      open: 90000,
      high: 90600,
      low: 89900,
      close: 90500,
      volume: 9,
    });

    const agg = aggregateTo4h([
      { time: baseHour, open: 10, high: 12, low: 9, close: 11, volume: 2 },
      { time: baseHour + 14400, open: 11, high: 15, low: 10, close: 14, volume: 3 },
    ]);
    expect(agg).toHaveLength(2);

    const mockFetch = vi.fn(async (url) => {
      if (String(url).includes('binance.vision')) {
        return { ok: false, status: 451, text: async () => 'Geo blocked' };
      }
      if (String(url).includes('candles')) {
        return {
          ok: true,
          status: 200,
          json: async () => [[baseHour, 90000, 91000, 90100, 90800, 15]],
        };
      }
      if (String(url).includes('ticker')) {
        return { ok: true, status: 200, json: async () => ({ price: '91250', volume: '420' }) };
      }
      return { ok: true, status: 200, json: async () => ({ open: '90000', high: '92000', low: '89500' }) };
    });

    const bars = await getCryptoBars('BTCUSD', '1h', { fetchImpl: mockFetch });
    expect(bars).toHaveLength(1);
    expect(bars[0].close).toBe(90800);

    const quote = await getCryptoQuote('BTCUSD', { fetchImpl: mockFetch });
    expect(quote.price).toBe(91250);
    expect(quote.exchange).toBe('COINBASE');
  });

  it('normalizes Faireconomy calendar items and enforces 5-minute cooldown between failed fetches', async () => {
    const item = normalizeFaireconomyItem({
      title: 'Non-Farm Employment Change',
      country: 'USD',
      date: '2026-12-04T08:30:00-05:00',
      impact: 'High',
      forecast: '180K',
      previous: '150K',
    });
    expect(item).toMatchObject({
      currency: 'USD',
      countryCode: 'US',
      date: '2026-12-04',
      timeUtc: '13:30',
      impact: 'high',
      source: 'faireconomy',
    });

    const failingFetch = vi.fn(async () => ({ ok: false, status: 429 }));
    await expect(
      fetchFaireconomyWeekEvents({ includeNextWeek: false, fetchImpl: failingFetch })
    ).rejects.toThrow(/429/);
    expect(failingFetch).toHaveBeenCalledTimes(1);

    // Within cooldown gap, it returns cached/empty without hitting endpoint again
    const second = await fetchFaireconomyWeekEvents({ includeNextWeek: false, fetchImpl: failingFetch });
    expect(second).toEqual([]);
    expect(failingFetch).toHaveBeenCalledTimes(1);
  });

  it('parses Dukascopy 24-byte big-endian candle structs accurately', () => {
    const buf = Buffer.alloc(24);
    buf.writeUInt32BE(60, 0);
    buf.writeUInt32BE(110500, 4); // open 1.10500
    buf.writeUInt32BE(110620, 8); // close 1.10620
    buf.writeUInt32BE(110480, 12); // low 1.10480
    buf.writeUInt32BE(110700, 16); // high 1.10700
    buf.writeFloatBE(125.5, 20);

    const parsed = parseDukascopyCandles(buf, 1_700_000_000, 100_000);
    expect(parsed).toEqual([
      {
        time: 1_700_000_060,
        open: 1.105,
        high: 1.107,
        low: 1.1048,
        close: 1.1062,
        volume: 125.5,
      },
    ]);
  });

  it('fetches and normalizes Frankfurter ECB daily FX series and latest quote', async () => {
    const mockFetch = vi.fn(async () => ({
      ok: true,
      json: async () => ({
        rates: {
          '2026-12-01': { USD: 1.05 },
          '2026-12-02': { USD: 1.0605 },
        },
      }),
    }));

    const series = await getDailySeries('EURUSD', 30, { fetchImpl: mockFetch });
    expect(series).toHaveLength(2);
    expect(series[1].close).toBe(1.0605);

    const quote = await getLatestFxQuote('EURUSD', { fetchImpl: mockFetch });
    expect(quote.price).toBe(1.0605);
    expect(quote.changePct).toBeCloseTo(1, 2);
  });

  it('computes CBOE Black-Scholes GEX walls, futures scaling, and preserves manual GEX rows', async () => {
    const occ = parseCboeOptionSymbol('NDX261218C21500000');
    expect(occ).toEqual({
      root: 'NDX',
      expiry: '2026-12-18',
      cp: 'C',
      strike: 21500,
    });

    const gamma = computeOptionGamma({
      spot: 21500,
      strike: 21500,
      timeYears: 7 / 365,
      iv: 0.2,
    });
    expect(gamma).toBeGreaterThan(0);

    const nowMs = Date.UTC(2026, 11, 10, 15, 0, 0);
    const chain = {
      data: {
        current_price: 21000,
        options: [
          { option: 'NDX261218C21500000', open_interest: 18000, iv: 0.22 },
          { option: 'NDX261218P20500000', open_interest: 18000, iv: 0.24 },
          { option: 'NDX261218C21000000', open_interest: 2000, iv: 0.21 },
          { option: 'NDX261218P21000000', open_interest: 2100, iv: 0.21 },
          { option: 'NDX261218C22000000', open_interest: 1500, iv: 0.25 },
        ],
      },
    };
    const res = computeGammaLevelsFromChain(chain, {
      symbol: '_NDX',
      targetSymbol: 'NQ',
      futuresSpot: 21210, // 1.01x scaling
      nowMs,
    });
    expect(res.ok).toBe(true);
    expect(res.scaleRatio).toBeCloseTo(1.01, 4);
    expect(res.stats.callWall).toBeCloseTo(21500 * 1.01, 0);
    expect(res.stats.putWall).toBeCloseTo(20500 * 1.01, 0);
    expect(res.levels.some((l) => l.label.includes('Zero Gamma Flip'))).toBe(true);

    // Manual admin GEX row must never be overwritten
    mockPrisma.gexDay.findUnique.mockResolvedValueOnce({
      date: '2026-12-10',
      symbol: 'NQ',
      uploadedBy: 'admin_user_id',
    });
    const skipped = await upsertAutoGexDay({
      date: '2026-12-10',
      symbol: 'NQ',
      levels: res.levels,
      converted: res.converted,
      prismaClient: mockPrisma,
    });
    expect(skipped.action).toBe('skipped_manual');
    expect(mockPrisma.gexDay.update).not.toHaveBeenCalled();
  });

  it('sanitizes RSS news HTML/URLs safely and rejects javascript: links', () => {
    expect(stripHtmlAndDecode('<p>Fed <b>cuts</b> rates &amp; yields drop</p>')).toBe(
      'Fed cuts rates & yields drop'
    );
    expect(sanitizeSafeHttpUrl('javascript:alert(1)')).toBeNull();
    expect(sanitizeSafeHttpUrl('data:text/html,<script>1</script>')).toBeNull();
    expect(sanitizeSafeHttpUrl('https://user:pass@example.com/news')).toBeNull();
    expect(sanitizeSafeHttpUrl('https://www.forexlive.com/news/fed-cut')).toBe(
      'https://www.forexlive.com/news/fed-cut'
    );

    const classified = classifyHeadline('Federal Reserve cuts interest rates by 25bps', 'Powell cites cooling inflation and Bitcoin surges');
    expect(classified.impact).toBe('high');
    expect(classified.currencies).toContain('USD');

    const xml = `
      <rss><channel>
        <item>
          <title><![CDATA[FOMC Decision: Powell Signals Patience]]></title>
          <link>https://www.forexlive.com/centralbank/fomc</link>
          <description>&lt;p&gt;EURUSD &amp; Gold react sharply.&lt;/p&gt;</description>
          <pubDate>Tue, 15 Dec 2026 14:00:00 GMT</pubDate>
        </item>
        <item>
          <title>Malicious Link</title>
          <link>javascript:evil()</link>
        </item>
      </channel></rss>
    `;
    const parsed = parseRssXml(xml, { source: 'ForexLive', defaultCategory: 'forex' });
    expect(parsed).toHaveLength(1);
    expect(parsed[0].title).toBe('FOMC Decision: Powell Signals Patience');
    expect(parsed[0].summary).toBe('EURUSD & Gold react sharply.');
    expect(parsed[0].impact).toBe('high');
  });

  it('normalizes Binance & Coinbase WebSocket ticks and throttles emissions', () => {
    const binanceTick = normalizeBinanceTicker({
      stream: 'btcusdt@ticker',
      data: { s: 'BTCUSDT', c: '95420.5', o: '94000', p: '1420.5', P: '1.511', h: '95800', l: '93500', v: '1234', E: 1_700_000_000_000 },
    });
    expect(binanceTick).toMatchObject({
      symbol: 'BTCUSD',
      price: 95420.5,
      changePct: 1.511,
      exchange: 'BINANCE',
      timeSec: 1_700_000_000,
    });

    const cbTick = normalizeCoinbaseTicker({
      type: 'ticker',
      product_id: 'ETH-USD',
      price: '3650.25',
      open_24h: '3500',
      high_24h: '3700',
      low_24h: '3480',
      volume_24h: '55000',
      time: '2026-12-15T12:00:00Z',
    });
    expect(cbTick).toMatchObject({
      symbol: 'ETHUSD',
      price: 3650.25,
      exchange: 'COINBASE',
    });

    const map = new Map();
    expect(shouldEmitTick(map, 'BTCUSD', 1000, 500)).toBe(true);
    expect(shouldEmitTick(map, 'BTCUSD', 1200, 500)).toBe(false);
    expect(shouldEmitTick(map, 'BTCUSD', 1550, 500)).toBe(true);
  });

  it('backs off P2021 errors in liveTickBridge, falls back gracefully in getKillzonesForUser, and runs idempotent extension table DDL', async () => {
    resetAlertCacheForTests();
    const p2021 = Object.assign(new Error('Table public.alert_rules does not exist'), { code: 'P2021' });
    mockPrisma.alertRule.findMany.mockRejectedValue(p2021);

    expect(await getAlertUsersForSymbol('BTCUSD')).toEqual([]);
    expect(await getAlertUsersForSymbol('BTCUSD')).toEqual([]);
    expect(await getAlertUsersForSymbol('ETHUSD')).toEqual([]);
    expect(mockPrisma.alertRule.findMany).toHaveBeenCalledTimes(1);

    const kzP2021 = Object.assign(new Error('Table public.user_killzones does not exist'), { code: 'P2021' });
    mockPrisma.userKillzone.findMany.mockRejectedValueOnce(kzP2021);
    const kzResult = await getKillzonesForUser('user_1');
    expect(kzResult.customKillzones).toEqual([]);
    expect(Array.isArray(kzResult.killzones)).toBe(true);
    expect(kzResult.killzones.length).toBeGreaterThan(0);

    const bootRes = await ensureExtensionTables(mockPrisma);
    expect(bootRes.skipped).toBe(false);
    expect(bootRes.applied).toBe(EXTENSION_DDL_STATEMENTS.length);
    expect(mockPrisma.$executeRawUnsafe).toHaveBeenCalledTimes(EXTENSION_DDL_STATEMENTS.length);

    const noRawRes = await ensureExtensionTables({});
    expect(noRawRes.skipped).toBe(true);
  });

  it('uses browser headers for CBOE and falls back to Yahoo options chain on CBOE 403', async () => {
    const headerCheckFetch = vi.fn(async (_url, opts) => {
      expect(opts?.headers?.Origin).toBe('https://www.cboe.com');
      expect(opts?.headers?.Referer).toContain('cboe.com');
      expect(opts?.headers?.['User-Agent']).toContain('Chrome/');
      return {
        ok: true,
        status: 200,
        json: async () => ({
          data: { current_price: 6000, options: [{ option: 'SPXW261218C06000000', open_interest: 100, iv: 0.2 }] },
        }),
      };
    });
    const okChain = await fetchCboeChain('_SPX', headerCheckFetch);
    expect(okChain.data.current_price).toBe(6000);

    // Dynamic +7 day OCC expiry so DTE filter always matches regardless of current clock
    const fut = new Date(Date.now() + 7 * 86_400_000);
    const yy = String(fut.getUTCFullYear()).slice(2);
    const mm = String(fut.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(fut.getUTCDate()).padStart(2, '0');
    const yymmdd = `${yy}${mm}${dd}`;

    mockPrisma.gexDay.findUnique.mockResolvedValue(null);
    mockPrisma.gexDay.create.mockResolvedValue({});

    const fallbackFetch = vi.fn(async (url) => {
      const s = String(url);
      if (s.includes('cdn.cboe.com')) {
        return { ok: false, status: 403 };
      }
      if (s.includes('fc.yahoo.com')) {
        return { ok: true, status: 200, headers: { getSetCookie: () => ['A1=abc; Path=/'] } };
      }
      if (s.includes('getcrumb')) {
        return { ok: true, status: 200, text: async () => 'test_crumb' };
      }
      if (s.includes('/v7/finance/options/')) {
        const isNdx = s.includes('NDX') || s.includes('QQQ');
        const spot = isNdx ? 25000 : 6000;
        const prefix = isNdx ? 'NDX' : 'SPXW';
        return {
          ok: true,
          status: 200,
          json: async () => ({
            optionChain: {
              result: [
                {
                  quote: { regularMarketPrice: spot },
                  expirationDates: [],
                  options: [
                    {
                      expirationDate: Math.floor(fut.getTime() / 1000),
                      calls: [
                        { contractSymbol: `${prefix}${yymmdd}C${String(Math.round((spot + 200) * 1000)).padStart(8, '0')}`, openInterest: 12000, impliedVolatility: 0.21 },
                        { contractSymbol: `${prefix}${yymmdd}C${String(Math.round(spot * 1000)).padStart(8, '0')}`, openInterest: 4000, impliedVolatility: 0.2 },
                      ],
                      puts: [
                        { contractSymbol: `${prefix}${yymmdd}P${String(Math.round((spot - 200) * 1000)).padStart(8, '0')}`, openInterest: 15000, impliedVolatility: 0.23 },
                        { contractSymbol: `${prefix}${yymmdd}P${String(Math.round(spot * 1000)).padStart(8, '0')}`, openInterest: 4500, impliedVolatility: 0.21 },
                      ],
                    },
                  ],
                },
              ],
            },
          }),
        };
      }
      return { ok: false, status: 404 };
    });

    const syncRes = await syncCboeGexNow({
      fetchImpl: fallbackFetch,
      getQuoteImpl: async (sym) => ({ price: sym === 'NQ=F' ? 25200 : 6050 }),
      prismaClient: mockPrisma,
    });
    expect(syncRes.ok).toBe(true);
    expect(syncRes.results.every((r) => r.action === 'created')).toBe(true);
  });

  it('computes enriched DEX, Max Pain, 1D Expected Move, IV Skew, Delayed Flow, respects isLocked, and enforces 60s user refresh cooldown', async () => {
    const deltaCall = computeOptionDelta({
      spot: 600,
      strike: 600,
      timeYears: 7 / 365,
      iv: 0.2,
      cp: 'C',
    });
    expect(deltaCall).toBeGreaterThan(0.45);
    expect(deltaCall).toBeLessThan(0.6);

    const nowMs = Date.UTC(2026, 11, 10, 15, 0, 0);
    const enrichedChain = {
      source: 'cboe_delayed',
      data: {
        current_price: 600,
        timestamp: '2026-12-10 15:00:00',
        options: [
          { option: 'SPY261211C00600000', open_interest: 3000, volume: 25000, bid: 3.0, ask: 3.2, iv: 0.18 },
          { option: 'SPY261211P00600000', open_interest: 2500, volume: 12000, bid: 2.9, ask: 3.1, iv: 0.19 },
          { option: 'SPY261218C00610000', open_interest: 65000, volume: 4200, bid: 1.5, ask: 1.7, iv: 0.17 },
          { option: 'SPY261218P00590000', open_interest: 70000, volume: 5500, bid: 1.8, ask: 2.0, iv: 0.22 },
          { option: 'SPY261218C00620000', open_interest: 12000, volume: 800, bid: 0.5, ask: 0.6, iv: 0.16 },
        ],
      },
    };
    const res = computeGammaLevelsFromChain(enrichedChain, {
      symbol: 'SPY',
      targetSymbol: 'SPY',
      nowMs,
    });
    expect(res.ok).toBe(true);
    expect(res.summary.callWall).toBe(610);
    expect(res.summary.putWall).toBe(590);
    expect(res.summary.maxPain).toBeGreaterThanOrEqual(590);
    expect(res.summary.expectedMovePts).toBeGreaterThan(4);
    expect(res.summary.totalCallVol).toBe(30000);
    expect(res.analytics.buckets.zeroDte.length).toBeGreaterThan(0);
    expect(res.analytics.ivSkew.length).toBeGreaterThan(0);
    expect(res.flowSignals[0].volOiRatio).toBeGreaterThanOrEqual(2);
    expect(res.flowSignals[0].notionalUsd).toBeGreaterThan(0);

    // Locked auto row must also be preserved by upsertAutoGexDay
    mockPrisma.gexDay.findUnique.mockResolvedValueOnce({
      date: '2026-12-10',
      symbol: 'SPY',
      uploadedBy: 'auto:cboe',
      isLocked: true,
    });
    const lockedRes = await upsertAutoGexDay({
      date: '2026-12-10',
      symbol: 'SPY',
      levels: res.levels,
      converted: res.converted,
      prismaClient: mockPrisma,
    });
    expect(lockedRes.action).toBe('skipped_manual');

    // User refresh cooldown test
    mockPrisma.gexDay.findUnique.mockResolvedValue(null);
    mockPrisma.gexDay.create.mockResolvedValue({});
    const spyFetch = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => enrichedChain,
    }));
    const first = await requestUserGexRefresh('SPY', { fetchImpl: spyFetch });
    expect(first.synced).toBe(true);
    expect(first.cooldownRemainingSec).toBe(60);

    const second = await requestUserGexRefresh('SPY', { fetchImpl: spyFetch });
    expect(second.synced).toBe(false);
    expect(second.cooldownRemainingSec).toBeGreaterThan(0);
    expect(spyFetch).toHaveBeenCalledTimes(1);
  });
});
