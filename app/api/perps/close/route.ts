// Builds the request to close a whole position, for the person's wallet to sign.
import { NextResponse } from 'next/server';
import { buildClose } from '@/lib/perps/perps';
import { isAddress, noStore } from '../../gd/_shared';
import { perpsFail } from '../_shared';

export const dynamic = 'force-dynamic';
export const preferredRegion = ['lhr1', 'fra1', 'cdg1'];

export async function POST(req: Request) {
  const b = await req.json().catch(() => null);
  if (!isAddress(b?.owner)) return NextResponse.json({ error: 'Sign in to trade.' }, { status: 400, headers: noStore });
  try { return NextResponse.json(await buildClose(b.owner, b.sym, b.side), { headers: noStore }); }
  catch (e) { return perpsFail(e); }
}
