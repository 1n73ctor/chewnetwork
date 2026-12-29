/**
 * Join the Chew Community — shared shape, copy and validation.
 *
 * The consent wording below is reproduced from the approved blueprint
 * verbatim. DO NOT reword it casually: the exact text is written into
 * consent_events with every signup, and CONSENT_WORDING_VERSION is how an
 * older row is told apart from a newer one. If the copy must change, change
 * the version with it so old records still say what their owner agreed to.
 */

export const CONSENT_WORDING_VERSION = '2026-12-30';

export const EMAIL_CONSENT_LABEL = 'Send me email updates.';
export const EMAIL_CONSENT_TEXT =
  'I agree to receive Chew Network marketing emails, including recipes, community news, ' +
  'product updates and offers. I can unsubscribe at any time.';

export const SMS_CONSENT_LABEL = 'Send me text updates.';
export const SMS_CONSENT_TEXT =
  'I agree to receive recurring automated marketing and promotional SMS/MMS messages from ' +
  'Chew Network at the mobile number provided, including recipes, company news, product ' +
  'updates and special offers. Message frequency varies. Message and data rates may apply. ' +
  'Reply STOP to unsubscribe or HELP for assistance. Consent is not required to purchase ' +
  'anything or join the community.';

export const TERMS_CONSENT_TEXT =
  'I agree to the Terms of Service and acknowledge the Privacy Policy.';

export const SUCCESS_HEADLINE =
  'You’re officially part of the Chew Community!';
export const SUCCESS_BODY =
  'Welcome to a world where food, technology and creativity come together.';

/** What the section promises, left column. */
export const BENEFITS = [
  'Delicious recipes',
  'Chew Network news',
  'AI food technology',
  'Community events & challenges',
  'Special announcements & offers',
] as const;

/** "What are you hungry for?" — optional, and never implies permission. */
export const INTERESTS = [
  { value: 'recipes',        label: 'Recipes' },
  { value: 'ai_food_tech',   label: 'AI food technology' },
  { value: 'content',        label: 'Content creation' },
  { value: 'healthy_eating', label: 'Healthy eating' },
  { value: 'restaurants',    label: 'Restaurants' },
  { value: 'chew_news',      label: 'Chew news' },
  { value: 'offers',         label: 'Offers' },
  { value: 'events',         label: 'Community events' },
] as const;

export const INTEREST_VALUES: readonly string[] = INTERESTS.map((i) => i.value);

/**
 * Countries we can text. US only at launch: the blueprint says to start with
 * US messaging and enable other destinations only after the country-specific
 * requirements are confirmed. The rest are listed so a non-US visitor can
 * still leave a number for email-era contact, but see SMS_COUNTRIES below.
 */
export const COUNTRIES = [
  { code: 'US', name: 'United States',  dial: '+1',   flag: '🇺🇸', digits: [10],   example: '(555) 123-4567' },
  { code: 'CA', name: 'Canada',         dial: '+1',   flag: '🇨🇦', digits: [10],   example: '(416) 555-0132' },
  { code: 'GB', name: 'United Kingdom', dial: '+44',  flag: '🇬🇧', digits: [10],   example: '7400 123456' },
  { code: 'AU', name: 'Australia',      dial: '+61',  flag: '🇦🇺', digits: [9],    example: '412 345 678' },
  { code: 'IE', name: 'Ireland',        dial: '+353', flag: '🇮🇪', digits: [9],    example: '85 123 4567' },
  { code: 'NZ', name: 'New Zealand',    dial: '+64',  flag: '🇳🇿', digits: [8, 9], example: '21 123 456' },
  { code: 'IN', name: 'India',          dial: '+91',  flag: '🇮🇳', digits: [10],   example: '98765 43210' },
  { code: 'ZA', name: 'South Africa',   dial: '+27',  flag: '🇿🇦', digits: [9],    example: '82 123 4567' },
] as const;

/** Where texts may actually be sent today. Everything else is email-only. */
export const SMS_COUNTRIES: readonly string[] = ['US', 'CA'];

export type CountryCode = (typeof COUNTRIES)[number]['code'];

