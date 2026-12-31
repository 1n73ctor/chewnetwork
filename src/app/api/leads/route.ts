import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import {
  LEAD_WORDING_VERSION, LEAD_FORM_VERSION,
  EMAIL_CONSENT_TEXT, SMS_CONSENT_TEXT, CALL_CONSENT_TEXT,
  BUSINESS_TYPE_VALUES, BUSINESS_TYPES, COUNTRIES, FULL_NAME_MAX,
  toE164, findCountry, EMAIL_RE,
} from '@/lib/leads';
import { notifyTeam } from '@/lib/communityMail';

/**
 * Chef Pepe demo requests.
 *
 * NOTHING IS TRUSTED FROM THE BROWSER. Every field is validated again here,
 * the phone is re-derived into E.164 server-side, and the consent wording,
 * version, timestamp and IP are set from this server rather than the payload.
 * A script posting straight at this route cannot claim a permission it never
 * displayed, nor backdate one.
 *
 * NO PERMISSION GOES LIVE ON SUBMIT. A ticked box is recorded as PENDING.
 * Nothing in this codebase sends a marketing email, a text or a call, and an
 * AI voice call in particular must not happen until Surendra's integration
 * and the provider registration are both verified.
 *
 * CONTACT DETAILS NEVER REACH ANALYTICS. The browser fires a bare
 * demo_request_success with no name, address or number in it; the row here
 * is the only place those live.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Crude in-process rate limit. Resets on redeploy; enough to blunt a script. */
const hits = new Map<string, number[]>();
const WINDOW_MS = 10 * 60_000;
const MAX_PER_WINDOW = 6;

function rateLimited(key: string): boolean {
  const now = Date.now();
  const recent = (hits.get(key) ?? []).filter((t) => now - t < WINDOW_MS);
  recent.push(now);
  hits.set(key, recent);
  if (hits.size > 5000) hits.clear();          // crude ceiling on memory
  return recent.length > MAX_PER_WINDOW;
}

/** Recently seen idempotency keys, so a double-click is not a second lead. */
const seen = new Map<string, number>();
const SEEN_MS = 5 * 60_000;

function alreadyHandled(key: string): boolean {
  const now = Date.now();
  for (const [k, t] of seen) if (now - t > SEEN_MS) seen.delete(k);
  if (seen.has(key)) return true;
  seen.set(key, now);
  return false;
}

const str = (v: unknown, max = 400): string | null => {
  if (typeof v !== 'string') return null;
  const t = v.trim();
  return t ? t.slice(0, max) : null;
};

