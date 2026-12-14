'use client';

import React, { useEffect, useState } from 'react';
import { isAffiliateCodeShape, normaliseAffiliateCode } from '@/lib/affiliate';
import Link from 'next/link';
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import { CheckIcon, LockClosedIcon } from '@heroicons/react/24/outline';

/**
 * Founding member access — the page the launch strip's "Claim your spot"
 * button leads to. It mirrors the three-step briefing on seeitcookit.com:
 * watch the briefing, accept the Insider Agreement, then pick a plan.
 *
 * Subscribing goes through Stripe Checkout, hosted by Stripe: this page sends
 * a plan id to /api/founding/checkout and follows the URL it returns. No card
 * details are entered here and no price is sent from the browser - the amount
 * comes from the Price ID held server-side, so the charge cannot be edited by
 * tampering with the request.
 *
 * The agreement tick gates the plan buttons exactly as the original does.
 * It is a deliberate speed bump, not a legal record: nothing is stored, and
 * the binding terms are accepted at checkout.
 */

const PLANS = [
  {
    id: 'founding-basic',
    name: 'Founding Basic',
    price: '$29',
    cadence: '/month',
    renews: 'Renews automatically every month until you cancel.',
    featured: true,
  },
  {
    id: 'founding-standard',
    name: 'Founding Standard',
    price: '$199',
    cadence: '/year',
    renews: 'Renews automatically every year until you cancel.',
    featured: false,
  },
];

// Identical on both plans — the price is the only difference between them.
const PLAN_FEATURES = [
  'Unlimited AI cooking videos',
  'Zero watermarks',
  'Exclusive referral link — first 25,000 members only, unlocks in your member dashboard',
  'All future features free or discounted up to 50%, with your price locked in',
  'VIP beta feedback access, unlocks in your member dashboard',
];

const AGREEMENT_POINTS = [
  {
    title: 'Your early-mover content edge',
    body: 'You get the tools before the crowd does, while the format is still uncrowded and the audience is still winnable.',
  },
  {
    title: 'A strict Founding member cap',
    body: 'Founding membership is capped at 25,000 people. Once it closes, public pricing goes to $59/month and this rate is gone for good.',
  },
  {
    title: 'An active Founding Beta',
    body: 'This is a live beta. Expect rough edges, occasional downtime, and features that change while you are using them.',
  },
  {
    title: 'You help build it',
    body: 'Founding members are expected to send feedback. What you report shapes what gets built next.',
  },
];


/**
 * The Secret Weapon briefing.
 *
 * Embedded from youtube-nocookie.com rather than youtube.com: on the ordinary
 * domain YouTube sets tracking cookies for every visitor who merely loads the
 * page, whether or not they ever press play. Only the id is passed, so none of
 * the tracking parameters that come attached to a share link travel with it.
 *
 * Source: https://www.youtube.com/watch?v=Fv0-2yvacO8
 */
const BRIEFING_VIDEO_ID = 'Fv0-2yvacO8';
const BRIEFING_VIDEO_TITLE = 'See It Cook It | Your Secret Weapon';

