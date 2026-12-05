import { NextResponse } from 'next/server';
import {
  isPSym, phxBook, phxBuildCancel, phxBuildClose, phxBuildOpen, phxBuildRegister, phxBuildWithdraw, phxChart, phxMarkets, phxPrices, phxSendRegister, phxTrader, PhoenixError, PHOENIX_LEAD, type PRange,
} from '@/lib/perps/phoenix';
import { countryOf, isAddress, NO_PHOENIX, noStore } from '../../gd/_shared';

export const preferredRegion = ['lhr1', 'fra1', 'cdg1'];
export const dynamic = 'force-dynamic';

const RANGES: PRange[] = ['15M', '1H', '1D', '1W', '1M'];
// Phoenix's terms bar the US, Canada and the UK, and the sanctioned places (lib/gd/geo.ts).
const PHOENIX_BLOCKED = NO_PHOENIX;

const out = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: noStore });
// Public market data is the same for everyone: Vercel's CDN keeps each answer for a moment and
// serves the last one while it refreshes, so most visits never reach a function or Phoenix.
// Only good answers are cached; errors and anything per person stay uncached.
const pub = (body: unknown, fresh: number, stale: number) => NextResponse.json(body, {
  headers: { 'Cache-Control': 'public, max-age=0, must-revalidate', 'Vercel-CDN-Cache-Control': `max-age=${fresh}, stale-while-revalidate=${stale}` },
});
const oops = (e: unknown) => out({ error: e instanceof PhoenixError ? e.message : 'Phoenix is not answering right now. Nothing was sent.' }, e instanceof PhoenixError ? e.status : 502);

export async function GET(req: Request, { params }: { params: Promise<{ action: string }> }) {
  const { action } = await params;
  const q = new URL(req.url).searchParams;
  try {
    if (action === 'markets') return pub({ markets: await phxMarkets() }, 5, 300);
    if (action === 'price') {
      const syms = (q.get('syms') ?? '').split(',').filter(isPSym);
      return pub({ prices: await phxPrices(syms.length ? syms : PHOENIX_LEAD) }, 1, 30);
    }
    if (action === 'book') { const s = q.get('sym'); if (!isPSym(s)) return out({ error: 'Which market?' }, 400); return pub(await phxBook(s), 1, 10); }
    if (action === 'chart') {
      const s = q.get('sym'), r = q.get('range') as PRange;
      if (!isPSym(s) || !RANGES.includes(r)) return out({ error: 'Which chart?' }, 400);
      return pub({ points: await phxChart(s, r) }, 15, 600);
    }
    if (action === 'trader') { const o = q.get('owner'); if (!isAddress(o)) return out({ error: 'Whose account?' }, 400); return out(await phxTrader(o)); }
    return out({ error: 'Not found.' }, 404);
  } catch (e) { return oops(e); }
}

export async function POST(req: Request, { params }: { params: Promise<{ action: string }> }) {
  const { action } = await params;
  const c = countryOf(req);
  if (c && PHOENIX_BLOCKED.has(c)) return out({ error: 'Phoenix is not available in your country. Nothing was sent.', code: 'blocked' }, 451);
  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const owner = b?.owner;
  if (!isAddress(owner)) return out({ error: 'Sign in first.' }, 400);
  try {
    if (action === 'register') return out(await phxBuildRegister(owner));
    if (action === 'register-send') {
      if (typeof b?.signedTransaction !== 'string' || b.signedTransaction.length < 100) return out({ error: 'Nothing signed to send.' }, 400);
      return out(await phxSendRegister(owner, b.signedTransaction));
    }
    if (action === 'open') {
      const usd = Number(b?.usd), lev = Number(b?.leverage), side = b?.side;
      if (!isPSym(b?.sym) || (side !== 'long' && side !== 'short') || !(usd >= 5) || !(lev >= 1)) return out({ error: 'Pick a market, a side and at least $5.' }, 400);
      const num = (v: unknown) => (v == null || v === '' ? null : Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : NaN);
      const price = num(b?.price), tp = num(b?.tp), sl = num(b?.sl);
      if ([price, tp, sl].some((v) => Number.isNaN(v))) return out({ error: 'Check the prices.' }, 400);
      return out(await phxBuildOpen(owner, b.sym, side, usd, lev, { price, tp, sl }));
    }
    if (action === 'cancel') {
      if (!isPSym(b?.sym) || typeof b?.id !== 'string' || !/^\d{1,30}$/.test(b.id)) return out({ error: 'Which order?' }, 400);
      return out(await phxBuildCancel(owner, b.sym, b.id));
    }
    if (action === 'close') { if (!isPSym(b?.sym)) return out({ error: 'Which market?' }, 400); return out(await phxBuildClose(owner, b.sym)); }
    if (action === 'withdraw') { const usd = Number(b?.usd); if (!(usd > 0.5)) return out({ error: 'Nothing to move.' }, 400); return out(await phxBuildWithdraw(owner, usd)); }
    return out({ error: 'Not found.' }, 404);
  } catch (e) { return oops(e); }
}
