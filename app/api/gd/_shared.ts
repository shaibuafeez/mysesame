import { NextResponse } from 'next/server';
import { VenueError } from '@/lib/gd/venue';

// Jupiter Predict refuses US and South Korea IPs, and Vercel's default region is in Virginia.
export const EU = ['lhr1', 'fra1', 'cdg1'];

export const noStore = { 'Cache-Control': 'private, no-store', 'CDN-Cache-Control': 'no-store', 'Vercel-CDN-Cache-Control': 'no-store' };

export const isAddress = (a: unknown): a is string => typeof a === 'string' && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(a);
export const isMarketId = (a: unknown): a is string => typeof a === 'string' && /^[A-Za-z0-9_-]{3,100}$/.test(a);

/** Where the venue will not take new orders: Jupiter's own list (US, KR) plus the OFAC-sanctioned
 *  places Polymarket blocks completely. Read from the deploy's edge header; absent in local dev. */
export const NO_TRADE = new Set(['US', 'KR', 'IR', 'SY', 'CU', 'KP']);
export const countryOf = (req: Request) => req.headers.get('x-vercel-ip-country')?.toUpperCase() || null;

export function ok(data: unknown) { return NextResponse.json(data, { headers: noStore }); }

export function fail(e: unknown) {
  // Anything that is not the venue's own answer is a bug or an outage worth seeing in the logs.
  if (!(e instanceof VenueError)) console.error('[gd] unexpected error:', e instanceof Error ? e.stack ?? e.message : e);
  const v = e instanceof VenueError ? e : new VenueError('Something went wrong. Nothing was sent.');
  return NextResponse.json({ error: v.message, code: v.code }, { status: v.status, headers: noStore });
}
