'use client';

import React, { useEffect, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { affiliateLink } from '@/lib/affiliate';
import AffiliateLinkCardView from './AffiliateLinkCard';

/** Reads the signed-in investor and builds the link from this origin. */
export default function AffiliateLinkCard() {
  const { investorProfile, loading } = useAuth();
  const [origin, setOrigin] = useState('');

  useEffect(() => setOrigin(window.location.origin), []);

  const code = investorProfile?.affiliateCode || '';
  const link = code && origin ? affiliateLink(code, origin) : '';

  return <AffiliateLinkCardView loading={loading || (Boolean(code) && !origin)} link={link} />;
}
