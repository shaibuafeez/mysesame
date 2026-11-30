import { NextResponse } from 'next/server';

// SOL in dollars, for showing network fees in dollars. Asked server side and kept for a minute.
// Jupiter's price API first, Coinbase's spot price if Jupiter does not answer. (Pyth's Hermes
// started refusing keyless requests in November 2026.)
const SOL_MINT = 'So11111111111111111111111111111111111111112';
let last: { usd: number | null; at: number } = { usd: null, at: 0 };

export const dynamic = 'force-dynamic';

async function jupiter(): Promise<number | null> {
  const j = await (await fetch(`https://api.jup.ag/price/v3?ids=${SOL_MINT}`, { cache: 'no-store', signal: AbortSignal.timeout(5000) })).json();
  const v = Number(j?.[SOL_MINT]?.usdPrice);
  return Number.isFinite(v) && v > 0 ? v : null;
}
async function coinbase(): Promise<number | null> {
  const j = await (await fetch('https://api.coinbase.com/v2/prices/SOL-USD/spot', { cache: 'no-store', signal: AbortSignal.timeout(5000) })).json();
  const v = Number(j?.data?.amount);
  return Number.isFinite(v) && v > 0 ? v : null;
}

export async function GET() {
  if (Date.now() - last.at > 60_000) {
    const usd = await jupiter().catch(() => null) ?? await coinbase().catch(() => null);
    last = { usd: usd ?? last.usd, at: Date.now() };
  }
  return NextResponse.json({ usd: last.usd }, { headers: { 'Cache-Control': 'public, max-age=30' } });
}
