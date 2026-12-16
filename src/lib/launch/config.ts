/**
 * Founding 25,000 launch settings for the portal's announcement bar.
 *
 * THE SPOT COUNT IS NEVER SET HERE. It is owned by the See It. Cook It.
 * backend and read through /api/founding/status. A number typed into this
 * file would be a guess shown to customers as fact - and it would drift the
 * moment a real spot was taken.
 *
 * `cap` below is only a fallback for the label before the first answer
 * arrives; the real cap replaces it as soon as the count loads.
 */

export const launch = {
  cap: 25_000,
  /** Used by the fallback line when no count can be had. */
  foundingPrice: '$29',
  publicPrice: '$59',
  ctaHref: '/secret-access',
} as const;

export interface FoundingStatus {
  cap: number;
  claimed: number;
  remaining: number;
  open: boolean;
}

/**
 * Accepts the source's answer only if it is wholly sane, else null.
 *
 * A half-parsed body must not reach the screen: "Only NaN of 25,000" is worse
 * than no count at all. `claimed` is clamped to `cap` so an overshoot upstream
 * cannot render a negative number of spots remaining.
 */
export function sanitizeFoundingStatus(raw: unknown): FoundingStatus | null {
  const status = (raw as { status?: Record<string, unknown> } | null)?.status;
  if (!status) return null;
  const { cap, claimed } = status;
  if (!Number.isSafeInteger(cap) || !Number.isSafeInteger(claimed)) return null;
  if ((cap as number) <= 0 || (claimed as number) < 0) return null;
  const taken = Math.min(claimed as number, cap as number);
  return {
    cap: cap as number,
    claimed: taken,
    remaining: (cap as number) - taken,
    open: status.open === true,
  };
}
