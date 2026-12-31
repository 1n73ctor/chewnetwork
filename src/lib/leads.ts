/**
 * Meet Chef Pepe — the capture page's copy, consent wording and validation.
 *
 * The headline copy below is reproduced from the approved blueprint VERBATIM
 * and is marked "implement exactly" there. The three consent texts are
 * likewise exact: each is written into consent_events with every submission,
 * and LEAD_WORDING_VERSION is how an older record is told apart from a newer
 * one. If the wording must change, change the version with it, so an existing
 * record still says what its owner actually saw.
 */

/** Phone handling is shared with the community form — one definition, not two. */
export {
  COUNTRIES, SMS_COUNTRIES, findCountry, toE164, formatLocal,
  digitsOnly, EMAIL_RE, type CountryCode,
} from './community';

export const LEAD_WORDING_VERSION = '2026-12-31';
export const LEAD_FORM_VERSION = 'chef-pepe-capture-v1';

// ---------------------------------------------------------------- page copy
export const HEADLINE_LEAD = 'Would you like to be my';
export const HEADLINE_EMPHASIS = 'boss';
export const FINANCIAL_HOOK = 'Automate your content. Unlock new ways to make money.';
export const PRODUCT_INTRO = 'Meet Chef Pepe, your AI food content employee.';
export const FORM_HEADING = 'Let’s put Pepe to work.';
export const FORM_INTRO = 'Discover how AI can help grow your food brand.';
export const PRIMARY_CTA = 'Show me how';
export const AUDIENCE_LINE = ['Restaurants', 'Creators', 'Fitness', 'Chefs', 'Food Trucks'] as const;
export const SELF_SERVICE_URL = 'https://seeitcookit.com';

/**
 * The blueprint labels this strip "Automation preview" and says elsewhere to
 * "label unreleased features as previews" — so the word is kept on the strip
 * itself, not dropped into a footnote where an ad viewer would miss it.
 */
export const CAPABILITY_STRIP = [
  { title: 'Create',  detail: 'Build your brand' },
  { title: 'Publish', detail: 'Reach more customers' },
  { title: 'Engage',  detail: 'Grow your audience' },
] as const;

export const UNDER_BUTTON =
  'By submitting, you request information about Chef Pepe. See our Privacy Policy and ' +
  'Terms of Use. Marketing permissions are optional.';

export const SUCCESS_HEADING = 'Thanks! Your request has been received.';
/**
 * The blueprint's confirmation offers a booking link "only when connected;
 * otherwise state the team will follow up by an authorized channel". No
 * booking tool is wired, so the second sentence is the one that ships.
 */
export const SUCCESS_BODY_NO_BOOKING =
  'The team will follow up by an authorised channel. Check your email for next steps.';
export const SUCCESS_BODY_WITH_BOOKING =
  'Choose a time for your Chef Pepe demonstration, or check your email for next steps.';

// ------------------------------------------------------------ business type
export const BUSINESS_TYPES = [
  { value: 'restaurant_cafe',     label: 'Restaurant / café' },
  { value: 'food_truck',          label: 'Food truck' },
  { value: 'creator_influencer',  label: 'Creator / influencer' },
  { value: 'fitness_meal_prep',   label: 'Fitness / meal prep' },
  { value: 'chef_catering',       label: 'Chef / catering' },
  { value: 'home_cook_beginner',  label: 'Home cook / beginner' },
  { value: 'other',               label: 'Other' },
] as const;

export const BUSINESS_TYPE_VALUES: readonly string[] = BUSINESS_TYPES.map((b) => b.value);

// ----------------------------------------------------------------- consents
export const EMAIL_CONSENT_LABEL = 'Email updates';
export const EMAIL_CONSENT_TEXT =
  'Yes, I would like to receive marketing emails from Chew Network about Chef Pepe, ' +
  'See It. Cook It., updates and offers. I may unsubscribe at any time.';

export const SMS_CONSENT_LABEL = 'SMS updates';
export const SMS_CONSENT_TEXT =
  'By checking this box and submitting, I electronically sign and agree that Chew Network ' +
  'may send recurring promotional and automated text messages to the mobile number I ' +
  'provide. Message frequency varies. Message and data rates may apply. Reply STOP to opt ' +
  'out or HELP for help. Consent is not required to purchase or request a demo.';

export const CALL_CONSENT_LABEL = 'AI calls';
export const CALL_CONSENT_TEXT =
  'By checking this box and submitting, I electronically sign and authorize Chew Network to ' +
  'call the number I provide about its products, offers and demo requests, including ' +
  'marketing calls using an automatic dialing system or an artificial or prerecorded voice, ' +
  'including AI-generated voice calls. I may revoke consent at any time. Consent is not ' +
  'required to purchase or request a demo.';

export const FULL_NAME_MAX = 160;

// --------------------------------------------------------------- validation
export type LeadField = 'fullName' | 'email' | 'phone' | 'businessType';

export interface LeadInput {
  fullName: string;
  email: string;
  phone: string;          // as typed, local format
  country: string;
  businessType: string;
  emailOptIn: boolean;
  smsOptIn: boolean;
  aiCallOptIn: boolean;
}

export interface LeadErrors {
  fullName?: string;
  email?: string;
  phone?: string;
  businessType?: string;
}

import { toE164 as toE164Fn, EMAIL_RE as EMAIL_RE_FN } from './community';

/**
 * The same rules the server applies. Running them here too is a courtesy to
 * the person filling the form, never the check that matters.
 */
export function validateLead(v: LeadInput): LeadErrors {
  const e: LeadErrors = {};

  if (!v.fullName.trim()) e.fullName = 'Please enter your name.';
  else if (v.fullName.trim().length > FULL_NAME_MAX) e.fullName = 'That name is too long.';

  if (!v.email.trim()) e.email = 'Please enter your email address.';
  else if (!EMAIL_RE_FN.test(v.email.trim())) e.email = 'That does not look like an email address.';

  if (!v.businessType) e.businessType = 'Please choose what best describes you.';

  // Mobile becomes required only once a permission needs a number to use.
  const needsPhone = v.smsOptIn || v.aiCallOptIn;
  if (needsPhone && !v.phone.trim()) {
    e.phone = 'A mobile number is needed for text or call permission.';
  } else if (v.phone.trim() && !toE164Fn(v.country, v.phone)) {
    e.phone = 'That does not look like a valid mobile number.';
  }

  return e;
}

/**
 * The hero video is Ram's deliverable. Set NEXT_PUBLIC_CHEF_PEPE_VIDEO_URL
 * and the poster becomes a play control; until then the page says the video
 * is coming rather than offering a button that does nothing.
 */
export const CHEF_PEPE_VIDEO_URL = process.env.NEXT_PUBLIC_CHEF_PEPE_VIDEO_URL ?? '';

/** Set when a booking tool is connected; changes which confirmation shows. */
export const BOOKING_URL = process.env.NEXT_PUBLIC_DEMO_BOOKING_URL ?? '';
