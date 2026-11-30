import { NextResponse } from 'next/server';
import { chart, SYMS, type Range, type Sym } from '@/lib/perps/perps';
import { perpsFail } from '../_shared';

export const dynamic = 'force-dynamic';
const RANGES: Range[] = ['15M', '1H', '1D', '1W', '1M'];

export async function GET(req: Request) {
  const u = new URL(req.url);
  const sym = u.searchParams.get('sym') as Sym;
  const range = (u.searchParams.get('range') ?? '15M') as Range;
  if (!SYMS.includes(sym) || !RANGES.includes(range)) return NextResponse.json({ error: 'Unknown market.' }, { status: 400 });
  try { return NextResponse.json({ points: await chart(sym, range) }, { headers: { 'Cache-Control': 'public, max-age=15' } }); }
  catch (e) { return perpsFail(e); }
}
