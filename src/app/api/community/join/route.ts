import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import {
  CONSENT_WORDING_VERSION, EMAIL_CONSENT_TEXT, SMS_CONSENT_TEXT, TERMS_CONSENT_TEXT,
  INTEREST_VALUES, COUNTRIES, SMS_COUNTRIES, NAME_MAX,
  cleanEmail, cleanName, toE164, validate, findCountry, INTERESTS,
} from '@/lib/community';
import { sendEmailConfirmation, notifyTeam } from '@/lib/communityMail';

/**
 * Join the Chew Community.
 *
 * NOTHING IS TRUSTED FROM THE BROWSER. Every field is validated again here,
 * the phone is re-derived into E.164 server-side, and the consent wording,
 * version, timestamp and IP are set from this server rather than the payload.
 * A script posting straight at this route cannot claim a consent it never
 * collected, nor backdate one.
 *
 * NEITHER CHANNEL IS LIVE ON SUBMIT. Ticking a box records permission as
 * PENDING, never confirmed: email waits for the link to be followed, SMS
 * waits for a YES. Marketing may only ever read a confirmed state, which is
 * the whole point of the two-step and the thing a carrier audit looks for.
 *
 * THE CONTACT IS SAVED BEFORE ANY MESSAGE IS ATTEMPTED, and a failed send is
 * logged without failing the request. Losing somebody's signup because an
 * SMTP server blinked would be the worse bug.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Crude in-process rate limit. Resets on redeploy; enough to blunt a script. */
const hits = new Map<string, number[]>();
const WINDOW_MS = 10 * 60_000;
const MAX_PER_WINDOW = 5;

function rateLimited(key: string): boolean {
  const now = Date.now();
  const recent = (hits.get(key) ?? []).filter((t) => now - t < WINDOW_MS);
  recent.push(now);
  hits.set(key, recent);
  if (hits.size > 5000) hits.clear();
  return recent.length > MAX_PER_WINDOW;
}

const clientIp = (request: NextRequest): string =>
  (request.headers.get('x-nf-client-connection-ip') ??
    request.headers.get('x-forwarded-for')?.split(',')[0] ??
    request.headers.get('x-real-ip') ?? '').trim();

