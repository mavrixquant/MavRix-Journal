// ============================================================================
// Webhook / EA Bridge Adapter
// Supports MT4, MT5, NinjaTrader 8, cTrader, and custom terminal EAs pushing
// closed round-trip trades directly to MavRix via a per-link Bearer token.
// ============================================================================

import { BrokerAdapterError } from './baseAdapter.js';

export const webhookAdapter = {
  id: 'webhook_bridge',

  async testAndDiscover(credentials) {
    const label = String(credentials?.platformLabel || '').trim();
    if (!label) {
      throw new BrokerAdapterError(
        'MISSING_LABEL',
        'Enter a platform or firm label for your Bridge account (e.g. FTMO MT5 #88412).'
      );
    }

    const balance = Number(credentials?.balance ?? 0);
    if (!Number.isFinite(balance) || balance < 0) {
      throw new BrokerAdapterError('INVALID_BALANCE', 'Starting balance must be a non-negative number.');
    }

    const accountType = credentials?.accountType === 'Demo' ? 'Demo' : 'Live';
    const currency = ['USD', 'EUR', 'GBP', 'INR'].includes(credentials?.currency)
      ? credentials.currency
      : 'USD';

    const slug = label
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 48) || 'terminal';

    return {
      accounts: [
        {
          externalAccountId: `bridge_${slug}`,
          externalAccountName: label,
          accountType,
          balance,
          currency,
        },
      ],
      providerMeta: {
        platformLabel: label,
        mode: 'push_webhook',
      },
    };
  },

  async fetchActivity() {
    // Webhook links are push-driven; manual sync checks heartbeat status safely.
    return {
      executions: [],
      closedTrades: [],
      highWaterMark: new Date().toISOString(),
    };
  },
};
