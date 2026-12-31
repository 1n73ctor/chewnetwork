'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import {
  HEADLINE_LEAD, HEADLINE_EMPHASIS, FINANCIAL_HOOK, PRODUCT_INTRO,
  FORM_HEADING, FORM_INTRO, PRIMARY_CTA, AUDIENCE_LINE, SELF_SERVICE_URL,
  CAPABILITY_STRIP, UNDER_BUTTON, SUCCESS_HEADING,
  SUCCESS_BODY_NO_BOOKING, SUCCESS_BODY_WITH_BOOKING,
  BUSINESS_TYPES, COUNTRIES, SMS_COUNTRIES, FULL_NAME_MAX,
  EMAIL_CONSENT_LABEL, EMAIL_CONSENT_TEXT,
  SMS_CONSENT_LABEL, SMS_CONSENT_TEXT,
  CALL_CONSENT_LABEL, CALL_CONSENT_TEXT,
  CHEF_PEPE_VIDEO_URL, BOOKING_URL,
  findCountry, formatLocal, validateLead,
  type LeadErrors, type LeadField,
} from '@/lib/leads';
import { Analytics } from '@/lib/analytics';

/**
 * Meet Chef Pepe — the one-screen advertising and lead capture page.
 *
 * Built to the approved blueprint. Three things in here are deliberate and
 * should survive a redesign:
 *
 * 1. The three permissions are SEPARATE and start unticked. Email, SMS and
 *    AI voice calls are governed differently; one "I agree" box would not be
 *    consent for any of them.
 *
 * 2. The full disclosure text is on the page, not behind a tooltip. The
 *    blueprint says so outright, and an un-shown disclosure is not evidence
 *    of anything. Where a short viewport cannot hold it, the page scrolls —
 *    which the blueprint explicitly allows — rather than hiding it.
 *
 * 3. Analytics events carry NO contact details, not in a payload and not in
 *    a URL. The database row is the only place those live.
 */

const inputCls =
  'w-full rounded-lg border border-[#241f1b]/15 bg-white px-3 py-[7px] text-[15px] text-[#241f1b] ' +
  'outline-none transition-colors placeholder:text-[#241f1b]/35 ' +
  'focus:border-[#d9541f] focus:ring-2 focus:ring-[#d9541f]/25';
const labelCls = 'block text-[13px] font-semibold text-[#241f1b] mb-0.5';
const errCls = 'mt-1 text-xs font-medium text-[#b3350f]';

