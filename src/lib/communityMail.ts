import 'server-only';
import nodemailer from 'nodemailer';
import { getMailConfig, isMailConfigured } from '@/lib/mailer';

/**
 * Mail for the Chew Community double opt-in, and the internal heads-up.
 *
 * Separate from lib/mailer's bulk sender: these are one-off transactional
 * messages, and a confirmation must never go out through a path that can be
 * used for marketing.
 */

const esc = (v: string) =>
  v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const transport = () => {
  const config = getMailConfig();
  if (!config) return null;
  return {
    config,
    send: nodemailer.createTransport({
      host: config.host,
      port: config.port,
      secure: config.secure,
      auth: { user: config.user, pass: config.password },
    }),
  };
};

/**
 * The double opt-in message. Nothing promotional belongs in here: until the
 * link is followed there is no permission to market, so this does one job.
 */
export async function sendEmailConfirmation(opts: {
  to: string; firstName: string; confirmUrl: string;
}): Promise<void> {
  const t = transport();
  if (!t) { console.warn('[community] SMTP not configured; no confirmation email sent.'); return; }

  const text =
`Hi ${opts.firstName},

You asked to receive email updates from Chew Network — recipes, community news, product updates and offers.

Confirm that it was you and we will start sending:
${opts.confirmUrl}

If you did not ask for this, ignore this message and nothing will be sent.

Chew Network`;

  const html =
    `<div style="font-family:system-ui,-apple-system,'Segoe UI',sans-serif;font-size:15px;line-height:1.6;color:#1a1f1b">` +
    `<p>Hi ${esc(opts.firstName)},</p>` +
    `<p>You asked to receive email updates from Chew Network &mdash; recipes, community news, product updates and offers.</p>` +
    `<p style="margin:28px 0"><a href="${esc(opts.confirmUrl)}" ` +
    `style="background:#f97316;color:#fff;padding:13px 26px;border-radius:10px;text-decoration:none;font-weight:700;display:inline-block">` +
    `Yes, confirm my email updates</a></p>` +
    `<p style="font-size:13px;color:#5a635c">Or paste this into your browser:<br>${esc(opts.confirmUrl)}</p>` +
    `<p style="font-size:13px;color:#5a635c">If you did not ask for this, ignore this message and nothing will be sent.</p>` +
    `</div>`;

  await t.send.sendMail({
    from: t.config.from,
    to: opts.to,
    subject: 'Confirm your Chew Network email updates',
    text, html,
  });
}

/**
 * Always told, with no configuration needed. This is a company role address,
 * so it is safe in a public repository in a way a personal address is not -
 * and it means a signup is never silently unannounced because an environment
 * variable has not been set yet.
 */
const ALWAYS_NOTIFY = ['info@chewnetwork.com'];

/** Internal heads-up. Never blocks a signup. */
export async function notifyTeam(rows: [string, string][], subject: string, replyTo?: string): Promise<void> {
  const fromEnv = (process.env.COMMUNITY_NOTIFY_EMAILS ?? '')
    .split(',').map((s) => s.trim())
    .filter((s) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s));

  // The environment variable ADDS to the default rather than replacing it, so
  // a typo in Netlify cannot quietly cut off every notification.
  const to = [...new Set([...ALWAYS_NOTIFY, ...fromEnv].map((a) => a.toLowerCase()))];

  if (!fromEnv.length) {
    console.warn('[community] COMMUNITY_NOTIFY_EMAILS is unset; only ' +
                 ALWAYS_NOTIFY.join(', ') + ' was told.');
  }
  const t = transport();
  if (!t) { console.warn('[community] SMTP not configured; team not told.'); return; }

  const text = rows.map(([k, v]) => `${k}: ${v}`).join('\n');
  const html =
    `<div style="font-family:system-ui,-apple-system,'Segoe UI',sans-serif;font-size:15px;color:#1a1f1b">` +
    `<table style="border-collapse:collapse">` +
    rows.map(([k, v]) =>
      `<tr><td style="padding:4px 16px 4px 0;color:#5a635c;vertical-align:top">${esc(k)}</td>` +
      `<td style="padding:4px 0"><strong>${esc(v)}</strong></td></tr>`).join('') +
    `</table></div>`;

  await t.send.sendMail({ from: t.config.from, to: to.join(', '), replyTo, subject, text, html });
}

export { isMailConfigured };
