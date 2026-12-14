import { NextResponse, type NextRequest } from 'next/server';
import Stripe from 'stripe';
import { FOUNDING_PLANS, isFoundingPlanId, isLiveKey } from '@/lib/stripe/founding';
import { adminClient } from '@/lib/supabase/admin';
import { isAffiliateCodeShape, normaliseAffiliateCode } from '@/lib/affiliate';

/**
 * Starts a Stripe Checkout session for a Founding plan.
 *
 * Checkout is hosted by Stripe on purpose: no card number ever reaches this
 * site, so the PCI surface stays Stripe's rather than ours. This route only
 * names a price and hands back a URL to redirect to.
 *
 * THE PRICE IS NEVER TAKEN FROM THE REQUEST. The browser sends a plan id and
 * nothing else; the amount comes from the Price ID in the environment. A route
 * that accepted an amount from the client would let anyone subscribe for a
 * penny by editing the request.
 *
 * A REFERRAL CODE IS RESOLVED HERE, NOT TRUSTED. The browser may send `ref`,
 * but it is looked up against the investors table before it goes anywhere
 * near Stripe, and only the investor's own id is carried forward. An unknown
 * or malformed code is dropped silently and the sale continues: a customer
 * must never be blocked from paying because someone mistyped a link.
 *
 * Misconfiguration returns 503 with a message that says what is missing,
 * rather than a generic failure or - far worse - a silent success. There is no
 * fallback: without a key and a price there is no way to take a payment, and
 * pretending otherwise would strand a customer mid-purchase.
 */

export const runtime = 'nodejs';

export async function POST(request: NextRequest) {
  const secretKey = process.env.STRIPE_SECRET_KEY;
  if (!secretKey) {
    return NextResponse.json(
      {
        error:
          'Payments are not configured on this deployment (STRIPE_SECRET_KEY is missing), so checkout cannot start.',
      },
      { status: 503 }
    );
  }

  let body: { plan?: unknown; ref?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
  }

  if (!isFoundingPlanId(body.plan)) {
    return NextResponse.json({ error: 'Unknown plan.' }, { status: 400 });
  }

  const plan = FOUNDING_PLANS[body.plan];
  const priceId = process.env[plan.priceEnv];
  if (!priceId) {
    return NextResponse.json(
      {
        error: `${plan.name} has no Stripe price configured (${plan.priceEnv} is missing), so checkout cannot start.`,
      },
      { status: 503 }
    );
  }

  // Resolve the referral, if there is one. Failures here are never fatal -
  // the worst outcome is an unattributed sale, which is far better than a
  // refused one.
  let affiliate: { investorId: string; code: string } | null = null;
  if (typeof body.ref === 'string' && isAffiliateCodeShape(body.ref)) {
    const code = normaliseAffiliateCode(body.ref);
    const supabase = adminClient();
    if (supabase) {
      const { data, error } = await supabase
        .from('investors')
        .select('id, account_status')
        .eq('affiliate_code', code)
        .maybeSingle();
      // A deactivated investor keeps their link but stops earning from it.
      if (!error && data && data.account_status === 'active') {
        affiliate = { investorId: data.id, code };
      }
    }
  }

  // The origin the customer is actually on, so a deploy preview returns to
  // itself instead of bouncing the customer to production mid-purchase.
  const origin =
    request.headers.get('origin') ||
    process.env.NEXT_PUBLIC_SITE_URL ||
    new URL(request.url).origin;

  const stripe = new Stripe(secretKey);

  try {
    const session = await stripe.checkout.sessions.create({
      mode: 'subscription',
      line_items: [{ price: priceId, quantity: 1 }],
      success_url: `${origin}/secret-access/success?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}/secret-access?checkout=cancelled`,
      allow_promotion_codes: true,
      // Carried through to the webhook, which otherwise only sees a price id.
      metadata: {
        plan: plan.id,
        planName: plan.name,
        ...(affiliate
          ? { affiliateInvestorId: affiliate.investorId, affiliateCode: affiliate.code }
          : {}),
      },
      subscription_data: {
        metadata: {
          plan: plan.id,
          planName: plan.name,
          ...(affiliate
            ? { affiliateInvestorId: affiliate.investorId, affiliateCode: affiliate.code }
            : {}),
        },
      },
    });

    if (!session.url) {
      return NextResponse.json(
        { error: 'Stripe did not return a checkout URL.' },
        { status: 502 }
      );
    }

    return NextResponse.json({ url: session.url, live: isLiveKey(secretKey) });
  } catch (error: any) {
    // Stripe's own message is the useful one here (an archived price, a key
    // from the wrong mode), so it is passed through rather than swallowed.
    return NextResponse.json(
      { error: error?.message || 'Stripe refused to start the checkout session.' },
      { status: 400 }
    );
  }
}
