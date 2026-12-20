// ============================================================================
// Pluggable Billing Provider Interface ($0/mo Free Mode)
// Active today: ManualAdminBillingProvider + PromoCodeProvider.
// Deferred slots: StripeBillingStub / RazorpayBillingStub (activated only
// when STRIPE_SECRET_KEY / RAZORPAY_KEY_SECRET are configured later).
// ============================================================================

export class BillingProvider {
  constructor(id, label) {
    this.id = id;
    this.label = label;
  }
  isConfigured() {
    return false;
  }
  async createCheckoutIntent() {
    throw new Error(`${this.label} checkout is not configured yet.`);
  }
}

export class ManualAdminBillingProvider extends BillingProvider {
  constructor() {
    super('manual_admin', 'Promo Code & Admin Activation');
  }
  isConfigured() {
    return true;
  }
  async createCheckoutIntent({ userId, tier, billingCycle, note }) {
    return {
      mode: 'manual_activation',
      provider: this.id,
      status: 'pending_activation',
      userId,
      tier,
      billingCycle,
      note: note || '',
      message: 'Upgrade request recorded. Redeem a promo code or have an admin grant Pro access.',
    };
  }
}

export class StripeBillingStub extends BillingProvider {
  constructor() {
    super('stripe_stub', 'Stripe Checkout (Deferred)');
  }
  isConfigured() {
    return Boolean(process.env.STRIPE_SECRET_KEY);
  }
}

export class RazorpayBillingStub extends BillingProvider {
  constructor() {
    super('razorpay_stub', 'Razorpay Checkout (Deferred)');
  }
  isConfigured() {
    return Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET);
  }
}

export function getActiveBillingProvider() {
  const stripe = new StripeBillingStub();
  if (stripe.isConfigured()) return stripe;
  const razorpay = new RazorpayBillingStub();
  if (razorpay.isConfigured()) return razorpay;
  return new ManualAdminBillingProvider();
}
