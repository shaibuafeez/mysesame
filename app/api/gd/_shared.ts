import { NextResponse } from 'next/server';
import { VenueError } from '@/lib/gd/venue';
import { isBlockedPlace } from '@/lib/gd/geo';

// Venues refuse US IPs, and Vercel's default region is in Virginia, so venue routes run in Europe.
export const EU = ['lhr1', 'fra1', 'cdg1'];

export const noStore = { 'Cache-Control': 'private, no-store', 'CDN-Cache-Control': 'no-store', 'Vercel-CDN-Cache-Control': 'no-store' };

export const isAddress = (a: unknown): a is string => typeof a === 'string' && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(a);
export const isMarketId = (a: unknown): a is string => typeof a === 'string' && /^[A-Za-z0-9_-]{3,100}$/.test(a);

/** Where bets are refused (lib/gd/geo.ts): World's restricted list plus South Korea. Read from the
 *  deploy's edge headers; absent in local dev. */
export { NO_TRADE, NO_PERPS, NO_PHOENIX } from '@/lib/gd/geo';
export const countryOf = (req: Request) => req.headers.get('x-vercel-ip-country')?.toUpperCase() || null;
export const regionOf = (req: Request) => req.headers.get('x-vercel-ip-country-region')?.toUpperCase() || null;
/** Is betting off where this request comes from? */
export const betsBlocked = (req: Request) => isBlockedPlace(countryOf(req), regionOf(req));

/** Venue titles sometimes carry em or en dashes ("Highest Temperature in Toronto \u2014 Dec 4"); Sesame's copy
 *  uses none. Between numbers a dash reads "to", anywhere else a comma. Tickers, mints and signatures
 *  never contain these characters, so cleaning the whole reply is safe. */
const undash = (json: string) => json.replace(/(\d)\s*[\u2013\u2014]\s*(\d)/g, '$1 to $2').replace(/\s*[\u2013\u2014]\s*/g, ', ');
export function ok(data: unknown) {
  return new NextResponse(undash(JSON.stringify(data)), { headers: { ...noStore, 'content-type': 'application/json' } });
}
/** The same reply, kept at Vercel's edge for a few seconds. Only for data that is the same for every
 *  visitor (the board, the public bets, trending): one build then serves everyone who asks in that
 *  time, and the next build happens in the background. Browsers never keep it. */
export function okShared(data: unknown, seconds: number) {
  return new NextResponse(undash(JSON.stringify(data)), { headers: { 'content-type': 'application/json', 'Cache-Control': 'public, max-age=0, must-revalidate', 'Vercel-CDN-Cache-Control': `s-maxage=${seconds}, stale-while-revalidate=${seconds * 6}` } });
}

export function fail(e: unknown) {
  // Anything that is not the venue's own answer is a bug or an outage worth seeing in the logs.
  if (!(e instanceof VenueError)) console.error('[gd] unexpected error:', e instanceof Error ? e.stack ?? e.message : e);
  const v = e instanceof VenueError ? e : new VenueError('Something went wrong. Nothing was sent.');
  return NextResponse.json({ error: v.message, code: v.code }, { status: v.status, headers: noStore });
}
