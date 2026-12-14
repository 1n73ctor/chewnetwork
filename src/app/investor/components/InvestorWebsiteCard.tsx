'use client';

import React from 'react';
import { useAuth } from '@/contexts/AuthContext';
import InvestorWebsite from './InvestorWebsite';

/**
 * Reads the signed-in investor and hands it to the presentational card.
 * Kept apart so the card itself can be rendered with any state for review.
 */
export default function InvestorWebsiteCard() {
  const { investorProfile, loading } = useAuth();

  return (
    <InvestorWebsite
      loading={loading}
      websiteUrl={investorProfile?.websiteUrl || null}
      status={investorProfile?.creatorWebsiteStatus || ''}
    />
  );
}
