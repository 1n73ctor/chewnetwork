import { NextResponse } from 'next/server';
import { sanitizeFoundingStatus, type FoundingStatus } from '@/lib/launch/config';

/**
 * Live Founding spot count for the portal's announcement bar.
 *
 * The count is owned by the See It. Cook It. backend, which seeitcookit.com
 * exposes publicly at /api/launch/founding. This route reads that endpoint on
 * the server (no CORS, no key needed) and passes on only the numbers.
 *
 * NEVER A MADE-UP NUMBER. If the source is unreachable or sends anything odd,
 * this returns `{ status: null }` and the bar shows its sentence without a
 * count, rather than a stale or invented figure.
 *
 * Source URL is FOUNDING_STATUS_URL; it defaults to the live site.
 */

export const dynamic = 'force-dynamic';

const SOURCE_URL =
  process.env.FOUNDING_STATUS_URL?.trim() || 'https://seeitcookit.com/api/launch/founding';

export async function GET() {
  let status: FoundingStatus | null = null;
  try {
    const res = await fetch(SOURCE_URL, {
      next: { revalidate: 30 },
      signal: AbortSignal.timeout(5_000),
    });
    if (res.ok) status = sanitizeFoundingStatus(await res.json());
    else console.warn(`[founding/status] source answered ${res.status}`);
  } catch (error) {
    console.warn('[founding/status] source unreachable:', error instanceof Error ? error.message : error);
    status = null;
  }
  return NextResponse.json(
    { status },
    { headers: { 'Cache-Control': 'public, s-maxage=30, stale-while-revalidate=60' } },
  );
}
