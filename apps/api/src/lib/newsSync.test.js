import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('./prisma.js', () => ({
  prisma: {
    marketNewsItem: {
      createMany: vi.fn().mockResolvedValue({ count: 0 }),
      deleteMany: vi.fn().mockResolvedValue({ count: 0 }),
    },
  },
}));

vi.mock('./broadcaster.js', () => ({
  broadcastToAll: vi.fn(),
}));

const {
  PUBLIC_NEWS_FEEDS,
  stripHtmlAndDecode,
  sanitizeSafeHttpUrl,
  canonicalizeNewsUrl,
  parseRssXml,
  deduplicateNewsBatch,
  computeCooldownMs,
  runNewsSyncOnce,
  resetNewsSyncStateForTests,
  getNewsSyncStatus,
} = await import('./newsSync.js');

describe('newsSync free RSS pipeline', () => {
  beforeEach(() => {
    resetNewsSyncStateForTests();
    vi.clearAllMocks();
  });

  it('uses verified free feeds across all asset classes without broken endpoints', () => {
    const urls = PUBLIC_NEWS_FEEDS.map((f) => f.url);
    expect(urls.some((u) => u.includes('fxstreet.com'))).toBe(false);
    expect(urls.some((u) => u.includes('coindesk.com'))).toBe(false);
    expect(urls.some((u) => u.includes('investinglive.com'))).toBe(true);

    const categories = new Set(PUBLIC_NEWS_FEEDS.map((f) => f.defaultCategory));
    expect(categories.has('macro')).toBe(true);
    expect(categories.has('central_bank')).toBe(true);
    expect(categories.has('forex')).toBe(true);
    expect(categories.has('equities')).toBe(true);
    expect(categories.has('crypto')).toBe(true);
  });

  it('strips HTML, scripts, styles, and double-encoded tags safely', () => {
    const raw =
      '<script>alert(1)</script><style>body{}</style>&lt;p&gt;Fed &amp; ECB hold rates&lt;/p&gt;';
    expect(stripHtmlAndDecode(raw)).toBe('Fed & ECB hold rates');
  });

  it('validates safe HTTP/HTTPS URLs and strips tracking query params', () => {
    expect(sanitizeSafeHttpUrl('javascript:alert(1)')).toBeNull();
    expect(sanitizeSafeHttpUrl('https://user:pass@example.com/news')).toBeNull();
    expect(
      canonicalizeNewsUrl(
        'https://example.com/story/?utm_source=rss&b=2&fbclid=xyz&a=1#section'
      )
    ).toBe('https://example.com/story?a=1&b=2');
  });

  it('parses RSS aggregator items and cleans echoed summary and publisher suffix', () => {
    const xml = `
      <rss><channel>
        <item>
          <title>S&amp;P 500 climbs after CPI print - Reuters</title>
          <link>https://news.google.com/rss/articles/abc?utm_medium=rss</link>
          <description>&lt;a href="https://example.com"&gt;S&amp;amp;P 500 climbs after CPI print&lt;/a&gt; Reuters</description>
          <source>Reuters</source>
          <pubDate>Fri, 18 Dec 2026 14:00:00 GMT</pubDate>
        </item>
      </channel></rss>
    `;
    const items = parseRssXml(xml, {
      source: 'Markets Wire',
      defaultCategory: 'macro',
      isAggregator: true,
      fallback: true,
    });
    expect(items).toHaveLength(1);
    expect(items[0].source).toBe('Reuters');
    expect(items[0].title).toBe('S&P 500 climbs after CPI print');
    expect(items[0].summary).toBe('');
    expect(items[0].impact).toBe('high');
    expect(items[0].symbols).toContain('ES');
  });

  it('prefers primary wires over fallback aggregators when deduplicating by title/URL', () => {
    const dupes = [
      {
        externalId: 'fb1',
        title: 'Federal Reserve holds benchmark rate steady after FOMC meeting',
        url: 'https://news.google.com/rss/1',
        source: 'Markets Wire',
        publishedAt: new Date('2026-12-18T19:00:00Z'),
        _fallback: true,
      },
      {
        externalId: 'pri1',
        title: 'Federal Reserve holds benchmark rate steady after FOMC meeting',
        url: 'https://www.cnbc.com/fed-rate-decision',
        source: 'CNBC Economy',
        publishedAt: new Date('2026-12-18T18:59:00Z'),
        _fallback: false,
      },
    ];
    const deduped = deduplicateNewsBatch(dupes);
    expect(deduped).toHaveLength(1);
    expect(deduped[0].source).toBe('CNBC Economy');
    expect('_fallback' in deduped[0]).toBe(false);
  });

  it('computes adaptive cooldowns for 429, 403, and generic failures', () => {
    expect(computeCooldownMs(429, 1, '120')).toBe(120_000);
    expect(computeCooldownMs(429, 1)).toBe(10 * 60_000);
    expect(computeCooldownMs(403, 1)).toBe(30 * 60_000);
    expect(computeCooldownMs(500, 2)).toBe(10 * 60_000);
  });

  it('supports conditional 304 caching and cooldown skipping unless forced', async () => {
    const sampleFeed = [
      {
        id: 'test_ok',
        source: 'Test Wire',
        url: 'https://example.com/ok.xml',
        defaultCategory: 'macro',
        defaultCurrencies: ['USD'],
      },
      {
        id: 'test_429',
        source: 'Rate Limited Wire',
        url: 'https://example.com/429.xml',
        defaultCategory: 'crypto',
        defaultCurrencies: ['USD'],
      },
    ];
    const xml = `<rss><channel><item><title>USDJPY rallies toward 155 on Treasury yields</title><link>https://example.com/1</link><pubDate>Fri, 18 Dec 2026 12:00:00 GMT</pubDate></item></channel></rss>`;
    const mockPrisma = {
      marketNewsItem: {
        createMany: vi.fn().mockResolvedValue({ count: 1 }),
        deleteMany: vi.fn().mockResolvedValue({ count: 0 }),
      },
    };
    const seenHeaders = new Map();
    const fetchImpl = vi.fn(async (url, opts) => {
      seenHeaders.set(url, opts?.headers || {});
      if (url.includes('429.xml')) {
        return { ok: false, status: 429, headers: new Headers({ 'retry-after': '300' }) };
      }
      if (opts?.headers?.['If-None-Match'] === '"v1"') {
        return { ok: false, status: 304, headers: new Headers({ etag: '"v1"' }) };
      }
      return {
        ok: true,
        status: 200,
        headers: new Headers({ etag: '"v1"', 'last-modified': 'Fri, 18 Dec 2026 12:00:00 GMT' }),
        text: async () => xml,
      };
    });

    const t0 = Date.parse('2026-12-18T12:05:00Z');
    const r1 = await runNewsSyncOnce({
      feeds: sampleFeed,
      fetchImpl,
      prismaClient: mockPrisma,
      finnhubApiKey: '',
      nowMs: t0,
    });
    expect(r1.ok).toBe(true);
    expect(r1.created).toBe(1);
    expect(r1.coverage.activeSources).toBe(1);
    expect(r1.coverage.totalSources).toBe(2);

    // Second run 1 minute later: test_ok sends If-None-Match and gets 304; test_429 is skipped due to cooldown
    fetchImpl.mockClear();
    const r2 = await runNewsSyncOnce({
      feeds: sampleFeed,
      fetchImpl,
      prismaClient: mockPrisma,
      finnhubApiKey: '',
      nowMs: t0 + 60_000,
    });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(seenHeaders.get('https://example.com/ok.xml')['If-None-Match']).toBe('"v1"');
    const okEntry = r2.feeds.find((f) => f.id === 'test_ok');
    const rlEntry = r2.feeds.find((f) => f.id === 'test_429');
    expect(okEntry.notModified).toBe(true);
    expect(rlEntry.skipped).toBe(true);
    expect(getNewsSyncStatus().coverage.cooldownSources).toBe(1);

    // Forced run bypasses cooldown
    fetchImpl.mockClear();
    await runNewsSyncOnce({
      feeds: sampleFeed,
      fetchImpl,
      prismaClient: mockPrisma,
      finnhubApiKey: '',
      force: true,
      nowMs: t0 + 65_000,
    });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });
});