export default function SecretAccessPage() {
  // Ticked by default, as asked. Note this weakens the box as evidence that
  // anyone agreed to anything: pre-ticked consent is not consent under UK/EU
  // rules and reads as a dark pattern to a regulator. It stays un-tickable
  // only in the sense that the customer can still clear it before paying, and
  // Stripe's own terms are accepted separately at checkout.
  const [agreed, setAgreed] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [cancelled, setCancelled] = useState(false);
  const [referral, setReferral] = useState<string | null>(null);

  // Stripe sends the customer back here with ?checkout=cancelled when they
  // back out, so the page acknowledges it instead of looking like nothing
  // happened. The parameter is dropped once read, so a reload or a shared
  // link does not resurrect the notice.
  // The referral code from an investor's affiliate link.
  //
  // It is kept in sessionStorage because Stripe's cancel_url brings the
  // customer back to a bare /secret-access?checkout=cancelled - the code is
  // gone from the URL by then, and without this the investor would lose the
  // commission purely because their referral hesitated once at the card form.
  // sessionStorage, not localStorage: the attribution lasts this visit only,
  // rather than silently crediting a referral months later on a shared device.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);

    const fromUrl = params.get('ref');
    if (fromUrl && isAffiliateCodeShape(fromUrl)) {
      const code = normaliseAffiliateCode(fromUrl);
      setReferral(code);
      try {
        window.sessionStorage.setItem('chew.ref', code);
      } catch {
        // Private browsing can refuse storage. The code still works for this
        // page load; only the cancel-and-return case loses it.
      }
    } else {
      try {
        const stored = window.sessionStorage.getItem('chew.ref');
        if (stored && isAffiliateCodeShape(stored)) setReferral(normaliseAffiliateCode(stored));
      } catch {
        /* no storage available */
      }
    }

    if (params.get('checkout') === 'cancelled') {
      setCancelled(true);
      params.delete('checkout');
      const qs = params.toString();
      window.history.replaceState(null, '', `${window.location.pathname}${qs ? `?${qs}` : ''}`);
    }
  }, []);

  const startCheckout = async (planId: string) => {
    setError('');
    setBusy(planId);
    try {
      const res = await fetch('/api/founding/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ plan: planId, ref: referral ?? undefined }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.url) {
        setError(data?.error || 'Checkout could not be started. Please try again.');
        setBusy(null);
        return;
      }
      // Stripe's hosted page takes over from here.
      window.location.href = data.url;
    } catch {
      setError('Checkout could not be reached. Please check your connection and try again.');
      setBusy(null);
    }
  };

  return (
    <main className="bg-background min-h-screen">
      <Header />

      {/* Hero */}
      <section className="pt-28 pb-16 px-4 bg-dark-panel text-white relative overflow-hidden">
        <div className="absolute top-0 right-0 w-[600px] h-[600px] blob-orange opacity-20" />
        <div className="absolute bottom-0 left-0 w-96 h-96 blob-green opacity-20" />

        <div className="relative z-10 max-w-3xl mx-auto">
          <nav aria-label="Breadcrumb" className="mb-6">
            <ol className="flex items-center gap-2 text-xs text-white/60">
              <li><Link href="/" className="hover:text-white transition-colors">Home</Link></li>
              <li aria-hidden="true">/</li>
              <li className="text-white/90 font-medium">Founding Access</li>
            </ol>
          </nav>
          <span className="inline-block text-accent text-xs font-bold uppercase tracking-widest mb-5">
            Founding 25,000 Launch
          </span>
          <h1 className="text-4xl sm:text-5xl font-extrabold mb-5 tracking-tight leading-tight">
            Secret Weapon Briefing
          </h1>
          <p className="text-white/80 text-lg leading-relaxed">
            Watch the 60-second briefing, accept the Insider Agreement, then claim one of 25,000 Founding spots.
          </p>
        </div>
      </section>

      {/* Step 1 — the briefing */}
      <section className="py-14 px-4">
        <div className="max-w-3xl mx-auto">
          <StepHeading n={1} title="Watch the Secret Weapon Briefing" />
          <div className="bg-card border border-border rounded-2xl overflow-hidden">
            <div className="relative aspect-video bg-black">
              <iframe
                src={`https://www.youtube-nocookie.com/embed/${BRIEFING_VIDEO_ID}?rel=0&modestbranding=1&playsinline=1`}
                title={BRIEFING_VIDEO_TITLE}
                loading="lazy"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                referrerPolicy="strict-origin-when-cross-origin"
                allowFullScreen
                className="absolute inset-0 h-full w-full border-0"
              />
            </div>
          </div>
          <p className="text-white/50 text-sm mt-3">
            Can&apos;t see the video?{' '}
            <a
              href={`https://www.youtube.com/watch?v=${BRIEFING_VIDEO_ID}`}
              target="_blank"
              rel="noopener noreferrer"
              className="underline hover:text-white"
            >
              Watch it on YouTube
            </a>
            .
          </p>
        </div>
      </section>

      {/* Step 2 — the agreement */}
      <section className="py-14 px-4 section-muted" id="founding-agreement">
        <div className="max-w-3xl mx-auto">
          <StepHeading n={2} title="Founding Insider Agreement" />
          <ol className="space-y-5 mb-8">
            {AGREEMENT_POINTS.map((point, i) => (
              <li key={point.title} className="bg-card border border-border rounded-2xl p-6 flex gap-4">
                <span className="flex-shrink-0 w-8 h-8 rounded-full bg-primary/10 text-primary font-bold text-sm flex items-center justify-center">
                  {i + 1}
                </span>
                <div>
                  <h3 className="font-bold text-foreground mb-1.5">{point.title}</h3>
                  <p className="text-muted-foreground text-sm leading-relaxed">{point.body}</p>
                </div>
              </li>
            ))}
          </ol>

          <div className="bg-card border border-primary/30 rounded-2xl p-6">
            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={agreed}
                onChange={(e) => setAgreed(e.target.checked)}
                className="mt-0.5 w-5 h-5 flex-shrink-0 accent-primary cursor-pointer"
              />
              <span className="text-sm text-foreground leading-relaxed">
                I understand my early-mover advantage, agree to the Founding Beta terms, and am ready to
                claim my spot.
              </span>
            </label>
            <p className="text-xs text-muted-foreground mt-4 pl-8">
              Read the full <Link href="/terms" className="text-primary hover:underline">terms</Link>. You can
              cancel at any time from the plans page.
            </p>
          </div>
        </div>
      </section>

      {/* Step 3 — the plans */}
      <section className="py-14 px-4">
        <div className="max-w-4xl mx-auto">
          <StepHeading n={3} title="Claim your Founding spot" />

          {cancelled && (
            <p className="mb-6 text-sm text-center text-muted-foreground bg-card border border-border rounded-xl px-4 py-3">
              Checkout was cancelled — nothing has been charged. Your spot is still here when you are ready.
            </p>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {PLANS.map((plan) => (
              <div
                key={plan.id}
                className={`bg-card border rounded-2xl p-7 flex flex-col ${
                  plan.featured ? 'border-primary shadow-card-hover' : 'border-border'
                }`}
              >
                {plan.featured && (
                  <span className="self-start text-[10px] font-bold uppercase tracking-widest text-primary bg-primary/10 rounded-full px-3 py-1 mb-4">
                    Most popular
                  </span>
                )}
                <h3 className="font-extrabold text-foreground text-xl">{plan.name}</h3>
                <p className="mt-2 mb-6">
                  <span className="text-4xl font-extrabold text-foreground">{plan.price}</span>
                  <span className="text-muted-foreground text-sm font-medium">{plan.cadence}</span>
                </p>

                <ul className="space-y-3 flex-1 mb-6">
                  {PLAN_FEATURES.map((feature) => (
                    <li key={feature} className="flex gap-2.5 text-sm text-muted-foreground leading-relaxed">
                      <CheckIcon className="w-4 h-4 text-primary flex-shrink-0 mt-0.5" aria-hidden="true" />
                      {feature}
                    </li>
                  ))}
                </ul>

                {agreed ? (
                  <button
                    type="button"
                    onClick={() => startCheckout(plan.id)}
                    disabled={busy !== null}
                    className="btn-primary w-full justify-center text-sm disabled:opacity-60 disabled:cursor-wait"
                  >
                    {busy === plan.id ? 'Opening checkout…' : `Subscribe to ${plan.name}`}
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled
                    className="w-full justify-center text-sm inline-flex items-center gap-2 rounded-full px-5 py-3 font-bold bg-muted text-muted-foreground cursor-not-allowed"
                  >
                    <LockClosedIcon className="w-4 h-4" aria-hidden="true" />
                    Tick the agreement above to unlock
                  </button>
                )}

                <p className="text-xs text-muted-foreground mt-3 text-center">{plan.renews}</p>
              </div>
            ))}
          </div>

          {error && (
            <p
              role="alert"
              className="mt-6 max-w-2xl mx-auto text-sm text-center text-red-600 bg-red-500/10 border border-red-500/30 rounded-xl px-4 py-3"
            >
              {error}
            </p>
          )}

          <p className="text-xs text-muted-foreground mt-8 max-w-2xl mx-auto text-center leading-relaxed">
            Payment is handled by Stripe; your card details never touch this site. Prices are shown in USD.
            Where available, Stripe shows and charges the price in your local currency at checkout. Taxes may
            vary.
          </p>
        </div>
      </section>

      <Footer />
    </main>
  );
}

function StepHeading({ n, title }: { n: number; title: string }) {
  return (
    <div className="flex items-center gap-3 mb-6">
      <span className="flex-shrink-0 w-9 h-9 rounded-full bg-primary text-white font-extrabold text-sm flex items-center justify-center">
        {n}
      </span>
      <h2 className="text-foreground font-extrabold text-xl sm:text-2xl tracking-tight">{title}</h2>
    </div>
  );
}
