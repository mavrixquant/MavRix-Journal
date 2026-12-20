// ============================================================================
// Commercial Vendor Slot Adapter Stubs (Rithmic Direct / Tradovate Prop OAuth)
// Isolates commercial vendor APIs behind clear capability errors without fake data.
// ============================================================================

import { BrokerAdapterError } from './baseAdapter.js';

export function createVendorStubAdapter(id, label, alternativeHint) {
  return {
    id,
    async testAndDiscover() {
      throw new BrokerAdapterError(
        'COMMERCIAL_VENDOR_FEE_REQUIRED',
        `${label} direct sync requires commercial API vendor registration. ${alternativeHint}`,
        { status: 501 }
      );
    },
    async fetchActivity() {
      throw new BrokerAdapterError(
        'COMMERCIAL_VENDOR_FEE_REQUIRED',
        `${label} direct sync requires commercial API vendor registration. ${alternativeHint}`,
        { status: 501 }
      );
    },
  };
}

export const rithmicStubAdapter = createVendorStubAdapter(
  'rithmic',
  'Rithmic Direct RProtocol',
  'Use the NinjaTrader 8 Bridge or upload Rithmic / Apex PDF & CSV statements free today.'
);

export const tradovatePropStubAdapter = createVendorStubAdapter(
  'tradovate_prop',
  'Tradovate Prop Partner OAuth',
  'Upload your Tradovate Performance PDF/CSV or sync TopstepX / MT5 EA Bridge free today.'
);
