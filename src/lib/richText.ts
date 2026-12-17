/**
 * Rich text for investor updates.
 *
 * Admins write update descriptions as HTML so they can bold a phrase, add a
 * list, or link out. That content is then rendered into investor dashboards,
 * which makes it an injection surface: this project sets no Content-Security
 * -Policy, so an inline handler inside injected markup WOULD run. Only admins
 * can write `investor_updates` (RLS policy investor_updates_admin_all), but a
 * single compromised admin session would otherwise reach every investor, and a
 * mistyped tag would break the page for all of them.
 *
 * So nothing goes to the browser as HTML unless it has been through DOMPurify
 * against the allowlist below. Hand-rolled tag stripping is not used for
 * anything that ends up in dangerouslySetInnerHTML.
 */
import DOMPurify from 'dompurify';

/** Formatting an update needs, and nothing that can execute or reposition. */
const ALLOWED_TAGS = [
  'p', 'br', 'hr', 'div', 'span',
  'strong', 'b', 'em', 'i', 'u', 's', 'strike', 'del', 'ins', 'mark', 'small', 'sub', 'sup',
  'ul', 'ol', 'li',
  'h2', 'h3', 'h4', 'h5', 'h6',
  'blockquote', 'code', 'pre',
  'a',
  'table', 'thead', 'tbody', 'tr', 'th', 'td',
];

/**
 * No `style` and no `class`: both let an author move things around the
 * portal's own chrome, and neither is needed to write an update.
 */
const ALLOWED_ATTR = ['href', 'title', 'colspan', 'rowspan'];

/**
 * Link targets we accept. Deliberately narrower than DOMPurify's default:
 * absolute http(s), mailto, tel, a same-site path, or an in-page anchor.
 * `//evil.example` is excluded by the (?!\/) - a protocol-relative URL reads
 * as a path but leaves the site.
 */
const ALLOWED_URI_REGEXP = /^(?:https?:\/\/|mailto:|tel:|\/(?!\/)|#)/i;

let hookInstalled = false;

function purifier(): typeof DOMPurify | null {
  if (typeof window === 'undefined') return null;

  if (!hookInstalled) {
    // Every surviving link opens away from the portal and carries noopener,
    // so a linked page cannot reach back into the investor's session via
    // window.opener. Applied here rather than asked of the author, because
    // an author who forgets it is the case that matters.
    DOMPurify.addHook('afterSanitizeAttributes', (node) => {
      if (node.tagName === 'A' && node.hasAttribute('href')) {
        const href = node.getAttribute('href') || '';
        if (/^https?:\/\//i.test(href)) {
          node.setAttribute('target', '_blank');
          node.setAttribute('rel', 'noopener noreferrer nofollow');
        }
      }
    });
    hookInstalled = true;
  }

  return DOMPurify;
}

/** A bare URL or address the author pasted without writing a tag around it. */
const BARE_URL = /\b(?:https?:\/\/[^\s<>"')\]]+|www\.[^\s<>"')\]]+|[^\s<>"')\]@]+@[^\s<>"')\]@]+\.[a-z]{2,})/gi;

/** Trailing punctuation belongs to the sentence, not to the address. */
function splitTrailingPunctuation(raw: string): [string, string] {
  const m = raw.match(/[.,;:!?)\]}>'"]+$/);
  if (!m) return [raw, ''];
  return [raw.slice(0, raw.length - m[0].length), m[0]];
}

/**
 * Turn pasted addresses into working links, inside already-sanitised markup.
 *
 * Runs AFTER sanitising and builds its own anchors, so the href it writes is
 * one of the three shapes below and never something the author controlled
 * the shape of. Text already inside an <a> is left alone, so a link the
 * author wrote by hand is not nested inside a second one.
 */
