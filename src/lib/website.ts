/**
 * Handling for an investor's website address.
 *
 * The address is typed by an admin and then rendered as a link on someone
 * else's dashboard, so it is treated as untrusted all the way through.
 */

/**
 * Accepts an address as typed and returns it in storable form, or null.
 *
 * ONLY http AND https ARE ALLOWED. A link whose href begins `javascript:`
 * runs code when clicked, and this field is shown to investors, so anyone who
 * could edit it could otherwise place a working script link on their page.
 * `data:` and `vbscript:` are refused for the same reason. The database
 * carries the same rule as a CHECK constraint, so neither layer is the only
 * thing standing between a typo and a live link.
 *
 * A bare `chefpepe.com` is assumed to be https - that is what someone means
 * when they type it - but anything already carrying a scheme keeps it, so an
 * unsafe scheme is rejected rather than silently rewritten into a safe one.
 */
export function normaliseWebsiteUrl(input: string | null | undefined): string | null {
  const raw = (input ?? '').trim();
  if (!raw) return null;

  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(raw) ? raw : `https://${raw}`;

  let url: URL;
  try {
    url = new URL(withScheme);
  } catch {
    return null;
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  if (!url.hostname.includes('.')) return null;

  return url.toString();
}

/** True if the address is one we are willing to render as a link. */
export function isSafeWebsiteUrl(value: string | null | undefined): boolean {
  return normaliseWebsiteUrl(value) !== null;
}

/**
 * The address as a person would read it: no scheme, no trailing slash.
 * Display only - never use this as an href.
 */
export function displayWebsiteUrl(value: string | null | undefined): string {
  const safe = normaliseWebsiteUrl(value);
  if (!safe) return '';
  return safe.replace(/^https?:\/\//i, '').replace(/\/$/, '');
}