export async function POST(request: NextRequest) {
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Could not read that request.' }, { status: 400 });
  }

  // A field no person ever sees. Bots fill it; answer politely and store nothing.
  if (typeof body.company === 'string' && body.company.trim()) {
    return NextResponse.json({ ok: true, emailPending: false, smsPending: false });
  }

  const ip = clientIp(request);
  if (rateLimited(ip || 'unknown')) {
    return NextResponse.json(
      { error: 'That is a lot of tries in a short time. Please wait a few minutes.' },
      { status: 429 },
    );
  }

  const firstName = cleanName(String(body.firstName ?? ''));
  const lastName = cleanName(String(body.lastName ?? ''));
  const email = cleanEmail(String(body.email ?? ''));
  const countryCode = String(body.countryCode ?? 'US').toUpperCase();
  const rawPhone = String(body.phone ?? '');
  const emailOptIn = body.emailOptIn === true;
  const smsOptIn = body.smsOptIn === true;
  const termsOk = body.termsOk === true;

  const interests = Array.isArray(body.interests)
    ? [...new Set(body.interests.map(String).filter((v) => INTEREST_VALUES.includes(v)))]
    : [];

  if (!COUNTRIES.some((c) => c.code === countryCode)) {
    return NextResponse.json({ error: 'That country is not on our list.', field: 'phone' }, { status: 400 });
  }

  const problem = validate({
    firstName, lastName, email, countryCode, phone: rawPhone, interests, emailOptIn, smsOptIn, termsOk,
  });
  if (problem) {
    return NextResponse.json({ error: problem.message, field: problem.field }, { status: 400 });
  }

  const phone = rawPhone.trim() ? toE164(countryCode, rawPhone) : null;

  // Belt and braces: the shape check above should already have caught this.
  if (smsOptIn && (!phone || !SMS_COUNTRIES.includes(countryCode))) {
    return NextResponse.json(
      { error: 'We need a US or Canadian mobile number to send texts.', field: 'phone' },
      { status: 400 },
    );
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) {
    return NextResponse.json(
      { error: 'Signups are not configured on this deployment, so nothing was saved.' },
      { status: 503 },
    );
  }

  const sourceUrl = typeof body.sourceUrl === 'string' ? body.sourceUrl.slice(0, 500) : null;
  const source = sourceUrl?.includes('/chew-community') ? 'community_page' : 'home_community';

  const supabase = createClient(url, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const { data, error } = await supabase.rpc('community_join', {
    p_first_name: firstName,
    p_last_name: lastName || null,
    p_email: email,
    p_phone: phone,
    p_country: countryCode,
    p_interests: interests,
    p_email_opt_in: emailOptIn,
    p_sms_opt_in: smsOptIn,
    p_terms_ok: termsOk,
    p_email_wording: EMAIL_CONSENT_TEXT,
    p_sms_wording: SMS_CONSENT_TEXT,
    p_terms_wording: TERMS_CONSENT_TEXT,
    p_wording_ver: CONSENT_WORDING_VERSION,
    p_source: source,
    p_source_url: sourceUrl,
    p_campaign_tags: [],
    p_ip: ip,
    p_user_agent: (request.headers.get('user-agent') ?? '').slice(0, 400),
  });

  if (error) {
    console.error('[community] could not save the signup:', error.message);
    return NextResponse.json(
      { error: 'We could not save that just now. Please try again in a moment.' },
      { status: 502 },
    );
  }

  const row = Array.isArray(data) ? data[0] : data;
  const token: string | null = row?.email_confirm_token ?? null;
  const emailState: string = row?.email_state ?? 'not_opted_in';
  const smsState: string = row?.sms_state ?? 'not_opted_in';
  const sendSms: boolean = row?.send_sms_confirm === true;
  const already: boolean = row?.already_known === true;

  const base = (process.env.NEXT_PUBLIC_SITE_URL || new URL(request.url).origin).replace(/\/$/, '');

  // ---- confirmation email. Only when a token was actually issued, so a
  // ---- repeat submission never re-mails somebody already confirmed.
  if (token) {
    void sendEmailConfirmation({
      to: email,
      firstName,
      confirmUrl: `${base}/chew-community/confirm?token=${encodeURIComponent(token)}`,
    }).catch((e) => console.error('[community] confirmation email failed:', e?.message ?? e));
  }

  // ---- confirmation text. There is no SMS provider wired up yet, so this
  // ---- records what is owed and says so loudly rather than pretending.
  if (sendSms) {
    console.warn(
      `[community] SMS confirmation owed to ${phone} but no provider is configured. ` +
      'The consent is stored as PENDING and no marketing text may be sent until a YES is received.',
    );
  }

  const labels = interests
    .map((v) => INTERESTS.find((i) => i.value === v)?.label ?? v)
    .join(', ');
  const country = findCountry(countryCode);

  void notifyTeam(
    [
      ['Name', [firstName, lastName].filter(Boolean).join(' ')],
      ['Email', email],
      ['Mobile', phone ? `${phone}  (${country.flag} ${country.name})` : '(none given)'],
      ['Email updates', emailOptIn ? `Yes — ${emailState}` : 'Not requested'],
      ['Text updates', smsOptIn ? `Yes — ${smsState}` : 'Not requested'],
      ['Hungry for', labels || '(nothing picked)'],
      ['Terms agreed', termsOk ? 'Yes' : 'No'],
      ['Returning', already ? 'Yes — already known, details updated' : 'No — new contact'],
      ['Source', source],
      ['From IP', ip || '(unknown)'],
      ['When (UTC)', new Date().toUTCString()],
    ],
    already
      ? `Chew Community — ${firstName} updated their details`
      : `Chew Community — new member: ${firstName}`,
    email,
  ).catch((e) => console.error('[community] team notification failed:', e?.message ?? e));

  return NextResponse.json({
    ok: true,
    already,
    emailPending: emailState === 'pending',
    smsPending: smsState === 'pending',
  });
}
