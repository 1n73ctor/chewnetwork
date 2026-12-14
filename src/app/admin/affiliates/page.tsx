'use client';

import React, { useEffect, useState } from 'react';
import { AdminLayout } from '../certificates/page';
import { getClient } from '@/lib/supabase/client';
import AffiliatesView, { type AdminReferralRow } from './AffiliatesView';

/**
 * What each investor is owed, so commissions can be paid by hand.
 *
 * Payouts happen outside this system, so the only thing that changes here is
 * the mark: an admin records that a commission has been settled. The money
 * figures themselves are written solely by the Stripe webhook and are never
 * editable from a screen - a commission that can be typed in is a commission
 * that can be invented.
 */
export default function AdminAffiliatesPage() {
  const [rows, setRows] = useState<AdminReferralRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<string | null>(null);

  const load = async () => {
    const { data, error: err } = await getClient()
      .from('affiliate_referrals')
      .select(
        'id, created_at, affiliate_code, referred_email, plan_name, gross_amount, commission_amount, currency, status, investors(first_name, last_name, email, investor_id)'
      )
      .order('created_at', { ascending: false });
    if (err) setError(err.message);
    setRows((data as unknown as AdminReferralRow[]) ?? []);
    setLoading(false);
  };

  useEffect(() => {
    load();
  }, []);

  const markPaid = async (id: string) => {
    setBusy(id);
    const { error: err } = await getClient()
      .from('affiliate_referrals')
      .update({ status: 'paid', paid_at: new Date().toISOString() })
      .eq('id', id);
    if (err) setError(err.message);
    else await load();
    setBusy(null);
  };

  return (
    <AdminLayout activeId="affiliates">
      <AffiliatesView
        rows={rows}
        loading={loading}
        error={error}
        busy={busy}
        onMarkPaid={markPaid}
      />
    </AdminLayout>
  );
}
