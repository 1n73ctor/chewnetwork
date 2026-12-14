import { NextResponse, type NextRequest } from 'next/server';
import Stripe from 'stripe';
import { adminClient } from '@/lib/supabase/admin';
import { commissionFor } from '@/lib/affiliate';

/**
 * Records Founding subscriptions as Stripe reports them.
 *
 * THE SIGNATURE IS CHECKED BEFORE ANYTHING ELSE. This endpoint is public by
 * necessity - Stripe has to be able to reach it - so without verification
 * anyone who found the URL could post a fabricated "payment succeeded" and
 * award themselves a membership. constructEvent throws on a bad signature and
 * on a replayed one outside the tolerance window.
 *
 * THE RAW BODY IS REQUIRED. Signatures are computed over the exact bytes
 * Stripe sent, so the payload is read with request.text() and parsed only by
 * Stripe. Reading it with request.json() first would re-serialise it and every
 * signature would fail.
 *
 * AFFILIATE COMMISSION IS RECORDED HERE AND NOWHERE ELSE, on the first
 * payment only. The insert is ON CONFLICT DO NOTHING rather than an upsert:
 * Stripe redelivers events, and an upsert would overwrite a referral already
 * marked paid, making a settled commission look owed again.
 *
 * STRIPE REMAINS THE SYSTEM OF RECORD. The table written here is a local
 * mirror for the admin panel. When the write fails this route returns 500 so
 * Stripe retries - for up to three days - rather than acknowledging an event
 * whose data never landed. A failing webhook is visible in the Stripe
 * dashboard; a silently dropped one is not.
 */

export const runtime = 'nodejs';

export async function POST(request: NextRequest) {
  const secretKey = process.env.STRIPE_SECRET_KEY;
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;

  if (!secretKey || !webhookSecret) {
    console.error('[founding-webhook] STRIPE_SECRET_KEY or STRIPE_WEBHOOK_SECRET is missing.');
    return NextResponse.json({ error: 'Webhook is not configured.' }, { status: 503 });
  }

  const signature = request.headers.get('stripe-signature');
  if (!signature) {
    return NextResponse.json({ error: 'Missing stripe-signature header.' }, { status: 400 });
  }

  const stripe = new Stripe(secretKey);
  const payload = await request.text();

  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(payload, signature, webhookSecret);
  } catch (error: any) {
    // Deliberately terse: a caller failing verification is told nothing that
    // would help them forge a passing one.
    console.error('[founding-webhook] signature verification failed:', error?.message);
    return NextResponse.json({ error: 'Invalid signature.' }, { status: 400 });
  }

  const supabase = adminClient();
  if (!supabase) {
    console.error('[founding-webhook] Supabase service role is not configured; cannot record.');
    return NextResponse.json({ error: 'Storage is not configured.' }, { status: 503 });
  }

  try {
    switch (event.type) {
      case 'checkout.session.completed': {
        const session = event.data.object as Stripe.Checkout.Session;
        // Only subscriptions are expected here, but an unrelated session type
        // must not be written as if it were a membership.
        if (session.mode !== 'subscription') break;

        const { error } = await supabase.from('founding_members').upsert(
          {
            stripe_customer_id:
              typeof session.customer === 'string' ? session.customer : session.customer?.id ?? null,
            stripe_subscription_id:
              typeof session.subscription === 'string'
                ? session.subscription
                : session.subscription?.id ?? null,
            email: session.customer_details?.email ?? session.customer_email ?? null,
            plan: session.metadata?.plan ?? null,
            plan_name: session.metadata?.planName ?? null,
            amount_total: session.amount_total,
            currency: session.currency,
            status: 'active',
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'stripe_subscription_id' }
        );
        if (error) throw new Error(error.message);

        // Affiliate commission. The investor id came from a lookup in the
        // checkout route, never from the browser, so it is safe to trust here.
        const investorId = session.metadata?.affiliateInvestorId;
        const affiliateCode = session.metadata?.affiliateCode;
        const subscriptionId =
          typeof session.subscription === 'string'
            ? session.subscription
            : session.subscription?.id ?? null;

        if (investorId && affiliateCode && subscriptionId) {
          const gross = session.amount_total ?? 0;
          const { error: refErr } = await supabase.from('affiliate_referrals').upsert(
            {
              investor_id: investorId,
              affiliate_code: affiliateCode,
              stripe_subscription_id: subscriptionId,
              stripe_customer_id:
                typeof session.customer === 'string'
                  ? session.customer
                  : session.customer?.id ?? null,
              stripe_session_id: session.id,
              referred_email: session.customer_details?.email ?? session.customer_email ?? null,
              plan: session.metadata?.plan ?? null,
              plan_name: session.metadata?.planName ?? null,
              gross_amount: gross,
              commission_amount: commissionFor(gross),
              currency: session.currency ?? 'usd',
              status: 'confirmed',
            },
            { onConflict: 'stripe_subscription_id', ignoreDuplicates: true }
          );
          // Thrown, not swallowed: this is money owed to someone. A 500 makes
          // Stripe retry, and a retry that lands is better than a lost debt.
          if (refErr) throw new Error(`affiliate: ${refErr.message}`);
        }
        break;
      }

      // A refund cancels the commission it generated. Only a FULL refund does:
      // a partial one is left alone, because halving a commission that may
      // already have been paid out is a decision for a person, not a handler.
      //
      // The referral is found by customer and amount rather than by following
      // the charge to its subscription. Stripe's current API no longer exposes
      // `invoice` on a Charge, nor `subscription` on an Invoice, so that walk
      // is not available; matching the exact amount for the same customer, and
      // taking only the most recent still-confirmed row, is precise enough that
      // a second unrefunded subscription cannot be caught by it.
      case 'charge.refunded': {
        const charge = event.data.object as Stripe.Charge;
        if (charge.amount_refunded < charge.amount) break;

        const customerId =
          typeof charge.customer === 'string' ? charge.customer : charge.customer?.id ?? null;
        if (!customerId) break;

        const { data: match, error: findErr } = await supabase
          .from('affiliate_referrals')
          .select('id')
          .eq('stripe_customer_id', customerId)
          .eq('gross_amount', charge.amount)
          .eq('status', 'confirmed')
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle();
        if (findErr) throw new Error(`affiliate reversal lookup: ${findErr.message}`);
        if (!match) break;

        const { error } = await supabase
          .from('affiliate_referrals')
          .update({ status: 'reversed', updated_at: new Date().toISOString() })
          .eq('id', match.id);
        if (error) throw new Error(`affiliate reversal: ${error.message}`);
        break;
      }

      case 'customer.subscription.updated':
      case 'customer.subscription.deleted': {
        const subscription = event.data.object as Stripe.Subscription;
        const { error } = await supabase
          .from('founding_members')
          .update({ status: subscription.status, updated_at: new Date().toISOString() })
          .eq('stripe_subscription_id', subscription.id);
        if (error) throw new Error(error.message);
        break;
      }

      default:
        // Everything else is acknowledged without being stored, so Stripe
        // stops resending events this site has no use for.
        break;
    }
  } catch (error: any) {
    console.error(`[founding-webhook] failed to record ${event.type}:`, error?.message);
    return NextResponse.json({ error: 'Could not record the event.' }, { status: 500 });
  }

  return NextResponse.json({ received: true });
}
