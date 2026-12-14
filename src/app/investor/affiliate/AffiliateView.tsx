'use client';

import React, { useMemo } from 'react';
import {
  AFFILIATE_COMMISSION_RATE,
  formatMoney,
  maskEmail,
  summariseReferrals,
  type AffiliateReferral,
} from '@/lib/affiliate';
import {
  ClipboardDocumentIcon,
  CheckIcon,
  LinkIcon,
  BanknotesIcon,
} from '@heroicons/react/24/outline';

const statusStyles: Record<string, { label: string; className: string }> = {
  confirmed: { label: 'EARNED', className: 'bg-green-500/15 text-green-400' },
  paid: { label: 'PAID', className: 'bg-blue-500/15 text-blue-400' },
  reversed: { label: 'REFUNDED', className: 'bg-gray-500/15 text-gray-400' },
};

export interface AffiliateViewProps {
  loading: boolean;
  rowsLoading: boolean;
  /** Empty while the code has not been issued yet. */
  link: string;
  rows: AffiliateReferral[];
  copied: boolean;
  onCopy: () => void;
}

/**
 * Everything the investor sees, with no data fetching in it.
 *
 * Split out so the page itself is only the query, and so this exact component
 * can be rendered with sample data for review. A screenshot of a near-copy
 * proves nothing about what ships.
 */
export default function AffiliateView({
  loading,
  rowsLoading,
  link,
  rows,
  copied,
  onCopy,
}: AffiliateViewProps) {
  const totals = useMemo(() => summariseReferrals(rows), [rows]);
  const copy = onCopy;

  return (
    <div className="p-4 lg:p-6 space-y-4 max-w-screen-2xl mx-auto">
      <div>
        <h1 className="text-white text-2xl font-bold">Affiliate Program</h1>
        <p className="text-muted-foreground text-sm mt-1">
          Earn {Math.round(AFFILIATE_COMMISSION_RATE * 100)}% of the first payment when someone
          subscribes through your link.
        </p>
      </div>

      {/* ---- The link ---- */}
      <div className="bg-dark-panel border border-white/10 rounded-xl p-5">
        <div className="flex items-center gap-2 mb-3">
          <LinkIcon className="w-5 h-5 text-primary" />
          <h2 className="text-white font-semibold">Your affiliate link</h2>
        </div>

        {loading ? (
          <div className="h-11 rounded-lg bg-white/5 animate-pulse" />
        ) : link ? (
          <div className="flex flex-col sm:flex-row gap-2">
            <code className="flex-1 min-w-0 truncate bg-black/40 border border-white/10 rounded-lg px-3 py-2.5 text-sm text-white/90">
              {link}
            </code>
            <button
              onClick={copy}
              className="flex-shrink-0 inline-flex items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-white hover:brightness-110 transition"
            >
              {copied ? (
                <>
                  <CheckIcon className="w-4 h-4" /> Copied
                </>
              ) : (
                <>
                  <ClipboardDocumentIcon className="w-4 h-4" /> Copy link
                </>
              )}
            </button>
          </div>
        ) : (
          <p className="text-sm text-amber-400">
            Your referral code has not been issued yet. Please contact the investor hotline.
          </p>
        )}

        <p className="text-xs text-muted-foreground mt-3">
          Share this anywhere. When someone subscribes after following it, the commission is
          recorded against your account automatically.
        </p>
      </div>

      {/* ---- Totals ---- */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          { label: 'Referrals', value: String(totals.referrals) },
          { label: 'Total earned', value: formatMoney(totals.earned) },
          { label: 'Awaiting payout', value: formatMoney(totals.awaitingPayout), highlight: true },
          { label: 'Paid out', value: formatMoney(totals.paid) },
        ].map((s) => (
          // stat-card is the portal's own card style. An earlier version used
          // bg-primary/5 here and rendered white text on a near-white panel.
          <div key={s.label} className={`stat-card ${s.highlight ? 'border-primary/40' : ''}`}>
            <p className="text-muted-foreground text-xs">{s.label}</p>
            <p className={`text-xl font-bold mt-1 ${s.highlight ? 'text-primary' : 'text-white'}`}>
              {rowsLoading ? '—' : s.value}
            </p>
          </div>
        ))}
      </div>

      {/* ---- The referrals themselves ---- */}
      <div className="bg-dark-panel border border-white/10 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-white/10 flex items-center gap-2">
          <BanknotesIcon className="w-5 h-5 text-primary" />
          <h2 className="text-white font-semibold">Your referrals</h2>
        </div>

        {rowsLoading ? (
          <p className="px-5 py-8 text-sm text-muted-foreground">Loading…</p>
        ) : rows.length === 0 ? (
          <div className="px-5 py-10 text-center">
            <p className="text-white font-medium">No referrals yet</p>
            <p className="text-sm text-muted-foreground mt-1">
              Share your link above. Anyone who subscribes through it will appear here.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-muted-foreground text-xs border-b border-white/10">
                  <th className="px-5 py-3 font-medium">Date</th>
                  <th className="px-5 py-3 font-medium">Subscriber</th>
                  <th className="px-5 py-3 font-medium">Plan</th>
                  <th className="px-5 py-3 font-medium text-right">They paid</th>
                  <th className="px-5 py-3 font-medium text-right">You earned</th>
                  <th className="px-5 py-3 font-medium">Status</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const s = statusStyles[r.status] ?? statusStyles.confirmed;
                  const off = r.status === 'reversed';
                  return (
                    <tr key={r.id} className="border-b border-white/5 last:border-0">
                      <td className="px-5 py-3 text-white/80 whitespace-nowrap">
                        {new Date(r.created_at).toLocaleDateString()}
                      </td>
                      <td className="px-5 py-3 text-white/80">{maskEmail(r.referred_email)}</td>
                      <td className="px-5 py-3 text-white/80">{r.plan_name || '—'}</td>
                      <td className="px-5 py-3 text-right text-white/60 whitespace-nowrap">
                        {formatMoney(r.gross_amount, r.currency)}
                      </td>
                      <td
                        className={`px-5 py-3 text-right font-semibold whitespace-nowrap ${
                          off ? 'text-gray-500 line-through' : 'text-green-400'
                        }`}
                      >
                        {formatMoney(r.commission_amount, r.currency)}
                      </td>
                      <td className="px-5 py-3">
                        <span className={`text-xs px-2 py-1 rounded-full font-semibold ${s.className}`}>
                          {s.label}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Said plainly, because a vague commission promise is how disputes
          start. Each of these is a real rule enforced in the code. */}
      <div className="bg-dark-panel border border-white/10 rounded-xl p-5">
        <h2 className="text-white font-semibold mb-3">How it works</h2>
        <ul className="space-y-2 text-sm text-muted-foreground list-disc pl-5">
          <li>
            You earn <strong className="text-white">50% of the first payment</strong> only.
            Renewals after that do not earn commission.
          </li>
          <li>
            The commission follows what was actually paid, so a discount code reduces it.
          </li>
          <li>
            If the subscriber is refunded in full, the commission is reversed and shown as
            refunded above.
          </li>
          <li>
            Payouts are made by Chew Network directly. Amounts shown as awaiting payout have been
            earned but not yet sent.
          </li>
        </ul>
      </div>
    </div>
  );
}
