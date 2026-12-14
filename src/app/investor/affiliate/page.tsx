'use client';

import React, { useEffect, useState } from 'react';
import AppLayout from '@/components/portal/AppLayout';
import { useAuth } from '@/contexts/AuthContext';
import { getClient } from '@/lib/supabase/client';
import { affiliateLink, type AffiliateReferral } from '@/lib/affiliate';
import AffiliateView from './AffiliateView';

export default function AffiliatePage() {
  const { investorProfile, loading } = useAuth();
  const [rows, setRows] = useState<AffiliateReferral[]>([]);
  const [rowsLoading, setRowsLoading] = useState(true);
  const [copied, setCopied] = useState(false);
  const [origin, setOrigin] = useState('');

  // The link has to be built from the browser's own origin so it is correct on
  // a deploy preview as well as production.
  useEffect(() => setOrigin(window.location.origin), []);

  useEffect(() => {
    let cancelled = false;
    // RLS restricts this to the signed-in investor's own rows; there is no
    // investor id in the query, so it cannot be pointed at anyone else.
    getClient()
      .from('affiliate_referrals')
      .select(
        'id, created_at, referred_email, plan_name, gross_amount, commission_amount, currency, status'
      )
      .order('created_at', { ascending: false })
      .then(({ data }) => {
        if (cancelled) return;
        setRows((data as AffiliateReferral[]) ?? []);
        setRowsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const code = investorProfile?.affiliateCode || '';
  const link = code && origin ? affiliateLink(code, origin) : '';

  const copy = async () => {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard access can be refused; the link is on screen to copy by hand.
    }
  };

  return (
    <AppLayout>
      <AffiliateView
        loading={loading}
        rowsLoading={rowsLoading}
        link={link}
        rows={rows}
        copied={copied}
        onCopy={copy}
      />
    </AppLayout>
  );
}