export const findCountry = (code: string) =>
  COUNTRIES.find((c) => c.code === code) ?? COUNTRIES[0];

export const NAME_MAX = 80;

export const digitsOnly = (value: string) => value.replace(/\D+/g, '');

/**
 * Local number to E.164, or null when it cannot be one.
 *
 * A national trunk zero ("07400 123456") is dropped: people type the number
 * the way they say it, and +44 07400... is not a real address.
 */
export function toE164(countryCode: string, localNumber: string): string | null {
  const country = findCountry(countryCode);
  let digits = digitsOnly(localNumber);
  if (!digits) return null;

  const dialDigits = digitsOnly(country.dial);
  if (digits.startsWith(dialDigits) && digits.length > dialDigits.length) {
    digits = digits.slice(dialDigits.length);
  } else if (digits.startsWith('0')) {
    digits = digits.replace(/^0+/, '');
  }
  if (!digits) return null;
  if (!country.digits.includes(digits.length as never)) return null;

  // North America: an area code or exchange starting 0 or 1 is not dialable.
  if ((country.code === 'US' || country.code === 'CA') && /^[01]|^..[01]/.test(digits)) return null;
  // UK mobiles are 7xxxxxxxxx. A landline cannot receive a marketing text.
  if (country.code === 'GB' && !digits.startsWith('7')) return null;

  const e164 = `${country.dial}${digits}`;
  return /^\+[1-9][0-9]{6,14}$/.test(e164) ? e164 : null;
}

/** Formats as you type, so the field reads like a phone number. */
export function formatLocal(countryCode: string, localNumber: string): string {
  const country = findCountry(countryCode);
  const d = digitsOnly(localNumber).slice(0, 15);
  if (!d) return '';
  if (country.code === 'US' || country.code === 'CA') {
    if (d.length <= 3) return d;
    if (d.length <= 6) return `(${d.slice(0, 3)}) ${d.slice(3)}`;
    return `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6, 10)}`;
  }
  return d.replace(/(.{3,4})(?=.)/g, '$1 ').trim();
}

export const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
export const cleanEmail = (v: string) => v.trim().toLowerCase();
export const isEmail = (v: string) => EMAIL_RE.test(cleanEmail(v)) && cleanEmail(v).length <= 254;
export const cleanName = (v: string) => v.replace(/\s+/g, ' ').trim().slice(0, NAME_MAX);

export type JoinPayload = {
  firstName: string;
  lastName: string;
  email: string;
  countryCode: string;
  phone: string;
  interests: string[];
  emailOptIn: boolean;
  smsOptIn: boolean;
  termsOk: boolean;
};

export type FieldName = 'firstName' | 'lastName' | 'email' | 'phone' | 'terms';

/**
 * The single place that decides whether a submission is acceptable, used by
 * the form and again by the server.
 *
 * Note what is NOT required: both marketing boxes may be left unticked. The
 * blueprint allows joining the community without agreeing to be marketed to,
 * and interests never imply permission.
 */
export function validate(p: Partial<JoinPayload>): { field: FieldName; message: string } | null {
  if (!cleanName(p.firstName ?? '')) {
    return { field: 'firstName', message: 'Please tell us your first name.' };
  }
  if (!isEmail(p.email ?? '')) {
    return { field: 'email', message: 'That does not look like an email address.' };
  }

  const typed = digitsOnly(p.phone ?? '');
  const country = p.countryCode ?? 'US';

  if (p.smsOptIn && !typed) {
    return { field: 'phone', message: 'Add your mobile number so we can text you.' };
  }
  if (p.smsOptIn && !SMS_COUNTRIES.includes(country)) {
    return {
      field: 'phone',
      message: 'We can only send texts to US and Canadian numbers at the moment. Email still works everywhere.',
    };
  }
  if (typed && !toE164(country, p.phone ?? '')) {
    return { field: 'phone', message: 'That mobile number is not quite right for the country shown.' };
  }
  if (!p.termsOk) {
    return { field: 'terms', message: 'Please agree to the Terms of Service to join.' };
  }
  return null;
}