export async function POST(req: NextRequest) {
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'We could not read that.' }, { status: 400 });
  }

  // Honeypot: a real person never sees this field.
  if (str(body.company)) {
    return NextResponse.json({ ok: true, reference: null, suppressed: [] });
  }

  const ip =
    req.headers.get('x-nf-client-connection-ip') ??
    req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ??
    'unknown';

  if (rateLimited(ip)) {
    return NextResponse.json(
      { error: 'That is a few too many requests. Please try again shortly.' },
      { status: 429 });
  }

  const idemKey = str(body.idempotencyKey, 100);
  if (idemKey && alreadyHandled(`${ip}:${idemKey}`)) {
    return NextResponse.json({ ok: true, duplicate: true, reference: null, suppressed: [] });
  }

  // ------------------------------------------------------------ revalidate
  const fullName = str(body.fullName, FULL_NAME_MAX);
  const email = str(body.email, 254)?.toLowerCase() ?? null;
  const businessType = str(body.businessType, 40);
  const countryCode = str(body.country, 4) ?? 'US';
  const rawPhone = str(body.phone, 40);

  const emailOptIn = body.emailOptIn === true;
  const smsOptIn = body.smsOptIn === true;
  const aiCallOptIn = body.aiCallOptIn === true;

  if (!fullName) {
    return NextResponse.json({ error: 'Please enter your name.', field: 'fullName' }, { status: 400 });
  }
  if (!email || !EMAIL_RE.test(email)) {
    return NextResponse.json({ error: 'Please enter a valid email address.', field: 'email' }, { status: 400 });
  }
  if (!businessType || !BUSINESS_TYPE_VALUES.includes(businessType)) {
    return NextResponse.json({ error: 'Please choose what best describes you.', field: 'businessType' }, { status: 400 });
  }
  if (!COUNTRIES.some((c) => c.code === countryCode)) {
    return NextResponse.json({ error: 'Please choose a country.', field: 'phone' }, { status: 400 });
  }

  // The phone is re-derived here; the browser's formatted version is ignored.
  let phone: string | null = null;
  if (rawPhone) {
    phone = toE164(countryCode, rawPhone);
    if (!phone) {
      return NextResponse.json(
        { error: 'That does not look like a valid mobile number.', field: 'phone' }, { status: 400 });
    }
  }
  if ((smsOptIn || aiCallOptIn) && !phone) {
    return NextResponse.json(
      { error: 'A mobile number is needed for text or call permission.', field: 'phone' }, { status: 400 });
  }

  // ------------------------------------------------- attribution, not PII
  const landingUrl = str(body.landingUrl, 1000);
  const referrer = str(body.referrer, 1000);
  let sourceDomain: string | null = null;
  try { sourceDomain = landingUrl ? new URL(landingUrl).hostname : null; } catch { /* keep null */ }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!supabaseUrl || !anonKey) {
    console.error('[leads] Supabase is not configured; the lead was NOT saved.');
    return NextResponse.json({ error: 'We could not save that just now.' }, { status: 503 });
  }

  const supabase = createClient(supabaseUrl, anonKey, { auth: { persistSession: false } });

  const { data, error } = await supabase.rpc('submit_lead', {
    p_full_name: fullName,
    p_email: email,
    p_phone: phone,
    p_country: countryCode,
    p_business_type: businessType,
    p_email_opt_in: emailOptIn,
    p_sms_opt_in: smsOptIn,
    p_ai_call_opt_in: aiCallOptIn,
    // Set here, never from the payload: this is the evidence.
    p_email_wording: EMAIL_CONSENT_TEXT,
    p_sms_wording: SMS_CONSENT_TEXT,
    p_call_wording: CALL_CONSENT_TEXT,
    p_wording_ver: LEAD_WORDING_VERSION,
    p_form_version: LEAD_FORM_VERSION,
    p_source_domain: sourceDomain,
    p_landing_url: landingUrl,
    p_referrer: referrer,
    p_utm_source: str(body.utmSource, 200),
    p_utm_medium: str(body.utmMedium, 200),
    p_utm_campaign: str(body.utmCampaign, 200),
    p_utm_content: str(body.utmContent, 200),
    p_utm_term: str(body.utmTerm, 200),
    p_campaign_id: str(body.campaignId, 200),
    p_ip: ip,
    p_user_agent: req.headers.get('user-agent')?.slice(0, 400) ?? null,
  });

  if (error) {
    console.error('[leads] submit_lead failed:', error.message);
    return NextResponse.json({ error: 'We could not save that just now.' }, { status: 502 });
  }

  const row = Array.isArray(data) ? data[0] : data;

  /**
   * A ticked box that did NOT become a permission is reported back, because
   * the page must not promise texts to someone this number has already been
   * told to stop messaging.
   */
  const suppressed: string[] = [];
  if (emailOptIn && row?.email_state === 'opted_out') suppressed.push('email');
  if (smsOptIn && row?.sms_state === 'opted_out') suppressed.push('sms');
  if (aiCallOptIn && row?.ai_call_state === 'opted_out') suppressed.push('ai_call');

  if (smsOptIn && row?.sms_state === 'pending') {
    console.warn('[leads] SMS permission recorded as pending. No provider is configured, ' +
                 'so no confirmation text was sent. A2P 10DLC registration is required first.');
  }
  if (aiCallOptIn && row?.ai_call_state === 'pending') {
    console.warn('[leads] AI-call permission recorded as pending. No dialler is configured ' +
                 'and none must be until the consent gate is verified.');
  }

  // The sales queue. Never blocks the request.
  const bizLabel = BUSINESS_TYPES.find((b) => b.value === businessType)?.label ?? businessType;
  const country = findCountry(countryCode);
  try {
    await notifyTeam(
      [
        ['Reference', row?.lead_reference ?? '(none)'],
        ['Name', fullName],
        ['Email', email],
        ['Mobile', phone ? `${phone} (${country?.name ?? countryCode})` : 'not given'],
        ['Business type', bizLabel],
        ['Email updates', emailOptIn ? `yes — ${row?.email_state}` : 'no'],
        ['SMS updates', smsOptIn ? `yes — ${row?.sms_state}` : 'no'],
        ['AI calls', aiCallOptIn ? `yes — ${row?.ai_call_state}` : 'no'],
        ['Returning', row?.returning_lead ? 'yes — existing lead updated' : 'no — new lead'],
        ['Campaign', [str(body.utmSource, 60), str(body.utmMedium, 60), str(body.utmCampaign, 60)]
          .filter(Boolean).join(' / ') || 'none'],
        ['Landing page', landingUrl ?? 'unknown'],
        ['IP', ip],
        ['Received', new Date().toISOString()],
      ],
      `Chef Pepe demo request — ${fullName} (${bizLabel})`,
      email);
  } catch (e) {
    console.error('[leads] the team was not notified:', e);
  }

  return NextResponse.json({
    ok: true,
    reference: row?.lead_reference ?? null,
    returning: row?.returning_lead === true,
    emailPending: row?.email_state === 'pending',
    suppressed,
  });
}
