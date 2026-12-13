import { BROKER_PROVIDER_MAP } from '@mavrix/shared';
import { BrokerAdapterError } from './baseAdapter.js';
import { projectxAdapter } from './projectxAdapter.js';
import { ibkrFlexAdapter } from './ibkrFlexAdapter.js';
import { tradovateAdapter } from './tradovateAdapter.js';
import { webhookAdapter } from './webhookAdapter.js';

const ADAPTERS = Object.freeze({
  projectx: projectxAdapter,
  ibkr_flex: ibkrFlexAdapter,
  tradovate: tradovateAdapter,
  webhook_bridge: webhookAdapter,
});

export function getBrokerAdapter(provider) {
  const adapter = ADAPTERS[provider];
  if (!adapter) {
    throw new BrokerAdapterError('UNSUPPORTED_PROVIDER', `Unsupported broker provider: ${provider}`);
  }
  return adapter;
}

export function getProviderMeta(provider) {
  return BROKER_PROVIDER_MAP[provider] || null;
}
