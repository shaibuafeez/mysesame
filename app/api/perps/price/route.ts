// Live SOL, BTC and ETH prices for the Trade chart, a tick every second or so: the same prices
// every screen and order uses (lib/perps/perps.ts `prices`).
import { NextResponse } from 'next/server';
import { prices, SYMS, type Sym } from '@/lib/perps/perps';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const p = await prices();
    return NextResponse.json({ prices: Object.fromEntries(SYMS.map((s) => [s, p[s].price])) as Record<Sym, number>, at: Date.now() }, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return NextResponse.json({ error: 'Prices are busy.' }, { status: 503 });
  }
}
