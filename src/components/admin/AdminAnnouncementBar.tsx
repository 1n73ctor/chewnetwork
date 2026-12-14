'use client';

import React from 'react';
import Link from 'next/link';
import SantaSleigh from './SantaSleigh';

/**
 * The slim announcement strip that sits above the back office, matching the
 * one on the public site: near-black bar, a coloured dot, a short uppercase
 * label, a sentence, and a pill call to action on the right.
 *
 * Every piece of wording is a prop rather than baked in, because the message
 * is the part that changes - the strip itself does not. The defaults carry the
 * Founding launch pitch and point at /secret-access, matching the strip on
 * seeitcookit.com.
 *
 * THE COUNT IS NOT LIVE. It reads "25,000 of 25,000" exactly as supplied; no
 * figure here is derived from the database. If it should fall as spots are
 * taken, that is a real change with a real source behind it, not a default.
 *
 * HEIGHT IS FIXED AT 40px and the sentence truncates rather than wrapping.
 * AdminLayout offsets the fixed sidebar and the main column by exactly this
 * much, so a bar that grew to two lines on a narrow screen would leave the
 * sidebar overlapping it. The label and the dot drop away on small screens to
 * keep the sentence readable instead.
 */

export const ADMIN_BAR_HEIGHT_PX = 40;

export interface AdminAnnouncementBarProps {
  /** Short uppercase lead-in, e.g. "LIVE DATA". Hidden on small screens. */
  label?: string;
  /** The sentence itself. Truncates on narrow screens. */
  message?: React.ReactNode;
  /** Pill text. Omit along with href to hide the pill entirely. */
  ctaLabel?: string;
  ctaHref?: string;
}

export default function AdminAnnouncementBar({
  label = 'FOUNDING 25,000 LAUNCH',
  message = (
    <>
      Only <strong className="font-bold text-white">25,000</strong> of{' '}
      <strong className="font-bold text-white">25,000</strong> Founding Spots Remaining!
    </>
  ),
  ctaLabel = 'Claim your spot',
  ctaHref = '/secret-access',
}: AdminAnnouncementBarProps) {
  const showCta = Boolean(ctaLabel && ctaHref);

  return (
    <div
      className="fixed top-0 left-0 right-0 z-50 h-10 bg-[#141210] border-b border-white/10 overflow-hidden"
      role="region"
      aria-label="Administrator notice"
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
        {label && (
          <span className="hidden sm:flex items-center gap-2 flex-shrink-0">
            <span className="w-2 h-2 rounded-full bg-orange-500" aria-hidden="true" />
            <span className="text-orange-400 font-extrabold text-xs tracking-widest">{label}:</span>
          </span>
        )}

        <p className="text-white/90 text-xs sm:text-sm truncate min-w-0">{message}</p>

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
