import { z } from 'zod';

/* ============================================================================
   Billing & Tier Entitlements — 100% Free-Resource Mode
   Live card checkout providers (Stripe / Razorpay) sit behind clean adapter
   slots; active grants work via Promo/Invite Codes + Admin Pro Grant.
   ============================================================================ */

export const PLAN_TIERS = {
  free: {
    id: 'free',
    name: 'Free Core',
    monthlyPriceUsd: 0,
    annualPriceUsd: 0,
    badge: 'Free Forever',
    tagline: 'Daily trading journal, broker CSV & API sync, playbooks, and desk calculators.',
    highlights: [
      'Unlimited manual & CSV trade imports',
      'Core dashboard, calendar heatmap & equity analytics',
      'Daily notebook, pre-trade checklists & playbooks',
      '25+ futures, forex & options calculators',
      'Economic calendar, market sessions & trader chat',
    ],
  },
  pro: {
    id: 'pro',
    name: 'Pro Quant & Replay',
    monthlyPriceUsd: 29,
    annualPriceUsd: 24,
    badge: 'Pro Suite',
    tagline: 'Universal multi-asset market replay, GEX analytics, Pro Charting & Monte Carlo.',
    highlights: [
      'Everything in Free Core',
      'Multi-TF Replay Backtester (1m–1d across Futures, FX, Crypto, Equities)',
      'Scale-ins, partial closes, auto-BE, trailing stops & prop challenge simulator',
      'GEX / DEX / Term Structure analytics (CBOE Delayed) & Chart overlays',
      'Pro Quant Lab, Monte Carlo 100k paths, MAE/MFE & Tilt Forensics',
    ],
  },
};

export const PLAN_FEATURE_MATRIX = [
  { feature: 'Daily Trade Journal & CSV Imports', category: 'Journal', free: 'Unlimited', pro: 'Unlimited' },
  { feature: 'Broker & Crypto Exchange Sync', category: 'Execution', free: '1 Account', pro: 'Up to 25 Accounts' },
  { feature: 'Playbooks & Pre-Trade Checklists', category: 'Discipline', free: 'Included', pro: 'Included' },
  { feature: 'Shared Mentor Reports', category: 'Collaboration', free: 'Up to 3 active', pro: 'Unlimited + Seal' },
  { feature: 'Replay Backtester & Prop Simulator', category: 'Backtesting', free: 'Preview only', pro: 'Full Multi-Asset + 3-Pane' },
  { feature: 'Pro Multi-Chart Terminal & Orderflow', category: 'Charts', free: '—', pro: 'Full 18+ Indicators & Profile' },
  { feature: 'Monte Carlo & Quant Forensics Lab', category: 'Quant', free: '—', pro: 'Full Access' },
  { feature: 'GEX / DEX / Volatility Skew Suite', category: 'Options Flow', free: '—', pro: 'CBOE Daily + History' },
];

export const BILLING_PROVIDERS = ['manual_admin', 'promo_code', 'stripe_stub', 'razorpay_stub'];
export const BILLING_CYCLES = ['monthly', 'annual', 'lifetime'];

export const redeemPromoSchema = z.object({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .min(3, 'Enter a valid promo code')
    .max(40, 'Promo code is too long')
    .regex(/^[A-Z0-9_-]+$/, 'Codes can only contain letters, numbers, dashes, and underscores'),
});

export const checkoutIntentSchema = z.object({
  tier: z.enum(['pro']).default('pro'),
  billingCycle: z.enum(['monthly', 'annual']).default('monthly'),
  note: z.string().trim().max(400).optional(),
});

export const adminPromoCreateSchema = z.object({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .min(3)
    .max(40)
    .regex(/^[A-Z0-9_-]+$/, 'Use A-Z, 0-9, -, _'),
  plan: z.enum(['pro']).default('pro'),
  durationDays: z.number().int().min(1).max(3650).nullable().optional(),
  maxUses: z.number().int().min(1).max(100000).default(25),
  expiresAt: z.string().datetime().nullable().optional(),
  note: z.string().trim().max(240).optional(),
});

export const adminPromoUpdateSchema = z.object({
  isActive: z.boolean().optional(),
  maxUses: z.number().int().min(1).max(100000).optional(),
  expiresAt: z.string().datetime().nullable().optional(),
  note: z.string().trim().max(240).optional(),
});