function linkifyBareUrls(safeHtml: string): string {
  if (typeof window === 'undefined') return safeHtml;

  const host = document.createElement('div');
  host.innerHTML = safeHtml;

  const walker = document.createTreeWalker(host, NodeFilter.SHOW_TEXT);
  const texts: Text[] = [];
  let current = walker.nextNode();
  while (current) {
    texts.push(current as Text);
    current = walker.nextNode();
  }

  for (const textNode of texts) {
    const value = textNode.nodeValue || '';
    if (!value || !BARE_URL.test(value)) { BARE_URL.lastIndex = 0; continue; }
    BARE_URL.lastIndex = 0;

    // Already inside a link, or inside code the author meant literally.
    let ancestor: HTMLElement | null = textNode.parentElement;
    let skip = false;
    while (ancestor && ancestor !== host) {
      const tag = ancestor.tagName;
      if (tag === 'A' || tag === 'CODE' || tag === 'PRE') { skip = true; break; }
      ancestor = ancestor.parentElement;
    }
    if (skip) continue;

    const fragment = document.createDocumentFragment();
    let cursor = 0;
    for (const match of value.matchAll(BARE_URL)) {
      const raw = match[0];
      const start = match.index ?? 0;
      const [address, trailing] = splitTrailingPunctuation(raw);
      if (!address) continue;

      if (start > cursor) fragment.appendChild(document.createTextNode(value.slice(cursor, start)));

      const anchor = document.createElement('a');
      if (/^https?:\/\//i.test(address)) {
        anchor.setAttribute('href', address);
      } else if (address.includes('@') && !address.startsWith('www.')) {
        anchor.setAttribute('href', `mailto:${address}`);
      } else {
        anchor.setAttribute('href', `https://${address}`);
      }
      if (!anchor.getAttribute('href')!.startsWith('mailto:')) {
        anchor.setAttribute('target', '_blank');
        anchor.setAttribute('rel', 'noopener noreferrer nofollow');
      }
      anchor.textContent = address;
      fragment.appendChild(anchor);

      if (trailing) fragment.appendChild(document.createTextNode(trailing));
      cursor = start + raw.length;
    }
    if (cursor < value.length) fragment.appendChild(document.createTextNode(value.slice(cursor)));

    textNode.parentNode?.replaceChild(fragment, textNode);
  }

  return host.innerHTML;
}

/**
 * Admin-written HTML, made safe to render.
 *
 * Returns NOTHING on the server. There is no DOM to purify against there, and
 * the two alternatives are both worse: emitting the markup unchecked is the
 * vulnerability this module exists to close, and emitting it HTML-escaped
 * leaves the reader looking at literal <h3> tags forever - React does not
 * reconcile dangerouslySetInnerHTML during hydration, so a wrong first paint
 * is never corrected. RichText waits for mount and calls this again, which is
 * the only call that produces output.
 */
export function sanitizeRichText(html: string | null | undefined): string {
  const raw = (html || '').trim();
  if (!raw) return '';

  const purify = purifier();
  if (!purify) return '';

  const safe = purify.sanitize(raw, {
    ALLOWED_TAGS,
    ALLOWED_ATTR,
    ALLOWED_URI_REGEXP,
    ALLOW_DATA_ATTR: false,
    ALLOW_ARIA_ATTR: false,
    KEEP_CONTENT: true,
  });

  return linkifyBareUrls(safe);
}

/**
 * The same content as plain text, for a truncated card preview.
 *
 * Previews sit inside a link or a button, so rendering markup there would
 * nest a link inside a link; and two clamped lines of half a list is not
 * worth the trouble. The result is returned as a React text child, which
 * React escapes, so it is never interpreted as HTML.
 */
export function toPlainText(html: string | null | undefined): string {
  const raw = (html || '').trim();
  if (!raw) return '';

  if (typeof window === 'undefined') {
    return raw
      .replace(/<(?:br|\/p|\/div|\/li|\/h[1-6]|\/tr)\s*\/?>/gi, ' ')
      .replace(/<[^>]*>/g, '')
      .replace(/&nbsp;/gi, ' ')
      .replace(/&amp;/gi, '&')
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/&quot;/gi, '"')
      .replace(/&#39;/gi, "'")
      .replace(/\s+/g, ' ')
      .trim();
  }

  const host = document.createElement('div');
  host.innerHTML = DOMPurify.sanitize(raw, { ALLOWED_TAGS, ALLOWED_ATTR, ALLOWED_URI_REGEXP });
  // Block boundaries become spaces, so "…today</p><p>Next…" does not run together.
  host.querySelectorAll('br, p, div, li, h2, h3, h4, h5, h6, tr').forEach((el) => {
    el.insertAdjacentText('beforeend', ' ');
  });
  return (host.textContent || '').replace(/\s+/g, ' ').trim();
}

/** True when the content has anything in it once tags are taken away. */
export function hasRichContent(html: string | null | undefined): boolean {
  return toPlainText(html).length > 0;
}
