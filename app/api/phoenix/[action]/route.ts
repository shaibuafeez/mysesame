import { NextResponse } from 'next/server';
import {
  isPSym, phxBook, phxBuildClose, phxBuildOpen, phxBuildRegister, phxBuildWithdraw, phxChart, phxMarkets, phxPrices, phxSendRegister, phxTrader, PhoenixError, type PRange,
} from '@/lib/perps/phoenix';
import { countryOf, isAddress, NO_TRADE, noStore } from '../../gd/_shared';

export const preferredRegion = ['lhr1', 'fra1', 'cdg1'];
export const dynamic = 'force-dynamic';

const RANGES: PRange[] = ['15M', '1H', '1D', '1W', '1M'];
// Phoenix's terms bar the US, Canada and the UK (and sanctioned places, already in NO_TRADE).
const PHOENIX_BLOCKED = new Set([...NO_TRADE, 'CA', 'GB']);

const out = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: noStore });
const oops = (e: unknown) => out({ error: e instanceof PhoenixError ? e.message : 'Phoenix is not answering right now. Nothing was sent.' }, e instanceof PhoenixError ? e.status : 502);

export async function GET(req: Request, { params }: { params: Promise<{ action: string }> }) {
  const { action } = await params;
  const q = new URL(req.url).searchParams;
  try {
    if (action === 'markets') return out({ markets: await phxMarkets() });
    if (action === 'price') return out({ prices: await phxPrices() });
    if (action === 'book') { const s = q.get('sym'); if (!isPSym(s)) return out({ error: 'Which market?' }, 400); return out(await phxBook(s)); }
    if (action === 'chart') {
      const s = q.get('sym'), r = q.get('range') as PRange;
      if (!isPSym(s) || !RANGES.includes(r)) return out({ error: 'Which chart?' }, 400);
      return out({ points: await phxChart(s, r) });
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
      return out(await phxBuildOpen(owner, b.sym, side, usd, lev));
    }
    if (action === 'close') { if (!isPSym(b?.sym)) return out({ error: 'Which market?' }, 400); return out(await phxBuildClose(owner, b.sym)); }
    if (action === 'withdraw') { const usd = Number(b?.usd); if (!(usd > 0.5)) return out({ error: 'Nothing to move.' }, 400); return out(await phxBuildWithdraw(owner, usd)); }
    return out({ error: 'Not found.' }, 404);
  } catch (e) { return oops(e); }
}
