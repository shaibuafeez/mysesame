// How each side's chance moved through a game: Polymarket's public price history for the markets
// Jupiter Predict mirrors. Jupiter has no history endpoint of its own, so the game's Polymarket slug
// leads to its moneyline markets, each side to its outcome token, and the token to its prices.
// Read only, cached a minute per game.

import { eventView } from './venue';
import type { Chance, ChanceSide } from './types';

const GAMMA = 'https://gamma-api.polymarket.com';
const CLOB = 'https://clob.polymarket.com';

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  .replace(/\b(fc|sc|afc|cf|cd|ac|bc|ssc|us|as|sv|fk|the)\b/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim();

/** Same side? Exact, one inside the other, or a shared word of four letters or more. */
function same(a: string, b: string): boolean {
  const x = norm(a), y = norm(b);
  if (!x || !y) return false;
  if (x === y || x.includes(y) || y.includes(x)) return true;
  const w = new Set(x.split(' ').filter((t) => t.length >= 4));
  return y.split(' ').some((t) => t.length >= 4 && w.has(t));
}

const parse = (v: unknown): string[] => {
  if (Array.isArray(v)) return v.map(String);
  if (typeof v === 'string') { try { const a = JSON.parse(v); return Array.isArray(a) ? a.map(String) : []; } catch { return []; } }
  return [];
};

async function getJson<T>(url: string, ms = 8000): Promise<T | null> {
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(ms), cache: 'no-store' });
    return r.ok ? ((await r.json()) as T) : null;
  } catch { return null; }
}

type GammaMarket = { question?: string; groupItemTitle?: string; sportsMarketType?: string; outcomes?: unknown; clobTokenIds?: unknown };

/** The outcome token that pays if `name` wins (or the draw happens). */
function tokenFor(name: string, draw: boolean, markets: GammaMarket[]): string | null {
  const ml = markets.filter((m) => (m.sportsMarketType ?? 'moneyline') === 'moneyline');
  // One market with an outcome per side (tennis, basketball): pick the outcome by name.
  for (const m of ml) {
    const outs = parse(m.outcomes), toks = parse(m.clobTokenIds);
    if (outs.length < 2 || toks.length !== outs.length || outs.some((o) => /^(yes|no)$/i.test(o))) continue;
    const i = outs.findIndex((o) => (draw ? /draw|tie/i.test(o) : same(o, name)));
    if (i >= 0) return toks[i];
  }
  // A yes/no market per side (soccer's three-way line): pick the market, take its YES token.
  for (const m of ml) {
    const outs = parse(m.outcomes), toks = parse(m.clobTokenIds);
    if (toks.length < 1 || !(outs[0] && /^yes$/i.test(outs[0]))) continue;
    const label = `${m.groupItemTitle ?? ''} ${m.question ?? ''}`;
    if (draw ? /\bdraw\b|\btie\b/i.test(label) : !/\bdraw\b/i.test(m.groupItemTitle ?? '') && same(m.groupItemTitle || m.question || '', name)) return toks[0];
  }
  return null;
}

const memo = new Map<string, { at: number; v: Promise<Chance> }>();

export function chance(eventId: string): Promise<Chance> {
  const hit = memo.get(eventId);
  if (hit && Date.now() - hit.at < 60_000) return hit.v;
  const v = load(eventId);
  memo.set(eventId, { at: Date.now(), v });
  v.catch(() => memo.delete(eventId));
  if (memo.size > 300) memo.delete(memo.keys().next().value!);
  return v;
}

async function load(eventId: string): Promise<Chance> {
  const now = Date.now();
  const { game } = await eventView(eventId);
  const kickoff = game.beginAt ? game.beginAt * (game.beginAt < 1e12 ? 1000 : 1) : null;
  const empty: Chance = { eventId, kickoff, sides: [], now };
  if (!game.slug) return empty;
  const ev = (await getJson<{ markets?: GammaMarket[] }[]>(`${GAMMA}/events?slug=${encodeURIComponent(game.slug)}`))?.[0];
  if (!ev?.markets?.length) return empty;
  // From half an hour before kickoff (or the last six hours) to now, about 160 points.
  const start = Math.floor(((kickoff ? Math.min(kickoff - 30 * 60_000, now - 30 * 60_000) : now - 6 * 3600_000)) / 1000);
  const end = Math.floor(now / 1000);
  const fidelity = Math.max(1, Math.round((end - start) / 60 / 160));
  const sides = await Promise.all(game.winner.map(async (m): Promise<ChanceSide> => {
    const draw = /^draw$/i.test(m.title);
    const tok = tokenFor(m.title, draw, ev.markets!);
    const j = tok ? await getJson<{ history?: { t: number; p: number }[] }>(`${CLOB}/prices-history?market=${tok}&startTs=${start}&endTs=${end}&fidelity=${fidelity}`) : null;
    const points = (j?.history ?? []).filter((x) => Number.isFinite(x.t) && Number.isFinite(x.p)).map((x) => [x.t * 1000, x.p] as [number, number]);
    return { marketId: m.id, name: draw ? 'Draw' : m.title, draw, points };
  }));
  return { eventId, kickoff, sides, now };
}