export default function MeetChefPepe() {
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [countryCode, setCountryCode] = useState('US');
  const [businessType, setBusinessType] = useState('');
  const [emailOptIn, setEmailOptIn] = useState(false);
  const [smsOptIn, setSmsOptIn] = useState(false);
  const [aiCallOptIn, setAiCallOptIn] = useState(false);
  const [company, setCompany] = useState('');            // honeypot

  const [pickerOpen, setPickerOpen] = useState(false);
  const [errors, setErrors] = useState<LeadErrors>({});
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ reference: string | null; suppressed: string[] } | null>(null);
  const [playing, setPlaying] = useState(false);
  const [started, setStarted] = useState(false);

  const pickerRef = useRef<HTMLDivElement>(null);
  const idemKey = useRef<string>('');
  if (!idemKey.current) {
    idemKey.current =
      typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : String(Date.now());
  }

  const country = useMemo(() => findCountry(countryCode), [countryCode]);
  const canText = SMS_COUNTRIES.includes(countryCode);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (pickerRef.current && !pickerRef.current.contains(e.target as Node)) setPickerOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, []);

  useEffect(() => { Analytics.pageView('meet-chef-pepe'); }, []);

  /** Fired once, the first time somebody touches the form. Carries no PII. */
  const markStarted = () => {
    if (started) return;
    setStarted(true);
    Analytics.demoFormStart();
  };

  const invalid = (f: LeadField) =>
    errors[f] ? ({ 'aria-invalid': true, 'aria-describedby': `lead-${f}-error` } as const) : {};

  function pickCountry(code: string) {
    setCountryCode(code);
    setPickerOpen(false);
    setPhone((p) => formatLocal(code, p));
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError('');

    const found = validateLead({
      fullName, email, phone, country: countryCode, businessType,
      emailOptIn, smsOptIn, aiCallOptIn,
    });
    setErrors(found);
    if (Object.keys(found).length) return;

    setBusy(true);
    try {
      const url = new URL(window.location.href);
      const p = url.searchParams;
      const res = await fetch('/api/leads', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName, email, phone, country: countryCode, businessType,
          emailOptIn, smsOptIn, aiCallOptIn, company,
          idempotencyKey: idemKey.current,
          landingUrl: url.href,
          referrer: document.referrer || null,
          utmSource: p.get('utm_source'), utmMedium: p.get('utm_medium'),
          utmCampaign: p.get('utm_campaign'), utmContent: p.get('utm_content'),
          utmTerm: p.get('utm_term'), campaignId: p.get('campaign_id') ?? p.get('cid'),
        }),
      });
      const json = await res.json().catch(() => ({}));

      if (!res.ok) {
        if (json?.field) setErrors({ [json.field as LeadField]: json.error });
        setFormError(json?.error ?? 'We could not save that just now.');
        return;
      }

      // Server-confirmed only, and deliberately free of contact details.
      Analytics.demoRequestSuccess(businessType);
      setDone({ reference: json?.reference ?? null, suppressed: json?.suppressed ?? [] });
    } catch {
      setFormError('We could not reach the server. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  // =============================================================== the form
  const card = (
    <div className="rounded-2xl bg-[#fffdf8] p-4 shadow-[0_18px_48px_-24px_rgba(36,31,27,0.45)] ring-1 ring-[#241f1b]/[0.07] xl:p-5">
      {done ? (
        <div className="flex min-h-[300px] flex-col justify-center">
          <div className="text-3xl" aria-hidden="true">👨‍🍳</div>
          <h2 className="mt-3 text-2xl font-extrabold text-[#241f1b]">{SUCCESS_HEADING}</h2>
          <p className="mt-2 text-[15px] leading-relaxed text-[#241f1b]/70">
            {BOOKING_URL ? SUCCESS_BODY_WITH_BOOKING : SUCCESS_BODY_NO_BOOKING}
          </p>

          {done.reference &&
            <p className="mt-4 text-sm text-[#241f1b]/60">
              Your reference is{' '}
              <span className="font-bold tracking-wide text-[#241f1b]">{done.reference}</span>
            </p>
          }

          {/* A ticked box that did not become a permission is said out loud. */}
          {done.suppressed.length > 0 &&
            <p className="mt-4 rounded-lg bg-[#faf6ee] px-3 py-2 text-xs leading-relaxed text-[#241f1b]/70">
              One or more contact permissions were not applied, because this address or number has
              previously asked us to stop. Email{' '}
              <a href="mailto:privacy@chewnetwork.com" className="font-semibold underline">
                privacy@chewnetwork.com
              </a>{' '}
              if that was not intended.
            </p>
          }

          {BOOKING_URL &&
            <a href={BOOKING_URL} target="_blank" rel="noopener noreferrer"
              onClick={() => Analytics.bookingComplete()}
              className="mt-5 inline-flex items-center justify-center rounded-lg bg-[#d9541f] px-5 py-3 text-sm font-bold text-white transition-opacity hover:opacity-90">
              Choose a demo time →
            </a>
          }
        </div>
      ) : (
        <form onSubmit={onSubmit} onFocusCapture={markStarted} noValidate>
          <h2 className="text-[21px] font-extrabold leading-tight text-[#241f1b] xl:text-[23px]">
            {FORM_HEADING}
          </h2>
          <p className="mt-0.5 mb-3 text-[13px] text-[#241f1b]/60">{FORM_INTRO}</p>

          {/* Honeypot: off-screen rather than hidden, so bots still fill it. */}
          <div aria-hidden="true" className="absolute left-[-9999px] top-0 h-0 w-0 overflow-hidden">
            <label htmlFor="lead-company">Company</label>
            <input id="lead-company" name="company" tabIndex={-1} autoComplete="off"
              value={company} onChange={(e) => setCompany(e.target.value)} />
          </div>

          <div className="space-y-2.5">
            <div>
              <label htmlFor="lead-fullName" className={labelCls}>
                Full name <span className="text-[#d9541f]">*</span>
              </label>
              <input id="lead-fullName" required autoComplete="name" maxLength={FULL_NAME_MAX}
                value={fullName} onChange={(e) => setFullName(e.target.value)}
                className={inputCls} {...invalid('fullName')} />
              {errors.fullName && <p id="lead-fullName-error" className={errCls}>{errors.fullName}</p>}
            </div>

            <div>
              <label htmlFor="lead-email" className={labelCls}>
                Email <span className="text-[#d9541f]">*</span>
              </label>
              <input id="lead-email" required type="email" inputMode="email" autoComplete="email"
                placeholder="you@example.com"
                value={email} onChange={(e) => setEmail(e.target.value)}
                className={inputCls} {...invalid('email')} />
              {errors.email && <p id="lead-email-error" className={errCls}>{errors.email}</p>}
            </div>

            <div>
              <label htmlFor="lead-phone" className={labelCls}>
                Mobile{' '}
                <span className="font-normal text-[#241f1b]/40">
                  {smsOptIn || aiCallOptIn ? '(required for texts or calls)' : '(optional)'}
                </span>
              </label>
              <div className="flex gap-2">
                <div className="relative" ref={pickerRef}>
                  <button type="button" onClick={() => setPickerOpen((o) => !o)}
                    aria-haspopup="listbox" aria-expanded={pickerOpen} aria-label="Choose a country"
                    className="flex h-full items-center gap-1.5 rounded-lg border border-[#241f1b]/15 bg-white px-2.5 py-2 text-[15px] text-[#241f1b] transition-colors hover:border-[#d9541f]/50">
                    <span className="text-base leading-none">{country?.flag}</span>
                    <span className="tabular-nums">{country?.dial}</span>
                    <span aria-hidden="true" className="text-[10px] text-[#241f1b]/40">▾</span>
                  </button>
                  {pickerOpen &&
                    <ul role="listbox" aria-label="Choose a country"
                      className="absolute left-0 top-full z-30 mt-2 max-h-56 w-64 overflow-auto rounded-xl border border-[#241f1b]/10 bg-white py-2 shadow-2xl">
                      {COUNTRIES.map((c) =>
                        <li key={c.code}>
                          <button type="button" role="option" aria-selected={c.code === countryCode}
                            onClick={() => pickCountry(c.code)}
                            className={`flex w-full items-center gap-3 px-3 py-2 text-left text-sm transition-colors hover:bg-[#241f1b]/[0.04] ${
                              c.code === countryCode ? 'bg-[#d9541f]/10 font-semibold text-[#d9541f]' : 'text-[#241f1b]'}`}>
                            <span className="text-base leading-none">{c.flag}</span>
                            <span className="flex-1">{c.name}</span>
                            <span className="tabular-nums text-[#241f1b]/45">{c.dial}</span>
                            {!SMS_COUNTRIES.includes(c.code) &&
                              <span className="rounded-full bg-[#241f1b]/[0.06] px-1.5 py-0.5 text-[10px] font-semibold text-[#241f1b]/45">
                                email only
                              </span>}
                          </button>
                        </li>)}
                    </ul>}
                </div>
                <input id="lead-phone" type="tel" inputMode="tel" autoComplete="tel"
                  placeholder={countryCode === 'US' || countryCode === 'CA' ? '(555) 123-4567' : 'Mobile number'}
                  value={phone}
                  onChange={(e) => setPhone(formatLocal(countryCode, e.target.value))}
                  className={inputCls} {...invalid('phone')} />
              </div>
              {errors.phone && <p id="lead-phone-error" className={errCls}>{errors.phone}</p>}
              {!canText && (smsOptIn || aiCallOptIn) &&
                <p className="mt-1 text-xs text-[#241f1b]/50">
                  Texts and calls are available for US and Canadian numbers at the moment.
                </p>}
            </div>

            <div>
              <label htmlFor="lead-businessType" className={labelCls}>
                Business type <span className="text-[#d9541f]">*</span>
              </label>
              <select id="lead-businessType" required value={businessType}
                onChange={(e) => setBusinessType(e.target.value)}
                className={`${inputCls} ${businessType ? '' : 'text-[#241f1b]/40'}`}
                {...invalid('businessType')}>
                <option value="">What best describes you?</option>
                {BUSINESS_TYPES.map((b) => <option key={b.value} value={b.value}>{b.label}</option>)}
              </select>
              {errors.businessType && <p id="lead-businessType-error" className={errCls}>{errors.businessType}</p>}
            </div>
          </div>

          {/* ------------------------------------------------- permissions */}
          <fieldset className="mt-3 border-t border-[#241f1b]/10 pt-2.5">
            <legend className="sr-only">Marketing permissions, all optional</legend>
            {([
              [EMAIL_CONSENT_LABEL, EMAIL_CONSENT_TEXT, emailOptIn, setEmailOptIn, 'email'],
              [SMS_CONSENT_LABEL, SMS_CONSENT_TEXT, smsOptIn, setSmsOptIn, 'sms'],
              [CALL_CONSENT_LABEL, CALL_CONSENT_TEXT, aiCallOptIn, setAiCallOptIn, 'call'],
            ] as const).map(([label, text, on, set, key]) =>
              <label key={key} className="mt-2 flex cursor-pointer items-start gap-2.5 first:mt-0">
                <input type="checkbox" checked={on}
                  onChange={(e) => { markStarted(); set(e.target.checked); }}
                  className="mt-[3px] h-4 w-4 shrink-0 cursor-pointer accent-[#d9541f]" />
                {/* The label runs INLINE with its disclosure rather than sitting on
                    its own line. That recovers three lines of height without
                    shrinking the type or the hit areas, and the full text is still
                    shown - which is what the blueprint actually requires. */}
                <span className="text-[11px] leading-[1.45] text-[#241f1b]/60">
                  <strong className="text-[12px] font-bold text-[#241f1b]">{label}</strong>
                  {' — '}{text}
                </span>
              </label>)}
          </fieldset>

          {formError &&
            <p role="alert" className="mt-3 rounded-lg bg-[#b3350f]/10 px-3 py-2 text-xs font-medium text-[#b3350f]">
              {formError}
            </p>}

          <button type="submit" disabled={busy}
            className="mt-3 w-full rounded-lg bg-[#d9541f] px-5 py-2.5 text-base font-extrabold tracking-wide text-white transition-opacity hover:opacity-90 disabled:opacity-60">
            {busy ? 'Sending…' : `${PRIMARY_CTA} →`}
          </button>

          <p className="mt-2 text-[11px] leading-[1.4] text-[#241f1b]/55">
            By submitting, you request information about Chef Pepe. See our{' '}
            <Link href="/privacy" target="_blank" className="font-semibold text-[#241f1b]/75 underline">Privacy Policy</Link>{' '}
            and{' '}
            <Link href="/terms" target="_blank" className="font-semibold text-[#241f1b]/75 underline">Terms of Use</Link>.
            Marketing permissions are optional.{' '}
            <Link href="/sms-terms" target="_blank" className="font-semibold text-[#241f1b]/75 underline">SMS Terms</Link>
          </p>
        </form>
      )}
    </div>
  );

  // ============================================================== the video
  const media = (
    <div className="relative aspect-[16/10] min-h-[200px] overflow-hidden rounded-2xl bg-[#241f1b] shadow-[0_18px_48px_-24px_rgba(36,31,27,0.5)] lg:[@media(min-height:890px)]:aspect-auto lg:[@media(min-height:890px)]:h-full lg:[@media(min-height:890px)]:flex-1">
      {playing && CHEF_PEPE_VIDEO_URL ? (
        <video
          src={CHEF_PEPE_VIDEO_URL}
          className="h-full w-full object-cover"
          controls
          autoPlay
          playsInline
          onPlay={() => Analytics.videoStart()}
          onEnded={() => Analytics.videoComplete()}>
          {/* Captions ship with the video; the blueprint requires them. */}
          Your browser cannot play this video.
        </video>
      ) : (
        <>
          <Image
            src="/assets/images/chef-pepe-poster.jpg"
            alt="Chef Pepe, arms folded, smiling in a professional restaurant kitchen"
            fill priority quality={85}
            className="object-cover"
            sizes="(max-width: 1024px) 100vw, 55vw" />
          <div className="absolute inset-0 bg-gradient-to-t from-[#241f1b]/45 via-transparent to-transparent" />

          {CHEF_PEPE_VIDEO_URL ? (
            <button type="button" onClick={() => setPlaying(true)}
              aria-label="Play the Chef Pepe video"
              className="absolute inset-0 flex items-center justify-center transition-transform hover:scale-[1.03]">
              <span className="flex h-14 w-14 items-center justify-center rounded-full bg-white/95 shadow-xl">
                <span aria-hidden="true" className="ml-1 border-y-[11px] border-l-[18px] border-y-transparent border-l-[#241f1b]" />
              </span>
            </button>
          ) : (
            /* No dead control: the poster says what it is until Ram's video lands. */
            <span className="absolute bottom-3 left-3 rounded-full bg-[#241f1b]/80 px-3 py-1 text-[11px] font-semibold text-white/90">
              Hero video coming soon
            </span>
          )}
        </>
      )}
    </div>
  );

  // =============================================================== the page
  return (
    <main className="flex min-h-screen flex-col bg-[#faf6ee] text-[#241f1b] lg:[@media(min-height:890px)]:h-screen lg:[@media(min-height:890px)]:min-h-0 lg:[@media(min-height:890px)]:overflow-hidden">
      {/* ------------------------------------------------------- header */}
      <header className="flex shrink-0 items-center justify-between gap-4 px-5 py-2.5 lg:px-10">
        <Link href="/home" className="flex items-center gap-2" aria-label="Chew Network">
          <Image src="/assets/images/app_logo.png" alt="" width={30} height={30} className="h-[30px] w-[30px] object-contain" />
          <span className="text-[15px] font-extrabold uppercase tracking-wide text-[#241f1b]">Chew Network</span>
        </Link>
        <p className="text-[13px] text-[#241f1b]/55">
          Powered by{' '}
          <a href={SELF_SERVICE_URL} target="_blank" rel="noopener noreferrer"
            onClick={() => Analytics.selfServiceClick('header')}
            className="font-bold italic text-[#5a6b3b] hover:underline">
            See It. Cook It.
          </a>
        </p>
      </header>

      {/* -------------------------------------------------- the one screen */}
      <div className="flex flex-1 items-center px-5 pb-3 lg:px-10 lg:[@media(min-height:890px)]:min-h-0">
        <div className="mx-auto grid w-full max-w-[1280px] gap-6 lg:[@media(min-height:890px)]:h-full lg:[@media(min-height:890px)]:min-h-0 lg:grid-cols-[minmax(0,1fr)_452px] lg:gap-7 xl:grid-cols-[minmax(0,1fr)_492px] xl:gap-8">
          {/* left ~60% */}
          <div className="flex min-h-0 flex-col justify-center lg:py-2">
            <h1 className="text-[34px] font-extrabold leading-[1.05] tracking-tight text-[#241f1b] sm:text-[42px] xl:text-[52px]">
              {HEADLINE_LEAD}{' '}
              {/* The underline is PAINTED, not a nested element. An absolutely
                  positioned child made innerText report a line break mid-headline,
                  which a copy-paste or a text extractor would carry with it. */}
              <span className="whitespace-nowrap bg-[linear-gradient(#d9541f,#d9541f)] bg-[length:100%_5px] bg-[position:0_100%] bg-no-repeat pb-0.5">
                {HEADLINE_EMPHASIS}
              </span>?
            </h1>
            <p className="mt-3 text-[17px] font-extrabold text-[#5a6b3b] xl:text-[19px]">{FINANCIAL_HOOK}</p>
            <p className="mt-1 text-[15px] font-semibold text-[#241f1b]/80">{PRODUCT_INTRO}</p>
            <div className="mt-3 flex min-h-0 flex-1 flex-col lg:mt-4">{media}</div>
          </div>

          {/* right ~40% */}
          {/* justify-center would CLIP THE TOP once this column scrolls - the form
              heading and name field would be above the visible area on load, with
              no way to scroll up to them. Auto margins centre it when it fits and
              fall back to the top when it does not. */}
          <div className="flex flex-col lg:py-2">
            <div className="lg:my-auto">{card}</div>
          </div>
        </div>
      </div>

      {/* ---------------------------------------------- capability + footer */}
      <footer className="shrink-0 px-5 pb-3 lg:px-10">
        <div className="mx-auto max-w-[1280px]">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 rounded-xl bg-[#241f1b]/[0.04] px-4 py-2.5 ring-1 ring-[#241f1b]/[0.06]">
            {/* "Label unreleased features as previews" — kept on the strip itself. */}
            <span className="rounded-full bg-[#5a6b3b] px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide text-white">
              Automation preview
            </span>
            {CAPABILITY_STRIP.map((c) =>
              <span key={c.title} className="text-[13px] text-[#241f1b]/70">
                <strong className="font-extrabold text-[#241f1b]">{c.title}</strong>
                {' — '}{c.detail}
              </span>)}
          </div>

          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-x-6 gap-y-1.5 text-[12px] text-[#241f1b]/55">
            <p>{AUDIENCE_LINE.join(' · ')}</p>
            <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <Link href="/privacy" className="hover:text-[#241f1b] hover:underline">Privacy</Link>
              <Link href="/terms" className="hover:text-[#241f1b] hover:underline">Terms</Link>
              <Link href="/sms-terms" className="hover:text-[#241f1b] hover:underline">SMS Terms</Link>
              <span>
                Create it yourself at{' '}
                <a href={SELF_SERVICE_URL} target="_blank" rel="noopener noreferrer"
                  onClick={() => Analytics.selfServiceClick('footer')}
                  className="font-bold text-[#5a6b3b] hover:underline">
                  SeeItCookIt.com
                </a>
              </span>
            </p>
          </div>
        </div>
      </footer>
    </main>
  );
}
