'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  ClipboardDocumentIcon,
  CheckIcon,
  BanknotesIcon,
} from '@heroicons/react/24/outline';
import { AFFILIATE_COMMISSION_RATE } from '@/lib/affiliate';

export interface AffiliateLinkCardViewProps {
  loading: boolean;
  /** Empty while no code has been issued. */
  link: string;
}

/**
 * The investor's affiliate link, on their dashboard.
 *
 * A short version of /investor/affiliate on purpose: the link and a way to
 * copy it, then a path to the full page for earnings. Repeating the totals
 * here would mean two places showing a money figure, which can disagree if
 * one is ever changed and the other is not.
 */
export default function AffiliateLinkCardView({ loading, link }: AffiliateLinkCardViewProps) {
  const [copied, setCopied] = useState(false);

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
    <div className="bg-card border border-border rounded-xl p-4">
      <div className="flex items-center gap-2 mb-3">
        <BanknotesIcon className="w-4 h-4 text-primary" />
        <h3 className="text-white font-bold text-sm">My Affiliate Link</h3>
      </div>

      {loading ? (
        <div className="animate-pulse space-y-2">
          <div className="h-4 bg-border rounded w-3/4" />
          <div className="h-8 bg-border rounded" />
        </div>
      ) : link ? (
        <>
          <div className="bg-background/50 rounded-lg p-3 mb-3">
            <p className="text-xs text-muted-foreground mb-1">
              Earn {Math.round(AFFILIATE_COMMISSION_RATE * 100)}% of the first payment
            </p>
            <p className="text-white text-xs font-mono break-all leading-relaxed">{link}</p>
          </div>

          <button
            onClick={copy}
            className="w-full flex items-center justify-center gap-2 bg-primary hover:bg-primary/90 text-white font-bold py-2.5 rounded-xl text-sm transition-all mb-2"
          >
            {copied ? (
              <>
                <CheckIcon className="w-4 h-4" /> Copied
              </>
            ) : (
              <>
                <ClipboardDocumentIcon className="w-4 h-4" /> Copy Link
              </>
            )}
          </button>

          <Link
            href="/investor/affiliate"
            className="w-full flex items-center justify-center gap-2 border border-border hover:border-primary text-white font-semibold py-2.5 rounded-xl text-sm transition-all"
          >
            View My Earnings
          </Link>
        </>
      ) : (
        <div className="bg-background/50 rounded-lg p-3">
          <p className="text-white font-semibold text-sm">Link not issued yet</p>
          <p className="text-xs text-muted-foreground mt-1">
            Your referral code is being set up. Contact the investor hotline if it does not appear.
          </p>
        </div>
      )}
    </div>
  );
}
