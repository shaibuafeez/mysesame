// SOL, BTC and ETH on Jupiter Perps: live price, 24-hour change, and the long/short split read from
// the pool's custody accounts on Solana.
import { NextResponse } from 'next/server';
import { markets } from '@/lib/perps/perps';
import { perpsFail } from '../_shared';

export const dynamic = 'force-dynamic';
export const preferredRegion = ['lhr1', 'fra1', 'cdg1'];

export async function GET() {
  try { return NextResponse.json({ markets: await markets(), now: Date.now() }, { headers: { 'Cache-Control': 'public, max-age=5' } }); }
  catch (e) { return perpsFail(e); }
}
