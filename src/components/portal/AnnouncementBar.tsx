'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import SantaSleigh from './SantaSleigh';
import { launch, type FoundingStatus } from '@/lib/launch/config';

/**
 * The slim announcement strip above the investor portal, matching the launch
 * bar on seeitcookit.com: near-black bar, a coloured dot, a short uppercase
 * label, a sentence, and a pill call to action on the right.
 *
 * THE COUNT IS REAL AND IT IS NOT OURS. It comes from seeitcookit.com's public
 * /api/launch/founding through our own /api/founding/status, refreshed every
 * minute. Counting this project's own founding_members table would give a
 * different number, because checkout also runs on the other site; two places
 * each publishing their own total is how customers get told two things.
 *
 * NO NUMBER IS SHOWN UNLESS IT IS KNOWN. When the backend cannot answer the
 * bar falls back to the price line instead of a figure. An invented count is
 * a claim about scarcity made to someone deciding whether to pay.
 *
 * THE BAR HIDES ITSELF when the offer is closed or the last spot has gone, so
 * it cannot go on advertising spots that no longer exist.
 *
 * HEIGHT IS FIXED AT 40px and the sentence truncates rather than wrapping.
 * AppLayout and the portal Sidebar offset themselves by exactly this much, so
 * a bar that grew to two lines on a narrow screen would leave the sidebar
 * overlapping it. The label and the dot drop away on small screens to keep the
 * sentence readable instead.
 */

export const ANNOUNCEMENT_BAR_HEIGHT_PX = 40;

const REFRESH_MS = 60_000;

/** Real spot count, refreshed each minute. Null until known, or when it cannot be had. */
function useFoundingStatus(active: boolean) {
  const [status, setStatus] = useState<FoundingStatus | null>(null);

  useEffect(() => {
    if (!active) return;
    let alive = true;

    const load = () =>
      fetch('/api/founding/status')
        .then((res) => (res.ok ? res.json() : { status: null }))
        .then((body: { status?: FoundingStatus | null }) => {
          if (alive) setStatus(body.status ?? null);
        })
        .catch(() => undefined); // a failed poll leaves the last good answer alone

    load();
    const handle = setInterval(load, REFRESH_MS);
    return () => {
      alive = false;
      clearInterval(handle);
    };
  }, [active]);

  return status;
}

export interface AnnouncementBarProps {
  /** Short uppercase lead-in. Hidden on small screens. */
  label?: string;
  /** Overrides the launch message entirely, count and all. */
  message?: React.ReactNode;
  /** Pill text. Omit along with href to hide the pill entirely. */
  ctaLabel?: string;
  ctaHref?: string;
}

const formatCount = (n: number) => n.toLocaleString('en-US');

export default function AnnouncementBar({
  label,
  message,
  ctaLabel = 'Claim your spot',
  ctaHref = launch.ctaHref,
}: AnnouncementBarProps) {
  const overridden = message !== undefined;
  const status = useFoundingStatus(!overridden);

  const remaining = status ? status.remaining : null;
  const closed = status !== null && (!status.open || remaining === 0);

  if (!overridden && closed) return null;

  const cap = status?.cap ?? launch.cap;
  const resolvedLabel = label ?? `FOUNDING ${formatCount(cap)} LAUNCH`;

  const resolvedMessage =
    message ??
    (remaining !== null ? (
      <>
        Only <strong className="font-bold text-white">{formatCount(remaining)}</strong> of{' '}
        <strong className="font-bold text-white">{formatCount(cap)}</strong> Founding Spots
        Remaining!
      </>
    ) : (
      // No count available. The price is a fact we hold ourselves, so it can
      // be stated where a spot count cannot.
      <>
        Lock in <strong className="font-bold text-white">{launch.foundingPrice}/month</strong> for
        life before prices jump to {launch.publicPrice}/month.
      </>
    ));

  const showCta = Boolean(ctaLabel && ctaHref);

  return (
    <div
      className="fixed top-0 left-0 right-0 z-50 h-10 bg-[#141210] border-b border-white/10 overflow-hidden"
      role="region"
      aria-label="Founding launch notice"
    >
      {/* Santa and reindeer, crossing behind the message.
          Centred with flex, NOT -translate-y-1/2: the santaRide keyframes set
          `transform`, which replaces any transform utility on the same element,
          so a translate-based centring is silently dropped and the rider hangs
          half out of the 40px strip.
          aria-hidden and pointer-events-none: it is pure decoration, it must
          not be announced to a screen reader, and it must never intercept a
          click meant for the Claim button. */}
      <div className="absolute inset-0 pointer-events-none" aria-hidden="true">
        <div className="santa-run absolute left-0 top-0 h-10 flex items-center">
          <span className="santa-rider inline-flex text-amber-400">
            <SantaSleigh />
          </span>
        </div>
      </div>

      <div className="relative z-10 h-full max-w-7xl mx-auto px-3 sm:px-6 flex items-center justify-center gap-2 sm:gap-3">
        {resolvedLabel && (
          <span className="hidden sm:flex items-center gap-2 flex-shrink-0">
            <span className="w-2 h-2 rounded-full bg-orange-500" aria-hidden="true" />
            <span className="text-orange-400 font-extrabold text-xs tracking-widest">
              {resolvedLabel}:
            </span>
          </span>
        )}

        <p className="text-white/90 text-xs sm:text-sm truncate min-w-0">{resolvedMessage}</p>

        {showCta && (
          <Link
            href={ctaHref!}
            className="flex-shrink-0 rounded-full bg-gradient-to-r from-orange-500 to-red-500 px-3 sm:px-4 py-1.5 text-white text-xs font-bold hover:brightness-110 transition-all whitespace-nowrap"
          >
            {ctaLabel} <span aria-hidden="true">→</span>
          </Link>
        )}
      </div>
    </div>
  );
}
