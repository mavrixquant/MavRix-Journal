import {
  FOREX_PROPFIRES,
  FUTURES_PROPFIRES,
  getSelectablePropFirms as getSharedSelectablePropFirms,
} from '@/shared/data/propFirmsData';

export function getSelectablePropFirms(type) {
  return getSharedSelectablePropFirms(type);
}

export { FOREX_PROPFIRES, FUTURES_PROPFIRES };