/**
 * The two Founding plans, and the Stripe wiring they need.
 *
 * Price IDs live in the environment rather than in code. A price is created in
 * the Stripe dashboard and differs between test and live mode, so hard-coding
 * one guarantees the wrong mode somewhere. Reading them from the environment
 * also means a test key with test prices behaves exactly like live without a
 * code change - the key decides which world the request lands in.
 *
 * Nothing here is imported by client code: the secret key must never reach the
 * browser.
 */

export type FoundingPlanId = 'founding-basic' | 'founding-standard';

export interface FoundingPlan {
  id: FoundingPlanId;
  name: string;
  /** The env var holding this plan's Stripe Price ID. */
  priceEnv: string;
}

export const FOUNDING_PLANS: Record<FoundingPlanId, FoundingPlan> = {
  'founding-basic': {
    id: 'founding-basic',
    name: 'Founding Basic',
    priceEnv: 'STRIPE_PRICE_FOUNDING_BASIC',
  },
  'founding-standard': {
    id: 'founding-standard',
    name: 'Founding Standard',
    priceEnv: 'STRIPE_PRICE_FOUNDING_STANDARD',
  },
};

export function isFoundingPlanId(value: unknown): value is FoundingPlanId {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(FOUNDING_PLANS, value);
}

/**
 * True when the key is a live-mode key, taking real money.
 *
 * Matches on the `_live_` segment rather than an `sk_live_` prefix, because a
 * RESTRICTED key is `rk_live_...` and is every bit as live. Checking only the
 * `sk_` form reported a live restricted key as test mode - precisely the
 * mistake that lets someone believe they are safely testing while real cards
 * are being charged.
 *
 * Stripe's own prefixes are the only reliable signal; no API call is cheaper.
 */
export function isLiveKey(secretKey: string | undefined): boolean {
  return Boolean(secretKey && /^[a-z]+_live_/.test(secretKey));
}
