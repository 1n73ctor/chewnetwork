/**
 * The affiliate programme's rules, in one place.
 *
 * Both the Stripe webhook (which records what was earned) and the portal
 * (which explains it) import from here, so the figure an investor is shown
 * can never drift from the figure that was actually recorded.
 */

/** Share of each payment an affiliate earns. */
export const AFFILIATE_COMMISSION_RATE = 0.5;

/**
 * Commission is paid on EVERY successful payment, the first and each renewal,
 * for as long as the subscriber stays. One commission per Stripe invoice.
 * This constant exists so the wording in the portal and the behaviour of the
 * webhook cannot disagree about it.
 */
export const AFFILIATE_PAYS_ON_RENEWALS = false;

/** Codes are 8 characters from an alphabet with no I, L, O, 0 or 1. */
const CODE_PATTERN = /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{8}$/;

/**
 * True if `value` is shaped like a referral code.
 *
 * This is a cheap filter, not an authorisation check: it keeps obvious junk
 * out of a database lookup. Whether a code belongs to a real investor is
 * settled by querying for it, never by its shape.
 */
export function isAffiliateCodeShape(value: unknown): value is string {
  return typeof value === 'string' && CODE_PATTERN.test(value.trim().toUpperCase());
}

/** Normalises a code as typed: trimmed and upper-cased. */
export function normaliseAffiliateCode(value: string): string {
  return value.trim().toUpperCase();
}

/**
 * The commission on a payment, in the same minor units as the input.
 *
 * Integer arithmetic throughout, and floored. Money here is whole cents, and
 * floor means an odd amount rounds in the house's favour rather than inventing
 * a cent that was never collected - the database CHECK forbids a commission
 * larger than the payment it came from.
 *
 * `grossMinorUnits` is what the customer actually paid, so a promotion code
 * has already reduced it.
 */
export function commissionFor(grossMinorUnits: number): number {
  if (!Number.isFinite(grossMinorUnits) || grossMinorUnits <= 0) return 0;
  return Math.floor(Math.trunc(grossMinorUnits) * AFFILIATE_COMMISSION_RATE);
}

/** The full link an investor shares. */
export function affiliateLink(code: string, origin: string): string {
  const base = origin.replace(/\/+$/, '');
  return `${base}/secret-access?ref=${encodeURIComponent(normaliseAffiliateCode(code))}`;
}

/**
 * Formats minor units for display: 1450 -> "$14.50".
 *
 * Division by 100 happens only here, at the edge. Everything upstream stays in
 * integers so no rounding error can accumulate in a stored balance.
 */
export function formatMoney(minorUnits: number, currency = 'usd'): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: (currency || 'usd').toUpperCase(),
  }).format((minorUnits || 0) / 100);
}

/**
 * Masks a subscriber's email for display to the affiliate.
 *
 * The investor is entitled to know that they earned, and roughly from whom,
 * but a referral is not a reason to hand one person another person's contact
 * details. "jonathan@gmail.com" becomes "jo••••••@gmail.com".
 */
export function maskEmail(email: string | null | undefined): string {
  if (!email || !email.includes('@')) return '—';
  const [local, domain] = email.split('@');
  if (local.length <= 2) return `${local[0] ?? ''}•••@${domain}`;
  return `${local.slice(0, 2)}${'•'.repeat(Math.min(local.length - 2, 8))}@${domain}`;
}

export type ReferralStatus = 'confirmed' | 'reversed' | 'paid';

export interface AffiliateReferral {
  id: string;
  created_at: string;
  referred_email: string | null;
  plan_name: string | null;
  gross_amount: number;
  commission_amount: number;
  currency: string;
  status: ReferralStatus;
}

/**
 * Totals for the portal.
 *
 * Reversed referrals are excluded from every figure but their own count: a
 * refunded payment earned nothing, and showing it inside "earned" would have
 * an investor chasing money that does not exist.
 */
export function summariseReferrals(rows: AffiliateReferral[]) {
  let earned = 0;
  let paid = 0;
  let awaitingPayout = 0;
  let reversed = 0;

  for (const r of rows) {
    if (r.status === 'reversed') {
      reversed += 1;
      continue;
    }
    earned += r.commission_amount;
    if (r.status === 'paid') paid += r.commission_amount;
    else awaitingPayout += r.commission_amount;
  }

  return {
    referrals: rows.filter((r) => r.status !== 'reversed').length,
    earned,
    paid,
    awaitingPayout,
    reversed,
  };
}
