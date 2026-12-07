// Builds the request to open a position, for the person's wallet to sign. Simulated on Solana first.
import { NextResponse } from 'next/server';
import { buildOpen } from '@/lib/perps/perps';
import { countryOf, isAddress, NO_PERPS, noStore, regionOf } from '../../gd/_shared';
import { blockedRegion } from '@/lib/gd/geo';
import { perpsFail } from '../_shared';

export const dynamic = 'force-dynamic';
export const preferredRegion = ['lhr1', 'fra1', 'cdg1'];

export async function POST(req: Request) {
  const c = countryOf(req);
  if (c && (NO_PERPS.has(c) || blockedRegion(c, regionOf(req)))) return NextResponse.json({ error: 'Trading is not available in your country.' }, { status: 403, headers: noStore });
  const b = await req.json().catch(() => null);
  if (!isAddress(b?.owner)) return NextResponse.json({ error: 'Sign in to trade.' }, { status: 400, headers: noStore });
  try { return NextResponse.json(await buildOpen(b.owner, b.sym, b.side, Number(b.usd), Number(b.leverage)), { headers: noStore }); }
  catch (e) { return perpsFail(e); }
}
