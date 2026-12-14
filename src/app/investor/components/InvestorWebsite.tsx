'use client';

import React from 'react';
import Link from 'next/link';
import { GlobeAltIcon, ArrowTopRightOnSquareIcon } from '@heroicons/react/24/outline';
import { displayWebsiteUrl, normaliseWebsiteUrl } from '@/lib/website';

export interface InvestorWebsiteProps {
  loading: boolean;
  /** As stored. Null or an unsafe address is treated as no site. */
  websiteUrl: string | null;
  /** Free text from the Creator Programs screen, e.g. 'IN DEVELOPMENT'. */
  status: string;
}

/**
 * The investor's own website, on their dashboard.
 *
 * Three states, because most investors have no site and a card that only
 * handles the happy path would show them an empty box with no explanation:
 *
 *   live        - an address is set: show it and let them open it
 *   in progress - no address yet, but admin has recorded a status
 *   none        - neither: say so, and point at where it is arranged
 *
 * The address is re-checked here even though the database constrains it. This
 * is the place it becomes a clickable link, and a bundle can be running
 * against a database that has not had the migration applied yet.
 */
export default function InvestorWebsite({ loading, websiteUrl, status }: InvestorWebsiteProps) {
  const safe = normaliseWebsiteUrl(websiteUrl);
  const pretty = displayWebsiteUrl(websiteUrl);
  const statusText = (status || '').trim();

  return (
    <div className="bg-card border border-border rounded-xl p-4">
      <div className="flex items-center gap-2 mb-3">
        <GlobeAltIcon className="w-4 h-4 text-primary" />
        <h3 className="text-white font-bold text-sm">My Website</h3>
      </div>

      {loading ? (
        <div className="animate-pulse space-y-2">
          <div className="h-4 bg-border rounded w-3/4" />
          <div className="h-8 bg-border rounded" />
        </div>
      ) : safe ? (
        <>
          <div className="bg-background/50 rounded-lg p-3 mb-3">
            <p className="text-xs text-muted-foreground mb-0.5">Your site is live at</p>
            <p className="text-white font-bold text-sm break-all">{pretty}</p>
            {statusText && (
              <span className="inline-block mt-2 text-[10px] px-2 py-0.5 rounded-full bg-green-500/15 text-green-400 font-semibold tracking-wide">
                {statusText.toUpperCase()}
              </span>
            )}
          </div>

          {/* noopener/noreferrer: the destination is typed by an admin, and
              without them the opened page gets a handle on this one. */}
          <a
            href={safe}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full flex items-center justify-center gap-2 bg-primary hover:bg-primary/90 text-white font-bold py-2.5 rounded-xl text-sm transition-all"
          >
            <ArrowTopRightOnSquareIcon className="w-4 h-4" />
            Visit My Site
          </a>
        </>
      ) : statusText ? (
        <>
          <div className="bg-background/50 rounded-lg p-3 mb-3">
            <p className="text-xs text-muted-foreground mb-1">Status</p>
            <span className="inline-block text-[10px] px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-400 font-semibold tracking-wide">
              {statusText.toUpperCase()}
            </span>
            <p className="text-xs text-muted-foreground mt-2">
              Your site is being built. The address will appear here as soon as it is live.
            </p>
          </div>
          <Link
            href="/investor/build-with-chew"
            className="w-full flex items-center justify-center gap-2 border border-border hover:border-primary text-white font-semibold py-2.5 rounded-xl text-sm transition-all"
          >
            View Build Progress
          </Link>
        </>
      ) : (
        <>
          <div className="bg-background/50 rounded-lg p-3 mb-3">
            <p className="text-white font-semibold text-sm">No website yet</p>
            <p className="text-xs text-muted-foreground mt-1">
              A website is part of the Build With Chew programme. Speak to us about getting yours
              set up.
            </p>
          </div>
          <Link
            href="/investor/build-with-chew"
            className="w-full flex items-center justify-center gap-2 border border-border hover:border-primary text-white font-semibold py-2.5 rounded-xl text-sm transition-all"
          >
            Build With Chew
          </Link>
        </>
      )}
    </div>
  );
}
