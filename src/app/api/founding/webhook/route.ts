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
 * AFFILIATE COMMISSION IS RECORDED HERE AND NOWHERE ELSE, on EVERY successful
 * payment for as long as the subscriber stays - the first charge and every
 * renewal alike. One row per Stripe invoice.
 *
 * THE INVOICE ID IS THE IDEMPOTENCY KEY. Stripe redelivers events, so without
 * one key per payment the same renewal would pay twice. It cannot be the
 * subscription any more, because a subscription now earns many commissions.
 * The insert is ON CONFLICT DO NOTHING rather than an upsert: an upsert would
 * overwrite a referral already marked paid, making a settled commission look
 * owed again.
 *
 * TWO EVENTS FEED IT, ON PURPOSE. invoice.payment_succeeded covers every
 * payment including the first. checkout.session.completed also records the
 * first one, keyed on the same invoice id, so whichever arrives first wins and
 * the other is discarded. That redundancy means a deployment whose webhook is
 * not yet subscribed to invoice.payment_succeeded still pays first payments
 * exactly as before, and only misses renewals.
 *
 * STRIPE REMAINS THE SYSTEM OF RECORD. The table written here is a local
 * mirror for the admin panel. When the write fails this route returns 500 so
 * Stripe retries - for up to three days - rather than acknowledging an event
 * whose data never landed. A failing webhook is visible in the Stripe
 * dashboard; a silently dropped one is not.
 */

export const runtime = 'nodejs';

/** What a commission needs, gathered from whichever event carried it. */
interface ReferralFacts {
  investorId: string;
  affiliateCode: string;
  invoiceId: string;
  subscriptionId: string | null;
  customerId: string | null;
  sessionId: string | null;
  email: string | null;
  plan: string | null;
  planName: string | null;
  /** Minor units, what the customer actually paid after any discount. */
  gross: number;
  currency: string;
}

/**
 * Writes one commission for one invoice.
 *
 * Returns quietly when the row is already there, because Stripe redelivers and
 * both handlers can reach the same invoice. The caller throws on a real error
 * so the event is retried: this is money owed to someone, and a lost write is
 * worse than a duplicate attempt that the unique index will reject anyway.
 */
async function recordCommission(
  supabase: ReturnType<typeof adminClient>,
  f: ReferralFacts
): Promise<void> {
  if (!supabase) return;

  // A fully discounted invoice takes nothing, so it earns nothing. Without
  // this a 100% promotion code would still write a zero row, and every
  // referral list would fill with payments that never happened.
  if (f.gross <= 0) return;

  const { error } = await supabase.from('affiliate_referrals').upsert(
    {
      investor_id: f.investorId,
      affiliate_code: f.affiliateCode,
      stripe_invoice_id: f.invoiceId,
      stripe_subscription_id: f.subscriptionId,
      stripe_customer_id: f.customerId,
      stripe_session_id: f.sessionId,
      referred_email: f.email,
      plan: f.plan,
      plan_name: f.planName,
      gross_amount: f.gross,
      commission_amount: commissionFor(f.gross),
      currency: f.currency,
      status: 'confirmed',
    },
    { onConflict: 'stripe_invoice_id', ignoreDuplicates: true }
  );

  if (error) throw new Error(`affiliate: ${error.message}`);
}

/** Stripe hands back either an id or the expanded object; we only want the id. */
function idOf(value: string | { id: string } | null | undefined): string | null {
  if (!value) return null;
  return typeof value === 'string' ? value : value.id ?? null;
}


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

        // Affiliate commission for the FIRST payment. The investor id came from
        // a lookup in the checkout route, never from the browser, so it is safe
        // to trust here.
        //
        // Keyed on the session's invoice, which is the same invoice that
        // invoice.payment_succeeded will carry, so whichever event lands first
        // records the payment and the other is discarded. With no invoice on
        // the session there is nothing to deduplicate against, so this is left
        // to the invoice event rather than risking a double payment.
        const investorId = session.metadata?.affiliateInvestorId;
        const affiliateCode = session.metadata?.affiliateCode;
        const invoiceId = idOf(session.invoice as string | { id: string } | null);

        if (investorId && affiliateCode && invoiceId) {
          // Thrown, not swallowed: this is money owed to someone. A 500 makes
          // Stripe retry, and a retry that lands is better than a lost debt.
          await recordCommission(supabase, {
            investorId,
            affiliateCode,
            invoiceId,
            subscriptionId: idOf(session.subscription as string | { id: string } | null),
            customerId: idOf(session.customer as string | { id: string } | null),
            sessionId: session.id,
            email: session.customer_details?.email ?? session.customer_email ?? null,
            plan: session.metadata?.plan ?? null,
            planName: session.metadata?.planName ?? null,
            gross: session.amount_total ?? 0,
            currency: session.currency ?? 'usd',
          });
        }
        break;
      }

      // EVERY payment on a referred subscription, the first and all renewals.
      //
      // The attribution rides on the SUBSCRIPTION's metadata, set when the
      // checkout session was created, and Stripe snapshots it onto each
      // invoice. A renewal has no checkout session to read it from, so without
      // that snapshot there would be no way to tell whose link earned it.
      case 'invoice.payment_succeeded': {
        const invoice = event.data.object as Stripe.Invoice;
        if (!invoice.id) break;

        const details = invoice.parent?.subscription_details ?? null;
        if (!details) break; // not a subscription invoice

        const meta = details.metadata ?? {};
        const investorId = meta.affiliateInvestorId;
        const affiliateCode = meta.affiliateCode;
        if (!investorId || !affiliateCode) break; // nobody referred this one

        await recordCommission(supabase, {
          investorId,
          affiliateCode,
          invoiceId: invoice.id,
          subscriptionId: idOf(details.subscription as string | { id: string } | null),
          customerId: idOf(invoice.customer as string | { id: string } | null),
          sessionId: null,
          email: invoice.customer_email ?? null,
          plan: meta.plan ?? null,
          planName: meta.planName ?? null,
          // amount_paid, not total: it is what Stripe actually took, so a
          // discount or an account credit reduces the commission with it.
          gross: invoice.amount_paid ?? 0,
          currency: invoice.currency ?? 'usd',
        });
        break;
      }

      // A refund cancels the commission it generated. Only a FULL refund does:
      // a partial one is left alone, because halving a commission that may
      // already have been paid out is a decision for a person, not a handler.
      //
      // The referral is found by customer and amount rather than by following
      // the charge to its invoice. Stripe's current API no longer exposes
      // `invoice` on a Charge, so that walk is not available.
      //
      // WITH RECURRING COMMISSION A CUSTOMER NOW HAS MANY ROWS OF THE SAME
      // AMOUNT - one per month. The newest still-confirmed one is reversed.
      // That is the right one: `confirmed` already excludes anything settled,
      // so this cancels an unpaid commission rather than clawing back one the
      // investor has been paid, and a refund is nearly always of the charge
      // that just happened.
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
