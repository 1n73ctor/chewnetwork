'use client';

import React, { useMemo } from 'react';
import { formatMoney, maskEmail } from '@/lib/affiliate';
import { BanknotesIcon } from '@heroicons/react/24/outline';

export interface AdminReferralRow {
  id: string;
  created_at: string;
  affiliate_code: string;
  referred_email: string | null;
  plan_name: string | null;
  gross_amount: number;
  commission_amount: number;
  currency: string;
  status: 'confirmed' | 'reversed' | 'paid';
  investors: { first_name: string; last_name: string; email: string; investor_id: string } | null;
}

export interface AffiliatesViewProps {
  rows: AdminReferralRow[];
  loading: boolean;
  error: string;
  busy: string | null;
  onMarkPaid: (id: string) => void;
}

/**
 * The admin view, with no data fetching in it - see AffiliateView for why.
 */
export default function AffiliatesView({
  rows,
  loading,
  error,
  busy,
  onMarkPaid,
}: AffiliatesViewProps) {
  const markPaid = onMarkPaid;

  // Owed per investor, so a payout is one transfer rather than one per referral.
  const owedByInvestor = useMemo(() => {
    const map = new Map<string, { name: string; investorId: string; owed: number; count: number }>();
    for (const r of rows) {
      if (r.status !== 'confirmed' || !r.investors) continue;
      const key = r.investors.email;
      const name = `${r.investors.first_name} ${r.investors.last_name}`.trim();
      const prev = map.get(key) ?? { name, investorId: r.investors.investor_id, owed: 0, count: 0 };
      prev.owed += r.commission_amount;
      prev.count += 1;
      map.set(key, prev);
    }
    return [...map.entries()].sort((a, b) => b[1].owed - a[1].owed);
  }, [rows]);

  const totalOwed = owedByInvestor.reduce((sum, [, v]) => sum + v.owed, 0);

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-white text-2xl font-bold">Affiliate Commissions</h1>
        <p className="text-muted-foreground text-sm mt-1">
          50% of the first payment, earned when someone subscribes through an investor&rsquo;s link.
        </p>
      </div>

      {error && (
        <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="stat-card border-primary/40">
          <p className="text-muted-foreground text-xs">Awaiting payout</p>
          <p className="text-primary text-2xl font-bold mt-1">
            {loading ? '—' : formatMoney(totalOwed)}
          </p>
        </div>
        <div className="stat-card">
          <p className="text-muted-foreground text-xs">Investors owed</p>
          <p className="text-white text-2xl font-bold mt-1">
            {loading ? '—' : owedByInvestor.length}
          </p>
        </div>
        <div className="stat-card">
          <p className="text-muted-foreground text-xs">Referrals recorded</p>
          <p className="text-white text-2xl font-bold mt-1">{loading ? '—' : rows.length}</p>
        </div>
      </div>

      {/* Who to pay */}
      <div className="bg-dark-panel border border-white/10 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-white/10 flex items-center gap-2">
          <BanknotesIcon className="w-5 h-5 text-primary" />
          <h2 className="text-white font-semibold">Owed by investor</h2>
        </div>
        {loading ? (
          <p className="px-5 py-8 text-sm text-muted-foreground">Loading…</p>
        ) : owedByInvestor.length === 0 ? (
          <p className="px-5 py-8 text-sm text-muted-foreground">Nothing is currently owed.</p>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-muted-foreground text-xs border-b border-white/10">
                <th className="px-5 py-3 font-medium">Investor</th>
                <th className="px-5 py-3 font-medium">Email</th>
                <th className="px-5 py-3 font-medium text-right">Referrals</th>
                <th className="px-5 py-3 font-medium text-right">Owed</th>
              </tr>
            </thead>
            <tbody>
              {owedByInvestor.map(([email, v]) => (
                <tr key={email} className="border-b border-white/5 last:border-0">
                  <td className="px-5 py-3 text-white">{v.name}</td>
                  <td className="px-5 py-3 text-white/70">{email}</td>
                  <td className="px-5 py-3 text-right text-white/70">{v.count}</td>
                  <td className="px-5 py-3 text-right font-semibold text-green-400">
                    {formatMoney(v.owed)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Every referral */}
      <div className="bg-dark-panel border border-white/10 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-white/10">
          <h2 className="text-white font-semibold">All referrals</h2>
        </div>
        {loading ? (
          <p className="px-5 py-8 text-sm text-muted-foreground">Loading…</p>
        ) : rows.length === 0 ? (
          <p className="px-5 py-8 text-sm text-muted-foreground">
            No referrals yet. They appear here as soon as someone subscribes through a link.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-muted-foreground text-xs border-b border-white/10">
                  <th className="px-5 py-3 font-medium">Date</th>
                  <th className="px-5 py-3 font-medium">Earned by</th>
                  <th className="px-5 py-3 font-medium">Code</th>
                  <th className="px-5 py-3 font-medium">Subscriber</th>
                  <th className="px-5 py-3 font-medium">Plan</th>
                  <th className="px-5 py-3 font-medium text-right">Paid</th>
                  <th className="px-5 py-3 font-medium text-right">Commission</th>
                  <th className="px-5 py-3 font-medium">Status</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className="border-b border-white/5 last:border-0">
                    <td className="px-5 py-3 text-white/70 whitespace-nowrap">
                      {new Date(r.created_at).toLocaleDateString()}
                    </td>
                    <td className="px-5 py-3 text-white">
                      {r.investors
                        ? `${r.investors.first_name} ${r.investors.last_name}`
                        : '—'}
                    </td>
                    <td className="px-5 py-3 font-mono text-xs text-white/60">
                      {r.affiliate_code}
                    </td>
                    <td className="px-5 py-3 text-white/70">{maskEmail(r.referred_email)}</td>
                    <td className="px-5 py-3 text-white/70">{r.plan_name || '—'}</td>
                    <td className="px-5 py-3 text-right text-white/60 whitespace-nowrap">
                      {formatMoney(r.gross_amount, r.currency)}
                    </td>
                    <td
                      className={`px-5 py-3 text-right font-semibold whitespace-nowrap ${
                        r.status === 'reversed' ? 'text-gray-500 line-through' : 'text-green-400'
                      }`}
                    >
                      {formatMoney(r.commission_amount, r.currency)}
                    </td>
                    <td className="px-5 py-3 whitespace-nowrap">
                      {r.status === 'confirmed' ? (
                        <button
                          onClick={() => markPaid(r.id)}
                          disabled={busy === r.id}
                          className="text-xs rounded-full bg-primary/20 text-primary px-3 py-1 font-semibold hover:bg-primary/30 transition disabled:opacity-50"
                        >
                          {busy === r.id ? 'Saving…' : 'Mark paid'}
                        </button>
                      ) : (
                        <span
                          className={`text-xs px-2 py-1 rounded-full font-semibold ${
                            r.status === 'paid'
                              ? 'bg-blue-500/15 text-blue-400'
                              : 'bg-gray-500/15 text-gray-400'
                          }`}
                        >
                          {r.status === 'paid' ? 'PAID' : 'REFUNDED'}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
