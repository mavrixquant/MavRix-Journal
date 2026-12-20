import { BROKER_PROVIDER_MAP } from '@mavrix/shared';
import { BrokerAdapterError } from './baseAdapter.js';
import { projectxAdapter } from './projectxAdapter.js';
import { ibkrFlexAdapter } from './ibkrFlexAdapter.js';
import { tradovateAdapter } from './tradovateAdapter.js';
import { webhookAdapter } from './webhookAdapter.js';
import { oandaAdapter } from './oandaAdapter.js';
import { ctraderAdapter } from './ctraderAdapter.js';
import { schwabAdapter } from './schwabAdapter.js';
import { tastytradeAdapter } from './tastytradeAdapter.js';
import { rithmicStubAdapter, tradovatePropStubAdapter } from './vendorStubAdapter.js';

const ADAPTERS = Object.freeze({
  projectx: projectxAdapter,
  ibkr_flex: ibkrFlexAdapter,
  tradovate: tradovateAdapter,
  webhook_bridge: webhookAdapter,
  oanda: oandaAdapter,
  ctrader: ctraderAdapter,
  schwab: schwabAdapter,
  tastytrade: tastytradeAdapter,
  rithmic: rithmicStubAdapter,
  tradovate_prop: tradovatePropStubAdapter,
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
