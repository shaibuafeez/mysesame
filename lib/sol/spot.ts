// Live Bitcoin price for the browser, from Pyth's public Hermes service (CORS-open, sub-second).
// It draws the line. The rounds themselves settle on Chainlink's BTC/USD stream, which tracks the
// same market price; the round's own open price is the line a bet is judged against.
import { HERMES, PYTH_BTC_FEED } from './config';

export async function readLiveSpot(): Promise<{ usd: number; tsMs: number } | null> {
  try {
    const r = await fetch(`${HERMES}/v2/updates/price/latest?ids[]=${PYTH_BTC_FEED}&parsed=true&ignore_invalid_price_ids=true`, { cache: 'no-store' });
    if (!r.ok) return null;
    const j = await r.json();
    const p = j?.parsed?.[0]?.price;
    if (!p) return null;
    const usd = Number(p.price) * 10 ** Number(p.expo);
    const tsMs = Number(p.publish_time) * 1000;
    return Number.isFinite(usd) && usd > 0 ? { usd, tsMs } : null;
  } catch {
    return null;
  }
}

const opens = new Map<number, Promise<number | null>>();

/** Bitcoin at a round's open time (unix seconds), from Pyth's history. The round itself is judged on
 *  Chainlink's price at the same moment, which tracks it closely; this is the line we draw. */
export function openPrice(unixSec: number): Promise<number | null> {
  const hit = opens.get(unixSec);
  if (hit) return hit;
  const p = fetch(`${HERMES}/v2/updates/price/${unixSec}?ids[]=${PYTH_BTC_FEED}&parsed=true`, { cache: 'force-cache' })
    .then((r) => (r.ok ? r.json() : null))
    .then((j) => { const q = j?.parsed?.[0]?.price; return q ? Number(q.price) * 10 ** Number(q.expo) : null; })
    .catch(() => null);
  opens.set(unixSec, p);
  return p;
}
