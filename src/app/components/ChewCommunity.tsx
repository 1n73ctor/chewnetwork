'use client';

import React, { useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import Icon from '@/components/ui/AppIcon';
import {
  BENEFITS, COUNTRIES, INTERESTS, NAME_MAX, SMS_COUNTRIES,
  EMAIL_CONSENT_LABEL, EMAIL_CONSENT_TEXT,
  SMS_CONSENT_LABEL, SMS_CONSENT_TEXT, TERMS_CONSENT_TEXT,
  SUCCESS_HEADLINE, SUCCESS_BODY,
  findCountry, formatLocal, validate, type FieldName,
} from '@/lib/community';

/**
 * "Join the Chew Community" — the approved two-column section.
 *
 * Replaces the old email-only "Come hungry. Leave inspired." box, which
 * showed "You're in!" and then discarded the address.
 *
 * ALL THREE BOXES START UNTICKED, and the two marketing ones are independent
 * of each other and of the terms acknowledgement. Somebody may join without
 * agreeing to be marketed to at all; picking interests grants nothing.
 *
 * THE DISCLOSURES ARE ON THE PAGE, not behind a tooltip or a "learn more".
 * For SMS that is the difference between consent a carrier will accept and
 * consent it will not.
 */

type Props = {
  /** `page` drops the outer section chrome for the standalone /join route. */
  variant?: 'section' | 'page';
};

const input =
  'w-full rounded-xl border border-black/15 bg-white px-4 py-3 text-[15px] text-[#1a1f1b] ' +
  'placeholder:text-black/35 outline-none transition-all focus:border-primary focus:ring-2 ' +
  'focus:ring-primary/25 aria-[invalid=true]:border-red-500 aria-[invalid=true]:ring-2 ' +
  'aria-[invalid=true]:ring-red-500/25';

const labelCls = 'block text-sm font-semibold text-[#1a1f1b] mb-1.5';

export default function ChewCommunity({ variant = 'section' }: Props) {
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [countryCode, setCountryCode] = useState('US');
  const [phone, setPhone] = useState('');
  const [interests, setInterests] = useState<string[]>([]);
  const [emailOptIn, setEmailOptIn] = useState(false);
  const [smsOptIn, setSmsOptIn] = useState(false);
  const [termsOk, setTermsOk] = useState(false);
  const [company, setCompany] = useState(''); // honeypot
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ field?: FieldName; text: string } | null>(null);
  const [done, setDone] = useState<{ email: boolean; sms: boolean } | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const countryBtn = useRef<HTMLButtonElement>(null);

  const country = useMemo(() => findCountry(countryCode), [countryCode]);
  const canText = SMS_COUNTRIES.includes(countryCode);

  const invalid = (f: FieldName) => ({
    'aria-invalid': error?.field === f,
    'aria-describedby': error?.field === f ? 'community-error' : undefined,
  });

  const toggleInterest = (value: string) =>
    setInterests((prev) =>
      prev.includes(value) ? prev.filter((v) => v !== value) : [...prev, value]);

  function pickCountry(code: string) {
    setCountryCode(code);
    setPickerOpen(false);
    setPhone(formatLocal(code, phone));
    countryBtn.current?.focus();
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;

    const problem = validate({
      firstName, lastName, email, countryCode, phone, interests, emailOptIn, smsOptIn, termsOk,
    });
    if (problem) {
      setError({ field: problem.field, text: problem.message });
      document.getElementById(`community-${problem.field}`)?.focus();
      return;
    }

    setError(null);
    setBusy(true);
    try {
      const res = await fetch('/api/community/join', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          firstName, lastName, email, countryCode, phone,
          interests, emailOptIn, smsOptIn, termsOk, company,
          sourceUrl: typeof window !== 'undefined' ? window.location.href : undefined,
        }),
      });
      const payload = await res.json().catch(() => ({}));
      if (res.ok) {
        setDone({ email: !!payload.emailPending, sms: !!payload.smsPending });
        return;
      }
      setError({ field: payload.field, text: payload.error || 'That did not go through. Please try again.' });
    } catch {
      setError({ text: 'We could not reach the server. Check your connection and try again.' });
    } finally {
      setBusy(false);
    }
  }

  // ------------------------------------------------------------------ card
  const card = (
    <div className="rounded-2xl bg-[#f4f7f2] p-6 sm:p-8 shadow-2xl">
      {done ?
        <div className="py-6 text-center">
          <div className="text-4xl mb-3">🎉</div>
          <h3 className="text-xl font-extrabold text-[#1a1f1b] mb-2">{SUCCESS_HEADLINE}</h3>
          <p className="text-[#1a1f1b]/75 text-sm leading-relaxed mb-5">{SUCCESS_BODY}</p>

          {/* Instructions only for the channels they actually chose. */}
          {(done.email || done.sms) &&
            <ul className="mx-auto max-w-sm space-y-3 text-left text-sm text-[#1a1f1b]/80">
              {done.email &&
                <li className="flex gap-3">
                  <Icon name="EnvelopeIcon" size={18} className="mt-0.5 shrink-0 text-primary" />
                  <span>
                    <strong>Check your inbox.</strong> We have sent a note to{' '}
                    <strong>{email}</strong> &mdash; open it and confirm, and your email
                    updates start. We will not send anything else until you do.
                  </span>
                </li>
              }
              {done.sms &&
                <li className="flex gap-3">
                  <Icon name="DevicePhoneMobileIcon" size={18} className="mt-0.5 shrink-0 text-primary" />
                  <span>
                    <strong>Check your phone.</strong> We are sending one text to confirm.
                    Reply <strong>YES</strong> and your text updates start. Reply{' '}
                    <strong>STOP</strong> at any time to opt out.
                  </span>
                </li>
              }
            </ul>
          }
          {!done.email && !done.sms &&
            <p className="text-sm text-[#1a1f1b]/60">
              You did not ask for email or text updates, so we will not send any.
              You are welcome back any time.
            </p>
          }
        </div> :

        <form onSubmit={onSubmit} noValidate>
          <h3 className="text-2xl sm:text-3xl font-extrabold text-[#1a1f1b]">Become a Chew Insider.</h3>
          <p className="mt-1 mb-6 text-sm text-[#1a1f1b]/60">Your seat at the table is free.</p>

          {/* Honeypot: off-screen, not hidden, so bots still fill it. */}
          <div aria-hidden="true" className="absolute left-[-9999px] top-0 h-0 w-0 overflow-hidden">
            <label htmlFor="community-company">Company</label>
            <input id="community-company" name="company" tabIndex={-1} autoComplete="off"
              value={company} onChange={(e) => setCompany(e.target.value)} />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="community-firstName" className={labelCls}>
                First name <span className="text-primary">*</span>
              </label>
              <input id="community-firstName" required autoComplete="given-name" maxLength={NAME_MAX}
                value={firstName} onChange={(e) => setFirstName(e.target.value)}
                className={input} {...invalid('firstName')} />
            </div>
            <div>
              <label htmlFor="community-lastName" className={labelCls}>
                Last name <span className="font-normal text-black/40">(optional)</span>
              </label>
              <input id="community-lastName" autoComplete="family-name" maxLength={NAME_MAX}
                value={lastName} onChange={(e) => setLastName(e.target.value)}
                className={input} {...invalid('lastName')} />
            </div>
          </div>

          <div className="mt-4">
            <label htmlFor="community-email" className={labelCls}>
              Email address <span className="text-primary">*</span>
            </label>
            <input id="community-email" required type="email" inputMode="email" autoComplete="email"
              value={email} onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com" className={input} {...invalid('email')} />
          </div>

          <div className="mt-4">
            <label htmlFor="community-phone" className={labelCls}>
              Mobile number{' '}
              <span className="font-normal text-black/40">
                {smsOptIn ? '(needed for texts)' : '(optional)'}
              </span>
            </label>
            <div className="relative flex gap-2">
              <button
                ref={countryBtn} type="button"
                onClick={() => setPickerOpen((v) => !v)}
                aria-haspopup="listbox" aria-expanded={pickerOpen}
                aria-label={`Country: ${country.name}, ${country.dial}`}
                className="flex shrink-0 items-center gap-2 rounded-xl border border-black/15 bg-white px-3.5
                           py-3 text-[15px] font-semibold text-[#1a1f1b] transition-all hover:bg-black/[0.03]
                           focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/25">
                <span className="text-base leading-none">{country.flag}</span>
                <span className="tabular-nums">{country.dial}</span>
                <Icon name="ChevronDownIcon" size={14}
                  className={pickerOpen ? 'rotate-180 transition-transform' : 'transition-transform'} />
              </button>

              <input id="community-phone" type="tel" inputMode="tel" autoComplete="tel-national"
                value={phone} onChange={(e) => setPhone(formatLocal(countryCode, e.target.value))}
                placeholder={country.example} className={input} {...invalid('phone')} />

              {pickerOpen &&
                <ul role="listbox" aria-label="Choose a country"
                  className="absolute left-0 top-full z-30 mt-2 max-h-64 w-72 overflow-auto rounded-xl
                             border border-black/10 bg-white py-2 shadow-2xl">
                  {COUNTRIES.map((c) =>
                    <li key={c.code}>
                      <button type="button" role="option" aria-selected={c.code === countryCode}
                        onClick={() => pickCountry(c.code)}
                        className={`flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm transition-colors
                                    hover:bg-black/[0.04] ${c.code === countryCode ? 'bg-primary/10 font-semibold text-primary' : 'text-[#1a1f1b]'}`}>
                        <span className="text-base leading-none">{c.flag}</span>
                        <span className="flex-1">{c.name}</span>
                        <span className="tabular-nums text-black/45">{c.dial}</span>
                        {!SMS_COUNTRIES.includes(c.code) &&
                          <span className="rounded-full bg-black/[0.06] px-2 py-0.5 text-[10px] font-semibold text-black/45">
                            email only
                          </span>
                        }
                      </button>
                    </li>
                  )}
                </ul>
              }
            </div>
            {!canText && phone &&
              <p className="mt-1.5 text-xs text-black/50">
                We can only send texts to US and Canadian numbers at the moment.
              </p>
            }
          </div>

          {/* ---------------------------------------- interests */}
          <fieldset className="mt-6">
            <legend className="text-sm font-bold text-primary">
              What are you hungry for? <span className="font-normal text-black/40">(Optional)</span>
            </legend>
            <div className="mt-2.5 flex flex-wrap gap-2">
              {INTERESTS.map((i) => {
                const on = interests.includes(i.value);
                return (
                  <button key={i.value} type="button" aria-pressed={on}
                    onClick={() => toggleInterest(i.value)}
                    className={`rounded-full border px-3.5 py-1.5 text-[13px] font-medium transition-all
                                ${on
                        ? 'border-primary bg-primary text-white'
                        : 'border-black/15 bg-white text-[#1a1f1b]/80 hover:border-primary/50 hover:bg-primary/5'}`}>
                    {i.label}
                  </button>);
              })}
            </div>
          </fieldset>

          {/* ---------------------------------------- consents */}
          <div className="mt-6">
            <h4 className="text-base font-bold text-[#1a1f1b]">Stay connected your way.</h4>

            <label className="mt-3 flex cursor-pointer items-start gap-3">
              <input type="checkbox" checked={emailOptIn}
                onChange={(e) => setEmailOptIn(e.target.checked)}
                className="mt-1 h-[18px] w-[18px] shrink-0 cursor-pointer accent-primary" />
              <span>
                <span className="block text-sm font-semibold text-[#1a1f1b]">{EMAIL_CONSENT_LABEL}</span>
                <span className="mt-0.5 block text-xs leading-relaxed text-[#1a1f1b]/65">
                  {EMAIL_CONSENT_TEXT}
                </span>
              </span>
            </label>

            <label className="mt-4 flex cursor-pointer items-start gap-3">
              <input type="checkbox" checked={smsOptIn}
                onChange={(e) => setSmsOptIn(e.target.checked)}
                className="mt-1 h-[18px] w-[18px] shrink-0 cursor-pointer accent-primary" />
              <span>
                <span className="block text-sm font-semibold text-[#1a1f1b]">{SMS_CONSENT_LABEL}</span>
                <span className="mt-0.5 block text-xs leading-relaxed text-[#1a1f1b]/65">
                  {SMS_CONSENT_TEXT}
                </span>
              </span>
            </label>

            <label className="mt-4 flex cursor-pointer items-start gap-3" id="community-terms-row">
              <input id="community-terms" type="checkbox" checked={termsOk}
                onChange={(e) => setTermsOk(e.target.checked)}
                className="mt-0.5 h-[18px] w-[18px] shrink-0 cursor-pointer accent-primary"
                {...invalid('terms')} />
              <span className="text-sm text-[#1a1f1b]/85">
                I agree to the{' '}
                <Link href="/terms" target="_blank" className="font-semibold text-primary underline underline-offset-2">Terms of Service</Link>
                {' '}and acknowledge the{' '}
                <Link href="/privacy" target="_blank" className="font-semibold text-primary underline underline-offset-2">Privacy Policy</Link>.
                {' '}<span className="text-primary">*</span>
              </span>
            </label>
          </div>

          {error &&
            <p id="community-error" role="alert" className="mt-4 text-sm font-semibold text-red-600">
              {error.text}
            </p>
          }

          <button type="submit" disabled={busy}
            className="mt-6 w-full rounded-xl bg-primary px-6 py-3.5 text-base font-extrabold uppercase
                       tracking-wide text-white transition-all hover:brightness-110 disabled:opacity-60">
            {busy ? 'Joining…' : 'Count me in!'}
          </button>

          <p className="mt-4 flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-xs text-[#1a1f1b]/55">
            <Link href="/privacy" target="_blank" className="hover:text-primary hover:underline">Privacy Policy</Link>
            <span aria-hidden="true">|</span>
            <Link href="/terms" target="_blank" className="hover:text-primary hover:underline">Terms of Service</Link>
            <span aria-hidden="true">|</span>
            <Link href="/sms-terms" target="_blank" className="hover:text-primary hover:underline">SMS Terms</Link>
          </p>
        </form>
      }
    </div>
  );

  // ------------------------------------------------------------- left side
  //
  // The copy used to sit ON the photo, which forced two compromises: a near-black
  // gradient over the whole image so white text would read, and a column stretched
  // to the form's height, cropping a 1024x1024 source into a 1:2 strip. Both are
  // gone. The photo keeps its own shape and the words sit under it, so the picture
  // is actually visible and the column fills its height without a void beneath.
  const pitch = (
    <div className="flex flex-col">
      <div className="relative aspect-[5/4] overflow-hidden rounded-2xl lg:aspect-[7/8]">
        <Image
          src="https://img.rocket.new/generatedImages/rocket_gen_img_173238325-1767931448948.png"
          alt="Friends and family around a long table covered with shared dishes, laughing in warm evening light"
          fill
          quality={85}
          className="object-cover object-center"
          sizes="(max-width: 1024px) 100vw, 42vw" />
        {/* Just enough to keep the rounded corner from glaring against the section. */}
        <div className="absolute inset-0 bg-gradient-to-t from-[#101510]/55 via-transparent to-transparent" />
      </div>

      <div className="mt-7">
        <h2 id="chew-community-title"
          className="text-4xl font-extrabold uppercase leading-[1.05] text-white sm:text-[2.75rem]">
          Come hungry.<br />Leave inspired.
        </h2>
        <p className="mt-4 text-lg font-bold text-white/95">
          Good food. Great people. Incredible possibilities.
        </p>
        <ul className="mt-5 space-y-2.5">
          {BENEFITS.map((b) =>
            <li key={b} className="flex items-center gap-2.5 text-[15px] text-white/85">
              <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />
              {b}
            </li>
          )}
        </ul>
      </div>
    </div>
  );

  const body = (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-10 lg:items-start">
      {pitch}
      {card}
    </div>
  );

  if (variant === 'page') return body;

  return (
    <section
      id="chew-community"
      aria-labelledby="chew-community-title"
      className="scroll-mt-24 bg-[#1a2b1e] py-16 lg:py-20">
      <div className="mx-auto max-w-6xl px-6 lg:px-8">{body}</div>
    </section>);

}
