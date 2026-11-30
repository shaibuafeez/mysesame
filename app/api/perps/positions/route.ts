// A wallet's open Jupiter Perps positions, read straight from Solana.
import { NextResponse } from 'next/server';
import { positionsOf } from '@/lib/perps/perps';
import { isAddress, noStore } from '../../gd/_shared';
import { perpsFail } from '../_shared';

export const dynamic = 'force-dynamic';
export const preferredRegion = ['lhr1', 'fra1', 'cdg1'];

export async function GET(req: Request) {
  const owner = new URL(req.url).searchParams.get('owner');
  if (!isAddress(owner)) return NextResponse.json({ error: 'Sign in to see your positions.' }, { status: 400, headers: noStore });
  try { return NextResponse.json({ positions: await positionsOf(owner), now: Date.now() }, { headers: noStore }); }
  catch (e) { return perpsFail(e); }
}
