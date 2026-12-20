import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.stubEnv('DATABASE_URL', 'postgresql://test:test@localhost:5432/test');
vi.stubEnv('JWT_ACCESS_SECRET', 'test-secret');
vi.stubEnv('JWT_REFRESH_SECRET', 'test-refresh-secret');
vi.stubEnv('NODE_ENV', 'test');
vi.stubEnv('OANDA_CLIENT_ID', 'oanda-client-1');
vi.stubEnv('OANDA_CLIENT_SECRET', 'oanda-secret-1');
vi.stubEnv('APP_URL', 'https://journal.example.com');

const { getBrokerAdapter, getProviderMeta } = await import('./registry.js');
const { buildBridgeTemplates } = await import('./bridgeTemplates.js');
const {
  createOAuthAuthorizationSession,
  handleOAuthCallback,
  consumeOAuthResult,
} = await import('./oauthProviders.js');

describe('Wave 2 Broker Adapters, Commercial Stubs, Bridge Templates & OAuth', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('registers free OAuth/API providers alongside existing adapters', () => {
    for (const id of ['oanda', 'ctrader', 'schwab', 'tastytrade', 'projectx', 'ibkr_flex', 'tradovate', 'webhook_bridge']) {
      const adapter = getBrokerAdapter(id);
      expect(adapter).toBeTruthy();
      expect(typeof adapter.testAndDiscover).toBe('function');
      expect(typeof adapter.fetchActivity).toBe('function');
      expect(getProviderMeta(id)).toBeTruthy();
    }
  });

  it('isolates commercial vendor stubs (rithmic, tradovate_prop) with clear free alternatives', async () => {
    const rithmic = getBrokerAdapter('rithmic');
    await expect(rithmic.testAndDiscover()).rejects.toMatchObject({
      code: 'COMMERCIAL_VENDOR_FEE_REQUIRED',
      status: 501,
    });
    await expect(rithmic.fetchActivity()).rejects.toThrow(/NinjaTrader 8 Bridge|PDF/i);

    const tradovateProp = getBrokerAdapter('tradovate_prop');
    await expect(tradovateProp.testAndDiscover()).rejects.toMatchObject({
      code: 'COMMERCIAL_VENDOR_FEE_REQUIRED',
      status: 501,
    });
    await expect(tradovateProp.fetchActivity()).rejects.toThrow(/PDF\/CSV|MT5/i);
  });

  it('generates ready-to-paste MT5, MT4, NinjaTrader 8, and Universal webhook templates', () => {
    const templates = buildBridgeTemplates({
      webhookUrl: 'https://mavrix.app/api/brokers/webhook',
      token: 'tok_bridge_123',
    });
    const ids = templates.map((t) => t.id);
    expect(ids).toEqual(['mt5', 'mt4', 'nt8', 'universal']);
    for (const tpl of templates) {
      expect(tpl.code).toContain('https://mavrix.app/api/brokers/webhook');
      expect(tpl.code).toContain('tok_bridge_123');
      expect(Array.isArray(tpl.instructions)).toBe(true);
      expect(tpl.instructions.length).toBeGreaterThan(0);
    }
  });

  it('creates single-use OAuth state, validates CSRF nonce cookie, exchanges code, and consumes result once', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        access_token: 'oanda_access_abc',
        refresh_token: 'oanda_refresh_xyz',
        expires_in: 3600,
      }),
    });

    const session = createOAuthAuthorizationSession({
      userId: 'user-1',
      provider: 'oanda',
      openerOrigin: 'https://journal.example.com',
      req: { protocol: 'https', get: () => 'journal.example.com' },
    });

    expect(session.supported).toBe(true);
    expect(session.configured).toBe(true);
    expect(session.redirectUri).toBe('https://journal.example.com/api/brokers/oauth/oanda/callback');
    expect(session.authorizeUrl).toContain('client_id=oanda-client-1');

    // CSRF mismatch fails even if state was known — note state is single-use
    const badNonce = await handleOAuthCallback({
      provider: 'oanda',
      code: 'auth_code_1',
      state: session.state,
      nonceCookie: 'wrong_nonce',
    });
    expect(badNonce.ok).toBe(false);
    expect(badNonce.error).toMatch(/CSRF cookie mismatch/i);

    // Reusing already-consumed state fails
    const replay = await handleOAuthCallback({
      provider: 'oanda',
      code: 'auth_code_1',
      state: session.state,
      nonceCookie: session.nonce,
    });
    expect(replay.ok).toBe(false);

    // Fresh session completes exchange cleanly
    const session2 = createOAuthAuthorizationSession({
      userId: 'user-1',
      provider: 'oanda',
      openerOrigin: 'https://journal.example.com',
      req: { protocol: 'https', get: () => 'journal.example.com' },
    });

    const okCb = await handleOAuthCallback({
      provider: 'oanda',
      code: 'auth_code_2',
      state: session2.state,
      nonceCookie: session2.nonce,
    });
    expect(okCb.ok).toBe(true);
    expect(okCb.resultKey).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // Wrong user cannot consume another user's OAuth token
    expect(consumeOAuthResult('other-user', okCb.resultKey)).toBeNull();

    const tokens = consumeOAuthResult('user-1', okCb.resultKey);
    expect(tokens).toMatchObject({
      provider: 'oanda',
      accessToken: 'oanda_access_abc',
      refreshToken: 'oanda_refresh_xyz',
    });
    // Single-use consume
    expect(consumeOAuthResult('user-1', okCb.resultKey)).toBeNull();
  });
});
