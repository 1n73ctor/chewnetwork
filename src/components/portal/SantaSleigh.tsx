import React from 'react';

/**
 * Santa's sleigh and reindeer team, drawn rather than photographed.
 *
 * WHY ARTWORK AND NOT A VIDEO: the strip this rides across is 40px tall, and a
 * video file is an opaque rectangle - it cannot fly over a background, only sit
 * in a box. Stock clips of a sleigh are filmed footage with their own night-sky
 * background and no alpha channel, so one would read as a small video window
 * sliding about, not a sleigh. This is a few KB, stays sharp at any size, needs
 * no download or licence, and can be tinted by its parent.
 *
 * It faces right because the ride travels left to right; do not mirror it.
 * Colour comes from `currentColor`, so set `text-*` on the parent.
 */
export default function SantaSleigh({ className = '' }: { className?: string }) {
  return (
    <svg
      viewBox="-30 0 180 30"
      width="180"
      height="30"
      className={className}
      fill="currentColor"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {/* Sparkle trail, falling away behind the sleigh. */}
      <g stroke="none">
        <circle cx="-4" cy="18" r="1.5" opacity="0.75" />
        <circle cx="-12" cy="13" r="1.1" opacity="0.5" />
        <circle cx="-19" cy="21" r="0.9" opacity="0.32" />
        <circle cx="-27" cy="15.5" r="0.7" opacity="0.2" />
      </g>

      {/* Sleigh: runner with a front curl, curled-back body, sack, Santa. */}
      <path d="M2.6 24.6 q-2.4 -0.4 -1.6 -2.2 q0.6 -1.2 2.6 -1.2 l29 0 q8.4 0 9.6 -7.4" fill="none" strokeWidth="2" />
      <path d="M7 22 l0 -7 q0 -6 6.5 -7.6 q-3.4 3.6 -2.4 7.6 l0 1.4 l16 0 q7.4 0 8.4 5.6 z" />
      <circle cx="15.5" cy="12.6" r="3.6" />
      <circle cx="20.4" cy="14" r="2.8" />
      <path d="M26 18 q0 -6 5 -6 q5 0 5 6 z" />
      <circle cx="31" cy="9.4" r="2.9" />
      <path d="M28.2 8.2 q1.2 -5.2 6.2 -4.4 l-1.8 4.2 z" />
      <circle cx="34.8" cy="3.6" r="1.3" />

      {/* Reins, in two spans so neither crosses a reindeer's back. */}
      <path d="M36 13 C 50 9.5, 64 11.5, 76 14.6" fill="none" strokeWidth="1.3" />
      <path d="M85 10 C 100 5.5, 110 6.5, 121.5 12.6" fill="none" strokeWidth="1.3" />

      {/* Reindeer, airborne: forelegs tucked, hind legs trailing. */}
      {[
        { x: 56, y: 2 },
        { x: 102, y: 0 },
      ].map((d) => (
        <g key={d.x} transform={`translate(${d.x} ${d.y})`}>
          <g transform="rotate(-6 14 15)">
            <ellipse cx="14" cy="15" rx="10" ry="3.7" />
          </g>
          <circle cx="21.4" cy="13.8" r="3.5" />
          <path d="M21.8 13 L27 7.4" fill="none" strokeWidth="4" />
          <path d="M26.2 7.6 q4.2 -2.4 7.8 0.4 q-1.4 2.2 -3.6 2.8 q-2.8 0.8 -4.6 -0.6 z" />
          <path d="M27.8 5.4 l2.8 -1.4" fill="none" strokeWidth="1.6" />
          <path d="M27.4 5.6 C 25.6 1.8, 22.6 0.6, 20.4 1.8 M24.6 1.2 l-0.8 -2.4 M22.2 1.1 l-1.2 -2.2" fill="none" strokeWidth="1.3" />
          <path d="M4.4 13 l-3 -2.6" fill="none" strokeWidth="1.9" />
          <path d="M20.6 17 q3 3.2 1.6 5.4 q-1.4 2 -3.8 1.4" fill="none" strokeWidth="1.8" />
          <path d="M18 17.4 q2.6 3 1.2 5.2" fill="none" strokeWidth="1.6" />
          <path d="M8.4 17.2 q-3.4 3.4 -7 4.2" fill="none" strokeWidth="1.8" />
          <path d="M10.4 17.6 q-2.6 4 -5.6 5.6" fill="none" strokeWidth="1.6" />
        </g>
      ))}
    </svg>
  );
}
