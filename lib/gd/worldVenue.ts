/* eslint-disable @typescript-eslint/no-explicit-any -- this adapter parses the venue's untyped JSON into typed shapes; `any` stops at its edge. */
// World (world.xyz), Sesame's main venue: self-custodial prediction markets on Solana. Games, prices,
// live scores, positions and trades all come through here. Every call carries Sesame's World API key,
// so this file only ever runs on the server. Routes do not import it directly: they go through
// ./venue, which sends what World does not list (esports) to Jupiter.
//
// Nothing here moves money. A bet is an UNSIGNED transaction from World's order API; the person's
// own wallet signs it in the browser, and the signed transaction goes to World's Lander, which adds
// World's signature and sends it to Solana. Winning shares pay out automatically in CASH, World's
// settlement dollar, one per share.
import { getCache } from '@vercel/functions';
import 'server-only';
import { chanceOf } from './odds';
import { PERIODS, isUpDown as isRoundTitle, upDownSide } from './rounds';
import { phxMinutes } from '@/lib/perps/phoenix';
import { VenueError } from './venueError';
import { crestFor, warmCrests } from './crests';
import { isStock, knownArt, norm, warmArt } from './qart';
import { tidyLabel, tidyTitle } from './tidy';
import { RPC_URL, USDC_MINT } from '@/lib/sol/config';
import type {
  Activity, ActivityKind, Book, Board, CashOut, CashOutLeg, Crowd, Depth, EventView, FeedBet, ForYou, ForYouGame, Game, Leader, LeaderMetric, LeaderPeriod, Leaders, Line, Mkt,
  Outcome, PeopleFeed, PnlPoint, PnlSeries, Position, Profile, Quote, Score, SearchHit, Suggested, Team, Topic, TopicCat, Topics, TopicView, Trade, WalletRecord,
  EventMarkets, PastRound, Round, RoundPeriod, Rounds,
} from './types';

export { VenueError };

const API = 'https://api.world.xyz';
const ORDER_API = 'https://quote-api.world.xyz';
const LANDER = 'https://lander.world.xyz';
/** World's settlement dollar: every market pays out in CASH, one per winning share. */
export const CASH_MINT = 'CASHx9KJUStyftLFWGvEVf59SGeG9sh5FfcnZMVPCASH';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ── transport ───────────────────────────────────────────────────────────────────────────────────

function key(): string {
  const k = process.env.WORLD_API_KEY;
  if (!k) throw new VenueError('Markets are not connected on this server yet.', 'no_key', 503);
  return k;
}

/** World's order errors, in words a fan can act on. */
const PLAIN: Record<string, string> = {
  leg_price_at_limit: 'Nobody is offering this side at a fair price right now.',
  route_not_found: 'Nobody is offering this side right now.',
  insufficient_liquidity: 'Not enough offers for that amount. Try a smaller one.',
};

async function call<T>(path: string, init: RequestInit = {}, timeoutMs = 15_000, base = API, retried = false): Promise<T> {
  let r: Response;
  try {
    const h: Record<string, string> = { 'x-api-key': key(), ...(init.body ? { 'content-type': 'application/json' } : {}) };
    r = await fetch(`${base}${path}`, { ...init, headers: { ...h, ...(init.headers as Record<string, string> | undefined) }, cache: 'no-store', signal: AbortSignal.timeout(timeoutMs) });
  } catch (e) {
    if (e instanceof VenueError) throw e;
    throw new VenueError('World could not be reached. Nothing was sent.', 'unreachable');
  }
  // One patient retry clears a short burst. Only reads retry; anything that builds or sends a
  // transaction is the person's to repeat.
  if (r.status === 429 && !retried && (!init.method || init.method === 'GET')) {
    await sleep(1200);
    return call<T>(path, init, timeoutMs, base, true);
  }
  const j = await r.json().catch(() => null);
  if (r.status === 429) throw new VenueError('Updating. This refreshes by itself in a moment.', 'busy', 429);
  if (!r.ok) {
    const code = String(j?.code ?? r.status);
    const msg = PLAIN[code] ?? (typeof j?.msg === 'string' ? j.msg : typeof j?.message === 'string' ? j.message : `World answered ${r.status}.`);
    throw new VenueError(msg, code, r.status === 404 ? 404 : r.status >= 500 || r.status === 401 || r.status === 403 ? 502 : 400);
  }
  return j as T;
}

async function rpc<T>(method: string, params: unknown[], timeoutMs = 8000): Promise<T> {
  const r = await fetch(RPC_URL, { method: 'POST', headers: { 'content-type': 'application/json' }, cache: 'no-store', signal: AbortSignal.timeout(timeoutMs), body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) });
  const j = await r.json();
  if (j?.error) throw new Error(j.error.message ?? 'rpc error');
  return j.result as T;
}

// Shared short-lived cache with in-flight de-duplication, so a room full of browsers polling the
// board costs one venue call per window. The last good answer for each key is kept for an hour:
// when World is busy or slow, screens keep showing it instead of turning into an error. The same
// two layers are shared by every server instance in the region (Vercel's runtime cache).
const cache = new Map<string, { at: number; p: Promise<unknown> }>();
const good = new Map<string, { at: number; v: unknown }>();
const shared = (() => { try { return getCache({ namespace: 'sesame-world' }); } catch { return null; } })();
const sharedGet = async <T>(k: string): Promise<T | null> => {
  if (!shared || !process.env.VERCEL) return null;
  try { return (await Promise.race([shared.get(k), new Promise<null>((r) => setTimeout(() => r(null), 300))])) as T | null; } catch { return null; }
};
const sharedSet = (k: string, v: unknown, ttlSec: number) => {
  if (!shared || !process.env.VERCEL) return;
  void shared.set(k, v, { ttl: Math.max(1, Math.round(ttlSec)), name: k.split(':')[0] }).catch(() => {});
};

function cached<T>(key: string, ttlMs: number, load: () => Promise<T>): Promise<T> {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < ttlMs) return hit.p as Promise<T>;
  const p = (async () => {
    const warm = await sharedGet<T>(`fresh:${key}`);
    if (warm != null) { good.set(key, { at: Date.now(), v: warm }); return warm; }
    try {
      const v = await load();
      good.set(key, { at: Date.now(), v });
      sharedSet(`fresh:${key}`, v, ttlMs / 1000);
      sharedSet(`good:${key}`, v, 3600);
      return v;
    } catch (e) {
      const g = good.get(key);
      if (g && Date.now() - g.at < 3_600_000) return g.v as T;
      const last = await sharedGet<T>(`good:${key}`);
      if (last != null) return last;
      throw e;
    }
  })();
  cache.set(key, { at: Date.now(), p });
  p.catch(() => { if (cache.get(key)?.p === p) cache.delete(key); });
  if (cache.size > 800) for (const [k, v] of cache) if (Date.now() - v.at > 120_000) cache.delete(k);
  if (good.size > 1200) for (const [k, v] of good) if (Date.now() - v.at > 3_600_000) good.delete(k);
  return p;
}

// ── parsing ─────────────────────────────────────────────────────────────────────────────────────

const num = (v: unknown): number | null => (v == null || v === '' ? null : Number.isFinite(Number(v)) ? Number(v) : null);
/** CASH, USDC and outcome tokens all have 6 decimals: raw base units to dollars or shares. */
const micro = (v: unknown): number | null => { const n = num(v); return n == null ? null : n / 1e6; };
/** A quote, 0 to 1. An empty side, or one pinned at $0 or $1, is no offer. */
const prob = (v: unknown): number | null => { const n = num(v); return n == null || n <= 0.001 || n >= 0.999 ? null : Math.round(n * 10_000) / 10_000; };

/** World's lifecycle in the words the screens already use: a market you can trade is "open". */
const STATUS: Record<string, string> = { active: 'open', initialized: 'upcoming', inactive: 'paused', determined: 'closed', finalized: 'settled' };

function resultOf(m: any): string | null {
  const r = String(m?.result ?? '').toLowerCase();
  if (r === 'yes' || r === 'no') return r;
  const v = num(m?.yesRedemptionValue);
  if ((m?.status === 'determined' || m?.status === 'finalized') && v != null) return v >= 10_000 ? 'yes' : v <= 0 ? 'no' : null;
  return null;
}

/** "Resolves Yes if {candidate} wins…" with its tokens filled in. */
function rules(r: any): string {
  if (!r?.template) return '';
  return String(r.template).replace(/\{(\w+)\}/g, (_: string, k: string) => {
    const t = r.tokens?.[k];
    return t == null ? k : String(typeof t === 'object' ? (t.value ?? '') : t);
  });
}

const clean = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
const sameSide = (a: string, b: string) => { const x = clean(a), y = clean(b); return !!x && !!y && (x === y || x.includes(y) || y.includes(x)); };

/** US leagues list teams as "PHI 76ers": the code goes to `abbr`, the nickname is the name. */
const US = new Set(['nba', 'nfl', 'nhl', 'mlb', 'wnba']);
function team(m: any, league: string): Team {
  const raw = String(m?.title ?? '').trim();
  const sp = US.has(league) ? raw.match(/^([A-Z]{2,4})\s+(.+)$/) : null;
  const color = String(m?.metadata?.team_color ?? '');
  const ha = m?.metadata?.home_or_away;
  const name = sp ? sp[2] : raw;
  // World's picture is a placeholder (a ball on the team colour): the real badge when one is known.
  const crest = crestFor(league, name);
  return {
    name, abbr: sp ? sp[1] : null, logo: crest?.logo ?? (m?.imageUrl || null),
    color: /^#[0-9a-f]{6}$/i.test(color) ? color : crest?.color ?? null,
    ...(ha === 'home' || ha === 'away' ? { home: ha === 'home' } : {}),
  };
}

function mkt(m: any, eventId: string, league: string): Mkt {
  const raw = String(m?.title ?? '').trim();
  const draw = /^draw$/i.test(raw);
  const kind = m?.marketKind ? String(m.marketKind) : null;
  const t = draw || kind ? null : team(m, league);
  const title = draw ? 'Draw' : t ? t.name : raw;
  const yesSub = String(m?.yesSubTitle ?? '').trim(), noSub = String(m?.noSubTitle ?? '').trim();
  return {
    id: String(m.ticker), eventId,
    title,
    type: kind === 'spread' ? 'spreads' : kind === 'total' ? 'totals' : kind ?? 'moneyline',
    line: m?.line == null ? null : Number(m.line),
    status: STATUS[String(m?.status)] ?? String(m?.status ?? 'unknown'),
    result: resultOf(m),
    closeTime: num(m?.closeTime),
    resolveAt: num(m?.closedAt),
    team: t,
    price: { buyYes: prob(m?.yesAsk), sellYes: prob(m?.yesBid), buyNo: prob(m?.noAsk), sellNo: prob(m?.noBid) },
    // A round's subtitles both read "Price to beat: $…"; its sides are Up and Down.
    yesLabel: isRoundTitle(raw) ? 'Up' : yesSub && !/^yes$/i.test(yesSub) ? yesSub : title,
    noLabel: isRoundTitle(raw) ? 'Down' : noSub && !/^no$/i.test(noSub) ? noSub : draw ? 'No draw' : `Not ${title}`,
    rules: [rules(m?.rulesPrimary), rules(m?.rulesSecondary)].filter(Boolean).join('\n\n'),
    combo: null,
  };
}

const SPORT: Record<string, string> = { basketball: 'Basketball', football: 'Football', soccer: 'Soccer', hockey: 'Hockey', baseball: 'Baseball', mma: 'MMA', tennis: 'Tennis', golf: 'Golf', cricket: 'Cricket', esports: 'Esports' };
const LEAGUE_NAME: Record<string, string> = {
  WXNBA: 'NBA', WXWNBA: 'WNBA', WXNFL: 'NFL', WXNHL: 'NHL', WXMLB: 'MLB', WXMLS: 'MLS', WXUCL: 'Champions League', WXUEL: 'Europa League',
  WXLIG: 'LaLiga', WXEPL: 'Premier League', WXSERIEA: 'Serie A', WXBUNDESLIGA: 'Bundesliga', WXLIGUE1: 'Ligue 1',
  WXNCAAMBB: 'College basketball', WXNCAAFB: 'College football', WXUFCFIGHT: 'UFC',
};
const sportOf = (e: any) => { for (const t of Array.isArray(e?.tags) ? e.tags : []) if (SPORT[t]) return SPORT[t]; return 'Soccer'; };
const leagueOf = (e: any) => String(e?.seriesTicker ?? '').replace(/^WX/, '').toLowerCase();
/** About how long a game runs, to tell "under way" from "finished, waiting for the result". */
const LENGTH_H: Record<string, number> = { Soccer: 2.3, Basketball: 3, Football: 4, Hockey: 3, Baseball: 3.5, MMA: 5, Tennis: 4 };

function game(e: any): Game | null {
  if (!e?.ticker || e.category !== 'sports' || e.gameEventTicker) return null;
  const tags: string[] = Array.isArray(e.tags) ? e.tags : [];
  if (tags.includes('futures')) return null; // season-long winners are questions, not games
  const raw: any[] = Array.isArray(e.markets) ? e.markets : [];
  const title = String(e.title ?? '');
  const sides = title.split(/\s+vs\.?\s+/i);
  if (sides.length !== 2 || raw.length < 2 || raw.length > 3) return null;
  const league = leagueOf(e), sport = sportOf(e);
  const pairs = raw.map((m) => ({ raw: m, m: mkt(m, String(e.ticker), league) }));
  const draw = pairs.find((x) => x.m.title === 'Draw')?.m;
  const sidesM = pairs.filter((x) => x.m.title !== 'Draw' && x.m.team);
  if (sidesM.length !== 2) return null;
  // Left and right in the order the title names them.
  const first = sidesM.find((x) => sameSide(String(x.raw.title ?? ''), sides[0])) ?? sidesM[0];
  const second = sidesM.find((x) => x !== first)!;
  const begin = num(e.strikeDate);
  const now = Date.now() / 1000;
  const markets = pairs.map((x) => x.m);
  const active = markets.some((m) => m.status === 'open');
  const decided = markets.some((m) => m.result === 'yes');
  const live = active && !decided && begin != null && begin <= now && now - begin < (LENGTH_H[sport] ?? 3) * 3600;
  return {
    id: String(e.ticker), league, leagueName: LEAGUE_NAME[String(e.seriesTicker)] ?? (e.competition ? String(e.competition) : league.toUpperCase()),
    sport, title, left: first.m.team!, right: second.m.team!,
    beginAt: begin, live, active,
    closeTime: first.m.closeTime ? new Date(first.m.closeTime * 1000).toISOString() : null,
    volumeUsd: micro(e.volume) ?? 0, image: e.imageUrl ?? null,
    winner: [first.m, draw, second.m].filter(Boolean) as Mkt[],
    marketCount: markets.length, closeCondition: '', slug: null, stream: null,
  };
}

/** A game somebody is actually pricing: at least one side between 2¢ and 98¢, and before kick-off
 *  no side at 97¢ or more (that is an empty book on the other side, not a real price). */
function priced(g: Game): boolean {
  const ps = g.winner.map((m) => m.price.buyYes).filter((x): x is number => x != null);
  if (!ps.some((x) => x > 0.02 && x < 0.98)) return false;
  if (!g.live && ps.some((x) => x >= 0.97)) return false;
  return true;
}

// ── reads ───────────────────────────────────────────────────────────────────────────────────────

async function eventsList(q: string, pages = 1, limit = 200): Promise<any[]> {
  const out: any[] = [];
  let offset = 0;
  for (let i = 0; i < pages; i++) {
    const j = await call<{ events?: any[]; cursor?: number | null }>(`/api/v1/events?${q}&limit=${limit}${offset ? `&cursor=${offset}` : ''}`, {}, 25_000);
    const rows = Array.isArray(j?.events) ? j.events : [];
    out.push(...rows);
    const next = num(j?.cursor);
    if (!rows.length || next == null || next <= offset) break;
    offset = next;
  }
  return out;
}

const PER_LEAGUE = 24;

/** Games being played now and the ones starting in the next four days, trimmed to what the board draws. */
export function boardGames(): Promise<Game[]> {
  return cached('board', 20_000, async () => {
    const rows = await eventsList('status=active&category=sports&withNestedMarkets=true&sortBy=strikeDate&sortOrder=asc', 3);
    await warmCrests(rows.map((e: any) => leagueOf(e)), 1500);
    const now = Date.now() / 1000;
    const seen = new Set<string>();
    const perLeague = new Map<string, number>();
    const out: Game[] = [];
    // Soonest first. A league gets at most PER_LEAGUE games, so a night of a hundred college
    // basketball games cannot push the NFL off the board.
    for (const e of rows) {
      if (!e?.ticker || seen.has(e.ticker)) continue;
      seen.add(e.ticker);
      const g = game(e);
      if (!g || !priced(g)) continue;
      if (g.beginAt != null && (g.beginAt - now > 4 * 86_400 || now - g.beginAt > 12 * 3600)) continue;
      const n = perLeague.get(g.league) ?? 0;
      if (n >= PER_LEAGUE && !g.live) continue;
      perLeague.set(g.league, n + 1);
      out.push({ ...g, winner: g.winner.map((m) => ({ ...m, rules: '' })) });
    }
    return out.slice(0, 200);
  });
}

// ── live scores ─────────────────────────────────────────────────────────────────────────────────
// World serves each game's live state (from sportsdata.io) as home and away. The markets say which
// side is home, so the score lands on the right side of the game.

const PERIOD: [RegExp, (n: string) => string][] = [
  [/^first half$/i, () => '1H'], [/^second half$/i, () => '2H'], [/^half.?time$/i, () => 'HT'],
  [/^quarter (\d)$/i, (n) => `Q${n}`], [/^period (\d)$/i, (n) => `P${n}`],
];
function periodOf(p: string | null): string | null {
  if (!p) return null;
  for (const [re, f] of PERIOD) { const m = p.match(re); if (m) return f(m[1]); }
  return p;
}

function scoreOf(g: Game, j: any): Score {
  const s = j?.summary ?? {};
  const leftHome = g.left.home ?? (g.right.home != null ? !g.right.home
    : sameSide(String(s.home?.name ?? ''), g.left.name) || (!!g.left.abbr && String(s.home?.name ?? '').toUpperCase() === g.left.abbr));
  const hs = num(s.home?.score), as = num(s.away?.score);
  const status = String(s.status ?? '');
  const ended = /final|finish|ended|closed|complete|full.?time|^ft$/i.test(status) || j?.data?.Closed === true || j?.data?.IsClosed === true;
  const pre = /scheduled|not.?started|pre.?game|postponed|cancel|delayed|suspend/i.test(status);
  const live = !ended && !pre && (hs != null || as != null);
  // Before kickoff World sends 0-0 with "Not started"; that is not a score yet.
  const l = pre ? null : leftHome ? hs : as, r = pre ? null : leftHome ? as : hs;
  const half = /half/i.test(String(s.period ?? '')) && /^\d+(\+\d+)?$/.test(String(s.clock ?? ''));
  return {
    eventId: g.id, home: s.home?.name ?? null, away: s.away?.name ?? null,
    left: l == null ? null : String(l), right: r == null ? null : String(r),
    raw: l != null && r != null ? `${l}-${r}` : null,
    period: periodOf(s.period ?? null), elapsed: s.clock ? String(s.clock) : null,
    status: status || null, live: live || (half && !ended), ended,
    updatedAt: new Date().toISOString(), finishedAt: ended ? (j?.data?.Updated ?? null) : null,
  };
}

// The last score seen for each game, so a busy venue never flips a live hero to "Score unavailable".
const lastScore = new Map<string, { at: number; s: Score }>();

export async function scoresFor(games: Game[]): Promise<Record<string, Score>> {
  const uniq = [...new Map(games.map((g) => [g.id, g])).values()].slice(0, 80);
  const out: Record<string, Score> = {};
  await Promise.all(uniq.map(async (g) => {
    const j = await cached(`live:${g.id}`, 10_000, () => call<any>(`/api/v1/event/${encodeURIComponent(g.id)}/live`, {}, 8_000)
      .catch((e) => { if (e instanceof VenueError && e.status === 404) return null; throw e; })).catch(() => undefined);
    // Only a game under way or over has a score; "Not started" and "Postponed" leave the kickoff time showing.
    if (j?.summary) { const s = scoreOf(g, j); if (s.live || s.ended) { out[g.id] = s; lastScore.set(g.id, { at: Date.now(), s }); } }
    else if (j === undefined) { const last = lastScore.get(g.id); if (last && Date.now() - last.at < 3 * 3_600_000) out[g.id] = last.s; }
  }));
  if (lastScore.size > 1500) for (const [k, v] of lastScore) if (Date.now() - v.at > 6 * 3_600_000) lastScore.delete(k);
  return out;
}

/** The game's own live flag follows its score once there is one. */
const withScore = (g: Game, s: Score | null | undefined): Game => (s ? { ...g, live: s.live || (g.live && !s.ended && !s.status) } : g);

export async function board(): Promise<Board> {
  const games = await boardGames();
  const now = Date.now() / 1000;
  const scored = games.filter((g) => g.live || (g.beginAt != null && g.beginAt - now < 1800));
  const scores = await scoresFor(scored);
  return { games: games.map((g) => withScore(g, scores[g.id])), scores, now: Date.now() };
}

function eventRaw(id: string): Promise<any> {
  return cached(`event:${id}`, 10_000, () => call<any>(`/api/v1/event/${encodeURIComponent(id)}?withNestedMarkets=true`, {}, 20_000));
}
function linesRaw(id: string): Promise<{ groups?: any[] }> {
  return cached(`lines:${id}`, 15_000, () => call<{ groups?: any[] }>(`/api/v1/event/${encodeURIComponent(id)}/lines`, {}, 15_000).catch(() => ({ groups: [] })));
}

/** A game's spread and total ladders: every rung is its own yes/no market. */
function ladder(lines: { groups?: any[] }, g: Game): Mkt[] {
  return (lines?.groups ?? []).flatMap((gr: any) => (Array.isArray(gr?.markets) ? gr.markets : [])
    .map((m: any) => mkt({ ...m, marketKind: m.marketKind ?? gr.marketKind }, g.id, g.league)));
}

export async function eventView(id: string): Promise<EventView> {
  const [e, lines] = await Promise.all([eventRaw(id), linesRaw(id)]);
  const g = game(e);
  if (!g) throw new VenueError('That is not a game with two sides.', 'not_a_game', 404);
  const markets = [...g.winner, ...ladder(lines, g)];
  const scores = await scoresFor([g]);
  const s = scores[g.id] ?? null;
  return { game: { ...withScore(g, s), marketCount: markets.length }, markets, score: s, now: Date.now() };
}

// ── on your games ───────────────────────────────────────────────────────────────────────────────

const FY_ORDER = ['spreads', 'totals'];
const fyRank = (t: string | null) => { const i = FY_ORDER.indexOf(t ?? ''); return i < 0 ? 50 : i; };
const lean = (m: Mkt): Mkt => ({ ...m, rules: '' });

/** Up to `n` lines on one game: per kind, the rung closest to even. Each rung is two-sided on its
 *  own (its YES and its NO), so there is no separate other side. Rungs the person holds are skipped. */
export function mainLines(markets: Mkt[], held: Set<string>, n = 3): Line[] {
  const best = new Map<string, Mkt>();
  for (const m of markets) {
    const p = m.price.buyYes;
    if (m.status !== 'open' || held.has(m.id) || m.type === 'moneyline' || p == null || p <= 0.04 || p >= 0.96) continue;
    const k = m.type ?? 'other';
    const cur = best.get(k);
    if (!cur || Math.abs(p - 0.5) < Math.abs(cur.price.buyYes! - 0.5)) best.set(k, m);
  }
  return [...best.values()].sort((a, b) => fyRank(a.type) - fyRank(b.type)).slice(0, n).map((a) => ({ a: lean(a), b: null }));
}

const teamKey = (t: Team) => clean(t.name);

export async function forYou(ids: { id: string; reason: 'held' | 'followed' }[], held: Set<string>): Promise<ForYou> {
  const picked = ids.slice(0, 6);
  const rows = await Promise.allSettled(picked.map(async ({ id, reason }): Promise<ForYouGame | null> => {
    const [e, lines] = await Promise.all([eventRaw(id), linesRaw(id)]);
    const g = game(e);
    if (!g) return null;
    const markets = [...g.winner, ...ladder(lines, g)];
    return { game: { ...g, winner: g.winner.map(lean) }, score: null, lines: mainLines(markets, held), marketCount: markets.length, reason };
  }));
  const games = rows.flatMap((r) => (r.status === 'fulfilled' && r.value ? [r.value] : []));
  const scores = await scoresFor(games.map((x) => x.game)).catch(() => ({} as Record<string, Score>));
  for (const x of games) x.score = scores[x.game.id] ?? null;
  const teams = new Set(games.flatMap((x) => [teamKey(x.game.left), teamKey(x.game.right)]));
  const have = new Set(picked.map((x) => x.id));
  const now = Date.now() / 1000;
  const next = (await boardGames().catch(() => [] as Game[]))
    .filter((g) => !have.has(g.id) && !g.live && (g.beginAt ?? 0) > now && (teams.has(teamKey(g.left)) || teams.has(teamKey(g.right))))
    .sort((a, b) => (a.beginAt ?? 0) - (b.beginAt ?? 0))
    .slice(0, 4);
  return { games, next, now: Date.now() };
}

// ── positions ───────────────────────────────────────────────────────────────────────────────────

function rawPositions(owner: string): Promise<any[]> {
  return cached(`rawpos:${owner}`, 6_000, async () => {
    const j = await call<{ positions?: any[] }>(`/api/v1/positions?wallet=${owner}`);
    return Array.isArray(j?.positions) ? j.positions : [];
  });
}

/** A wallet's open World positions, with each market's live sell price and its game. A spread or
 *  total rung belongs to its game, so its bet shows on that game. */
async function allPositions(owner: string): Promise<Position[]> {
  return cached(`pos:${owner}`, 6_000, async () => {
    const raw = await rawPositions(owner);
    const events = new Map<string, any>();
    await Promise.all([...new Set(raw.map((p) => String(p.eventTicker ?? '')).filter(Boolean))].slice(0, 40).map(async (t) => {
      try { events.set(t, await eventRaw(t)); } catch { /* shown without its game */ }
    }));
    return raw.map((p): Position => {
      const contracts = micro(p.size) ?? 0;
      const e = events.get(String(p.eventTicker ?? ''));
      const m = (Array.isArray(e?.markets) ? e.markets : []).find((x: any) => x.ticker === p.marketTicker);
      const mk = m ? mkt(m, String(e.gameEventTicker ?? e.ticker), leagueOf(e)) : null;
      const isYes = String(p.outcome ?? '').toLowerCase() === 'yes';
      const result = mk?.result ?? null;
      const won = result != null && (result === 'yes') === isYes;
      return {
        pubkey: String(p.outcomeMint), marketId: String(p.marketTicker), eventId: e ? String(e.gameEventTicker ?? e.ticker) : (p.eventTicker ? String(p.eventTicker) : null),
        isYes, contracts,
        costUsd: micro(p.costBasisUsd) ?? 0, valueUsd: micro(p.marketValueUsd), avgPrice: num(p.avgEntryPrice), markPrice: num(p.markPrice),
        sellPrice: mk ? (isYes ? mk.price.sellYes : mk.price.sellNo) : null,
        pnlUsd: micro(p.unrealizedPnlUsd), feesUsd: 0, payoutUsd: contracts,
        // Wins pay out on their own (World's auto-redemption): nothing to collect by hand.
        claimable: false, claimed: false, claimedUsd: 0,
        openedAt: 0, settlementDate: null,
        marketTitle: mk?.title ?? String(p.marketTitle ?? ''), marketStatus: mk?.status ?? (STATUS[String(p.status)] ?? null),
        marketResult: won ? 'won' : result,
        eventTitle: e?.title ? String(e.title) : null, category: e?.category ? String(e.category) : null,
        closeTime: mk?.closeTime ?? null,
      };
    });
  });
}

/** A wallet's sports positions with the games they sit on and those games' live scores. */
export async function book(owner: string): Promise<Book> {
  const all = await allPositions(owner);
  const positions = all.filter((p) => p.eventId && p.contracts > 0 && (p.category === 'sports' || p.category == null));
  const ids = [...new Set(positions.map((p) => p.eventId!))];
  const fromBoard = new Map((await boardGames().catch(() => [] as Game[])).map((g) => [g.id, g]));
  const games: Game[] = [];
  for (const id of ids.slice(0, 40)) {
    const hit = fromBoard.get(id);
    if (hit) { games.push(hit); continue; }
    try { const g = game(await eventRaw(id)); if (g) games.push(g); } catch { /* the position shows without its game */ }
  }
  const gameIds = new Set(games.map((g) => g.id));
  const others = all.filter((p) => !(p.eventId && gameIds.has(p.eventId)) && p.contracts > 0 && !p.marketResult);
  const scores = await scoresFor(games);
  return { owner, positions: positions.filter((p) => gameIds.has(p.eventId!)), games: games.map((g) => withScore(g, scores[g.id])), scores, now: Date.now(), others };
}

export async function tradingActive(): Promise<boolean> { return true; } // World trades around the clock

// ── transactions (unsigned) ─────────────────────────────────────────────────────────────────────

/** Asks the cluster to run the unsigned transaction as if signed, so a doomed order never reaches the
 *  wallet. World's own signature is added later by Lander, so signatures are not checked here. */
async function simulate(txBase64: string): Promise<Quote['simulation']> {
  try {
    const j = await rpc<any>('simulateTransaction', [txBase64, { encoding: 'base64', sigVerify: false, replaceRecentBlockhash: true, commitment: 'processed' }], 10_000);
    const v = j?.value;
    if (!v) return null;
    const logs: string[] = Array.isArray(v.logs) ? v.logs : [];
    const why = v.err ? (logs.find((l) => /insufficient|Error|failed/i.test(l)) ?? JSON.stringify(v.err)) : null;
    return { ok: !v.err, error: why, units: v.unitsConsumed ?? null };
  } catch {
    return null; // the RPC did not answer; the quote stands, the wallet will simulate too
  }
}

function marketRaw(ticker: string): Promise<any> {
  return cached(`mkt:${ticker}`, 8_000, () => call<any>(`/api/v1/market/${encodeURIComponent(ticker)}`));
}

/** How much of one token the wallet holds, in dollars; null when the RPC does not answer. */
async function tokenOf(owner: string, mint: string): Promise<number | null> {
  try {
    const j = await rpc<{ value: { account: { data: { parsed: { info: { tokenAmount: { uiAmount: number | null } } } } } }[] }>(
      'getTokenAccountsByOwner', [owner, { mint }, { encoding: 'jsonParsed', commitment: 'confirmed' }]);
    return j.value.reduce((s, a) => s + (a.account.data.parsed.info.tokenAmount.uiAmount ?? 0), 0);
  } catch { return null; }
}
async function solOf(owner: string): Promise<number | null> {
  try { return ((await rpc<{ value: number }>('getBalance', [owner, { commitment: 'confirmed' }])).value ?? 0) / 1e9; } catch { return null; }
}
const dollars = (n: number) => `$${n.toFixed(2)}`;

function order(params: Record<string, string>): Promise<any> {
  const q = new URLSearchParams({ ...params, dynamicComputeUnitLimit: 'true', transactionVersion: 'v0' });
  return call<any>(`/order?${q}`, {}, 20_000, ORDER_API);
}

function quoteFrom(j: any, buy: boolean, sim: Quote['simulation']): Quote {
  if (!j?.transaction) throw new VenueError(typeof j?.msg === 'string' ? j.msg : 'World could not build that bet.', String(j?.code ?? 'build_failed'), 400);
  const inA = micro(j.inAmount), outA = micro(j.outAmount), minOut = micro(j.minOutAmount);
  return {
    transaction: j.transaction, context: { venue: 'world', lastValidBlockHeight: j.lastValidBlockHeight ?? null },
    orderPubkey: null, positionPubkey: null,
    contracts: buy ? outA : inA,
    costUsd: buy ? inA : null,
    // World charges no trading fee of its own: the price is the whole cost, and payouts are free.
    feeUsd: micro(j.platformFee?.amount) ?? 0,
    payoutUsd: outA,
    maxPrice: buy && inA && minOut ? inA / minOut : null,
    minPrice: !buy && inA && minOut ? minOut / inA : null,
    slippageBps: num(j.slippageBps), simulation: sim, builtAt: Date.now(),
  };
}

/** A buy of `amountUsd`, paid in CASH when the wallet has enough of it (winnings), else in USDC
 *  (World converts it to CASH in the same transaction). */
export async function quoteBuy(owner: string, marketId: string, isYes: boolean, amountUsd: number): Promise<Quote> {
  const m = await marketRaw(marketId);
  if (m?.status !== 'active') throw new VenueError('This market is closed.', 'closed', 400);
  const mints = m?.accounts?.[CASH_MINT];
  if (!mints?.yesMint || !mints?.noMint) throw new VenueError('This market is not open for bets yet.', 'not_ready', 400);
  const amount = Math.round(amountUsd * 1e6);
  // Said plainly before anything is built: a wallet short of dollars or of SOL for the network fee
  // would otherwise see the program's own error ("slippage limit exceeded", "account not found").
  const [cash, usdc, sol] = await Promise.all([tokenOf(owner, CASH_MINT), tokenOf(owner, USDC_MINT), solOf(owner)]);
  if (cash != null && usdc != null && Math.max(cash, usdc) * 1e6 < amount) {
    const most = Math.max(cash, usdc);
    throw new VenueError(cash + usdc >= amountUsd ? `You can bet up to ${dollars(Math.floor(most * 100) / 100)} in one go right now.` : `You have ${dollars(cash + usdc)}. Add money to place this bet.`, 'funds', 400);
  }
  if (sol != null && sol < 0.0003) throw new VenueError('Your account needs a little SOL for the network fee. Add money first.', 'no_sol', 400);
  const inputMint = cash != null && cash * 1e6 >= amount ? CASH_MINT : USDC_MINT;
  const j = await order({ userPublicKey: owner, inputMint, outputMint: isYes ? mints.yesMint : mints.noMint, amount: String(amount) });
  return quoteFrom(j, true, await simulate(j.transaction));
}

/** Sells a whole position at the live price, back to USDC (or CASH if that route is not offered).
 *  `positionPubkey` is the position's outcome token. */
export async function quoteSell(owner: string, positionPubkey: string, slippageBps?: number): Promise<Quote> {
  const p = (await rawPositions(owner)).find((x) => x.outcomeMint === positionPubkey);
  const size = Math.floor(num(p?.size) ?? 0);
  if (!(size > 0)) throw new VenueError('That bet is not open any more.', 'no_position', 404);
  const base = { userPublicKey: owner, inputMint: positionPubkey, amount: String(size), ...(slippageBps ? { slippageBps: String(slippageBps) } : {}) };
  let j: any;
  try { j = await order({ ...base, outputMint: USDC_MINT }); }
  catch { j = await order({ ...base, outputMint: CASH_MINT }); }
  return quoteFrom(j, false, await simulate(j.transaction));
}

export async function buildClaim(_owner: string, _positionPubkey: string): Promise<{ transaction: string; payoutUsd: number | null }> {
  throw new VenueError('Wins are paid to your balance automatically.', 'auto_paid', 400);
}

/** A signed bet goes to World's Lander (it adds World's signature), then waits up to about twenty
 *  seconds for Solana to confirm it, so a bet that failed says so here instead of looking placed. */
export async function execute(signedTransaction: string, _context: unknown): Promise<{ signature: string }> {
  const j = await call<any>('', { method: 'POST', body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'sendTransaction', params: [signedTransaction, { encoding: 'base64', skipPreflight: true, maxRetries: 2 }] }) }, 20_000, LANDER);
  if (!j?.result) throw new VenueError(typeof j?.error?.message === 'string' ? j.error.message : 'The bet could not be sent. Nothing was spent.', 'send_failed', 400);
  const signature = String(j.result);
  const until = Date.now() + 20_000;
  while (Date.now() < until) {
    await sleep(700);
    const st = await rpc<any>('getSignatureStatuses', [[signature]]).then((r) => r?.value?.[0]).catch(() => null);
    if (st?.err) throw new VenueError('The bet did not go through. Only the network fee was spent.', 'failed', 400);
    if (st?.confirmationStatus === 'confirmed' || st?.confirmationStatus === 'finalized') break;
  }
  return { signature };
}

/** Any other signed transaction goes straight to the cluster. */
export async function send(signedTransaction: string): Promise<{ signature: string }> {
  const j = await rpc<string>('sendTransaction', [signedTransaction, { encoding: 'base64', preflightCommitment: 'confirmed', maxRetries: 3 }], 20_000)
    .catch((e) => { throw new VenueError(e instanceof Error ? e.message : 'Could not be sent. Nothing changed.', 'send_failed', 400); });
  return { signature: j };
}

/** World fills a bet in the same transaction: there is no order to follow afterwards. */
export async function orderStatus(_orderPubkey: string): Promise<{ status: string | null; event: string | null }> {
  return { status: null, event: null };
}

// ── the crowd: real fills on the games on the board ─────────────────────────────────────────────
// World lists trades per game. The busiest games, live first, are read every 15 seconds and merged
// into a tape held for six hours; a game's crowd is that game's own trade list.

const TAPE_MS = 6 * 3600_000;
const tape = new Map<string, Trade>();
const tapeSince = Date.now();

function tradesOf(e: { id: string; title: string; markets: Mkt[] }, rows: any[]): Trade[] {
  const byId = new Map(e.markets.map((m) => [m.id, m]));
  const out: Trade[] = [];
  for (const t of rows) {
    if (t?.kind !== 'swap' || !t.marketTicker || !t.signature) continue;
    const side = String(t.side ?? '');
    const isBuy = side.startsWith('buy'), isYes = side.endsWith('yes');
    const owner = (Array.isArray(t.signers) ? t.signers : []).find((s: string) => !/^Lander/.test(s));
    if (!owner) continue;
    const usdAmt = micro(isBuy ? t.inputAmount : t.outputAmount) ?? 0;
    const shares = micro(isBuy ? t.outputAmount : t.inputAmount) ?? 0;
    const m = byId.get(String(t.marketTicker));
    const title = m?.title ?? String(t.marketTicker);
    out.push({
      id: `${t.signature}:${t.eventIndex ?? 0}`, owner: String(owner), eventId: e.id, marketId: String(t.marketTicker),
      pick: m ? (isYes ? m.yesLabel : m.noLabel ?? `Not ${title}`) : title, isYes, isBuy,
      amountUsd: usdAmt, price: shares > 0 ? Math.round((usdAmt / shares) * 10_000) / 10_000 : null, at: Number(t.blockTimestamp ?? 0),
      marketTitle: title, eventTitle: e.title,
    });
  }
  return out;
}

function gameTrades(g: Game, limit = 50): Promise<Trade[]> {
  return cached(`trades:${g.id}:${limit}`, 15_000, async () => {
    const j = await call<{ trades?: any[] }>(`/api/v1/trades/by-event/${encodeURIComponent(g.id)}?limit=${limit}&includeRelated=true`);
    return tradesOf({ id: g.id, title: g.title, markets: g.winner }, Array.isArray(j?.trades) ? j.trades : []);
  });
}

async function readTape(): Promise<Trade[]> {
  await cached('tape', 15_000, async () => {
    const now = Date.now() / 1000;
    // Live games and those about to start come first. On a quiet morning none are that close, so the
    // list is filled with the busiest games of the next two days, where people are already betting.
    const board = await boardGames();
    const soon = board.filter((g) => g.live || (g.beginAt != null && g.beginAt - now < 6 * 3600)).sort((a, b) => Number(b.live) - Number(a.live) || b.volumeUsd - a.volumeUsd);
    const next = board.filter((g) => !soon.includes(g) && g.beginAt != null && g.beginAt - now < 48 * 3600).sort((a, b) => b.volumeUsd - a.volumeUsd);
    const games = [...soon, ...next].slice(0, 10);
    const lists = await Promise.all(games.map((g) => gameTrades(g).catch(() => [] as Trade[])));
    for (const t of lists.flat()) tape.set(t.id, t);
    const cut = Date.now() / 1000 - TAPE_MS / 1000;
    for (const [k, t] of tape) if (t.at < cut) tape.delete(k);
    return true;
  }).catch(() => false);
  return [...tape.values()].sort((a, b) => b.at - a.at);
}

/** Fills on games, newest first; one game's fills when `eventId` is set. */
export async function crowd(eventId?: string | null): Promise<Crowd> {
  if (eventId) {
    const e = await eventRaw(eventId).catch(() => null);
    const g = e ? game(e) : null;
    const trades = g ? await gameTrades(g, 120).catch(() => [] as Trade[]) : [];
    return { trades: trades.filter((t) => t.amountUsd > 0).slice(0, 120), since: tapeSince, now: Date.now() };
  }
  const all = await readTape();
  return { trades: all.filter((t) => t.amountUsd > 0).slice(0, 60), since: tapeSince, now: Date.now() };
}

// ── records: activity, profile, P&L ─────────────────────────────────────────────────────────────

const KIND: Record<string, ActivityKind> = { buy: 'filled', sell: 'sold', redeem: 'collected', burn: 'lost' };

function activity(r: any): Activity | null {
  const side = String(r?.side ?? '');
  const kind = KIND[side.split('_')[0]];
  if (!kind) return null;
  const usdAmt = micro(r.totalUsd) ?? 0;
  return {
    id: `${r.signature}:${r.eventIndex ?? 0}`, kind, at: Number(r.blockTimestamp ?? 0), signature: r.signature || null,
    marketId: String(r.marketTicker ?? ''), eventId: r.eventTicker ? String(r.eventTicker) : null, positionPubkey: r.outcomeMint || null,
    isYes: side.endsWith('yes'), contracts: micro(r.outcomeAmount) ?? 0, price: num(r.price),
    costUsd: kind === 'filled' ? usdAmt : 0, feeUsd: 0,
    proceedsUsd: kind === 'sold' ? usdAmt : 0, payoutUsd: kind === 'collected' ? usdAmt : 0, pnlUsd: micro(r.realizedPnlUsd),
    marketTitle: String(r.marketTitle ?? ''), eventTitle: String(r.shortTitle ?? ''), category: null,
  };
}

/** Up to 500 of a wallet's latest rows, newest first, kept 45 seconds. */
function history(owner: string): Promise<{ rows: any[]; more: boolean }> {
  return cached(`hist:${owner}`, 45_000, async () => {
    const rows: any[] = [];
    let cursor: string | null = null;
    for (let i = 0; i < 2; i++) {
      const j: { activity?: any[]; cursor?: string | null } = await call(`/api/v1/activity?wallet=${owner}&limit=250${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`, {}, 20_000);
      rows.push(...(j?.activity ?? []));
      cursor = j?.cursor ?? null;
      if (!cursor || !(j?.activity ?? []).length) break;
    }
    return { rows, more: !!cursor };
  });
}

function profileOf(owner: string, rows: any[], open: Position[]): Profile {
  const swaps = rows.filter((r) => r.kind === 'swap');
  const bought = new Set(rows.filter((r) => String(r.side).startsWith('buy')).map((r) => r.outcomeMint));
  const won = new Set(rows.filter((r) => String(r.side).startsWith('redeem') && (micro(r.totalUsd) ?? 0) > 0).map((r) => r.marketTicker));
  const lost = new Set(rows.filter((r) => String(r.side).startsWith('burn')).map((r) => r.marketTicker));
  return {
    owner, realizedPnlUsd: Math.round(rows.reduce((s, r) => s + (micro(r.realizedPnlUsd) ?? 0), 0) * 100) / 100,
    volumeUsd: Math.round(swaps.reduce((s, r) => s + (micro(r.totalUsd) ?? 0), 0) * 100) / 100,
    predictions: bought.size, correct: won.size, wrong: lost.size, trades: swaps.length,
    activeContracts: open.reduce((s, p) => s + p.contracts, 0), positionsValueUsd: open.reduce((s, p) => s + (p.valueUsd ?? 0), 0),
  };
}

export function walletRecord(owner: string, start = 0): Promise<WalletRecord> {
  return cached(`rec:${owner}:${start}`, 45_000, async () => {
    const [h, open] = await Promise.all([history(owner), start === 0 ? allPositions(owner).catch(() => [] as Position[]) : Promise.resolve([] as Position[])]);
    const acts = h.rows.map(activity).filter((x): x is Activity => !!x);
    return { owner, profile: start === 0 ? profileOf(owner, h.rows, open) : null, activity: acts.slice(start, start + 80), total: acts.length, hasMore: h.more || acts.length > start + 80, now: Date.now() };
  });
}

/** Realized P&L over time, from every sale, collected win and lost bet in the wallet's history. */
export function walletPnl(owner: string): Promise<PnlSeries> {
  return cached(`pnl:${owner}`, 90_000, async () => {
    const h = await history(owner);
    const steps = h.rows.filter((r) => r.realizedPnlUsd != null).map((r) => ({ at: Number(r.blockTimestamp ?? 0), d: micro(r.realizedPnlUsd) ?? 0 })).sort((a, b) => a.at - b.at);
    let run = 0;
    const pnl: PnlPoint[] = steps.map((x) => ({ at: x.at, usd: Math.round((run += x.d) * 100) / 100 }));
    if (pnl.length) pnl.unshift({ at: pnl[0].at - 1, usd: 0 });
    return { owner, pnl, source: 'history', covered: h.rows.length, total: h.rows.length, now: Date.now() };
  });
}

// ── people you follow ───────────────────────────────────────────────────────────────────────────

const tidyGame = (t: string) => t.replace(/\s+vs\.?\s+/i, ' v ');

/** The newest bets of up to 20 wallets, with what the same side costs now for the newest games. */
export async function peopleFeed(owners: string[]): Promise<PeopleFeed> {
  const uniq = [...new Set(owners)].slice(0, 20);
  const recs = await Promise.all(uniq.map((o) => history(o).then((h) => ({ owner: o, rows: h.rows }), () => null)));
  const items: FeedBet[] = [];
  for (const r of recs) {
    if (!r) continue;
    const buys = r.rows.filter((x) => String(x.side).startsWith('buy') && x.eventTicker).sort((a, b) => b.blockTimestamp - a.blockTimestamp);
    const mine: FeedBet[] = [];
    for (const a of buys) {
      const at = Number(a.blockTimestamp) * 1000;
      const cost = micro(a.totalUsd) ?? 0, shares = micro(a.outcomeAmount) ?? 0;
      const isYes = String(a.side).endsWith('yes');
      const last = mine[mine.length - 1];
      // Fills on the same side of the same market within ten minutes are one bet.
      if (last && last.marketId === a.marketTicker && last.isYes === isYes && last.at - at < 10 * 60_000) {
        const c = last.costUsd / (last.price || 1) + shares;
        last.costUsd += cost; last.price = c > 0 ? last.costUsd / c : last.price;
        continue;
      }
      mine.push({
        id: `${r.owner}:${a.signature}:${a.eventIndex ?? 0}`, owner: r.owner, at, eventId: String(a.eventTicker), marketId: String(a.marketTicker), isYes,
        sports: /^WX(NBA|WNBA|NFL|NHL|MLB|MLS|UCL|UEL|LIG|EPL|SERIEA|BUNDESLIGA|LIGUE1|NCAA|UFC|ATP|WTA)/.test(String(a.eventTicker)),
        pick: upDownSide(String(a.marketTitle ?? ''), isYes) ?? (isYes ? String(a.marketTitle ?? '') : `Not ${a.marketTitle ?? ''}`), game: tidyGame(String(a.shortTitle ?? '')),
        costUsd: cost, price: num(a.price) ?? (shares > 0 ? cost / shares : 0), now: null, open: true,
      });
    }
    items.push(...mine);
  }
  items.sort((a, b) => b.at - a.at);
  const top = items.slice(0, 40);
  // Names and live prices for at most eight games per read.
  const events = [...new Set(top.map((b) => b.eventId))].slice(0, 8);
  const byId = new Map<string, Mkt>();
  const titles = new Map<string, string>();
  await Promise.all(events.map(async (id) => {
    try {
      const e = await eventRaw(id);
      titles.set(id, tidyGame(String(e.title ?? '')));
      for (const m of Array.isArray(e?.markets) ? e.markets : []) { const x = mkt(m, id, leagueOf(e)); byId.set(x.id, x); }
    } catch { /* price unknown */ }
  }));
  for (const b of top) {
    const m = byId.get(b.marketId);
    if (titles.get(b.eventId)) b.game = titles.get(b.eventId)!;
    if (!m) continue;
    b.pick = b.isYes ? m.yesLabel : m.noLabel ?? `Not ${m.title}`;
    b.now = b.isYes ? m.price.buyYes : m.price.buyNo;
    b.open = m.status === 'open' && !m.result;
  }
  return { items: top, now: Date.now() };
}

// ── leaders ─────────────────────────────────────────────────────────────────────────────────────
// World has no public leaderboard yet, and a ranking made up from a sample of trades would not be
// honest, so the board is empty until there is a real one to show.

export async function lastLeaders(period: LeaderPeriod, metric: LeaderMetric): Promise<Leaders | null> {
  return lastBase ? rank(lastBase, period, metric) : null;
}
// World publishes no leaderboard. Sesame ranks the people betting on the board's games (World's
// public fills), by what their own World activity says about the week: realized profit, money put
// in, and settled calls right and wrong. The page says whose ranking it is (scope 'board').

type Bettor = { owner: string; rows: Activity[] };
let lastBase: Bettor[] | null = null;

function bettors(): Promise<Bettor[]> {
  return cached('leaders:base', 5 * 60_000, async () => {
    const put = new Map<string, number>();
    for (const t of await readTape().catch(() => [] as Trade[])) put.set(t.owner, (put.get(t.owner) ?? 0) + t.amountUsd);
    const owners = [...put.entries()].sort((a, b) => b[1] - a[1]).slice(0, 40).map(([o]) => o);
    const out: Bettor[] = [];
    for (let i = 0; i < owners.length; i += 8) {
      const got = await Promise.all(owners.slice(i, i + 8).map((owner) => history(owner)
        .then((h) => ({ owner, rows: h.rows.map(activity).filter((a): a is Activity => !!a) })).catch(() => null)));
      out.push(...got.filter((b): b is Bettor => !!b));
    }
    if (out.length) lastBase = out;
    return out;
  });
}

const WINDOW_S: Record<LeaderPeriod, number> = { weekly: 7 * 86_400, monthly: 30 * 86_400, all_time: 7 * 86_400 };

function rank(base: Bettor[], period: LeaderPeriod, metric: LeaderMetric): Leaders {
  const now = Date.now();
  const since = now / 1000 - WINDOW_S[period];
  const list = base.map(({ owner, rows }) => {
    const r = rows.filter((a) => a.at >= since);
    const correct = r.filter((a) => a.kind === 'collected').length, wrong = r.filter((a) => a.kind === 'lost').length;
    return {
      rank: 0, owner,
      pnlUsd: r.reduce((x, a) => x + (a.kind !== 'filled' && a.pnlUsd != null ? a.pnlUsd : 0), 0),
      volumeUsd: r.reduce((x, a) => x + (a.kind === 'filled' ? a.costUsd : 0), 0),
      predictions: r.filter((a) => a.kind === 'filled').length, correct, wrong,
      winRate: correct + wrong ? (correct / (correct + wrong)) * 100 : null,
    } satisfies Leader;
  }).filter((l) => l.predictions > 0 || l.correct + l.wrong > 0)
    .filter((l) => metric !== 'win_rate' || l.correct + l.wrong >= 3);
  const key = (l: Leader) => (metric === 'pnl' ? l.pnlUsd : metric === 'volume' ? l.volumeUsd : (l.winRate ?? 0) * 1e6 + l.correct);
  list.sort((a, b) => key(b) - key(a));
  return {
    period, metric, leaders: list.slice(0, 50).map((l, i) => ({ ...l, rank: i + 1 })),
    periodStart: new Date(since * 1000).toISOString(), periodEnd: new Date(now).toISOString(),
    minPredictions: metric === 'win_rate' ? 3 : 1, now, scope: 'board',
  };
}

export async function leaders(period: LeaderPeriod, metric: LeaderMetric): Promise<Leaders> {
  return rank(await bettors(), period, metric);
}

// ── order book ──────────────────────────────────────────────────────────────────────────────────
// World publishes the best offer on each side and its size, not the full ladder.

export function depth(marketId: string): Promise<Depth> {
  return cached(`depth:${marketId}`, 3_000, async () => {
    const j = await call<any>(`/api/v1/market/${encodeURIComponent(marketId)}/orderbook`);
    const top = (s: any) => { const p = prob(s?.ask), q = num(s?.askQty); return p != null && q != null && q > 0 ? [{ price: p, size: q }] : []; };
    return { marketId, yes: top(j?.yes), no: top(j?.no), at: Date.now() };
  });
}

// ── search ──────────────────────────────────────────────────────────────────────────────────────

export function search(q: string): Promise<SearchHit[]> {
  const query = q.trim().slice(0, 60);
  return cached(`search:${query.toLowerCase()}`, 30_000, async () => {
    const j = await call<{ events?: any[] }>(`/api/v1/search?q=${encodeURIComponent(query)}&withNestedMarkets=true&status=active&limit=30`);
    const onBoard = new Map((await boardGames().catch(() => [] as Game[])).map((g) => [g.id, g]));
    const out: SearchHit[] = [];
    const now = Date.now() / 1000;
    for (const e of j?.events ?? []) {
      if (e?.category === 'sports') {
        const g = game(e);
        if (!g || (!g.live && g.beginAt != null && g.beginAt < now - 6 * 3600)) continue;
        out.push({ game: onBoard.get(g.id) ?? g, id: g.id, title: g.title, league: g.leagueName, sport: g.sport, beginAt: g.beginAt, live: g.live, image: g.image, volumeUsd: g.volumeUsd, kind: 'game' });
      } else if (TOPIC_CATS.includes(e?.category) && e?.title && !isUpDown(e)) {
        out.push({ game: null, id: String(e.ticker), title: String(e.title), league: String(e.category), sport: String(e.category), beginAt: null, live: false, image: e.imageUrl ?? null, volumeUsd: micro(e.volume) ?? 0, kind: 'question' });
      }
    }
    const rank = (h: SearchHit) => (h.kind === 'question' ? 2 : h.live ? 0 : 1);
    return out.sort((a, b) => rank(a) - rank(b) || (a.beginAt ?? 9e9) - (b.beginAt ?? 9e9) || b.volumeUsd - a.volumeUsd).slice(0, 14);
  });
}

// ── suggested games ─────────────────────────────────────────────────────────────────────────────

/** Games on the board from the leagues this wallet already bets on. Games, never sides. */
export function suggested(owner: string): Promise<Suggested> {
  return cached(`sugg:${owner}`, 180_000, async () => {
    const [board, mine] = await Promise.all([boardGames().catch(() => [] as Game[]), allPositions(owner).catch(() => [] as Position[])]);
    const held = new Set(mine.map((p) => p.eventId));
    const count = new Map<string, number>();
    for (const p of mine) {
      const lg = String(p.eventId ?? '').match(/^WX([A-Z0-9]+?)(SPREAD|TOTAL)?-/)?.[1]?.toLowerCase();
      if (lg) count.set(lg, (count.get(lg) ?? 0) + 1);
    }
    const leagues = [...count.entries()].sort((a, b) => b[1] - a[1]).map(([l]) => l);
    if (!leagues.length) return { games: [], source: 'none', leagues: [], now: Date.now() };
    const now = Date.now() / 1000;
    const games = board
      .filter((g) => leagues.includes(g.league) && !held.has(g.id) && (g.live || (g.beginAt ?? 0) > now))
      .sort((a, b) => leagues.indexOf(a.league) - leagues.indexOf(b.league) || Number(b.live) - Number(a.live) || b.volumeUsd - a.volumeUsd)
      .slice(0, 4);
    return { games, source: games.length ? 'leagues' : 'none', leagues: [...new Set(games.map((g) => g.leagueName))], now: Date.now() };
  });
}

// ── sell everything ─────────────────────────────────────────────────────────────────────────────

const sideOf = (p: Position) => upDownSide(p.marketTitle, p.isYes) ?? (p.isYes ? p.marketTitle : /^draw$/i.test(p.marketTitle) ? 'No draw' : `Not ${p.marketTitle}`);

/** One unsigned sale per bet still in play. A bet that cannot be sold this second (nobody buying)
 *  is listed with the reason instead of blocking the rest. Wins pay out by themselves. */
export async function cashOutAll(owner: string, slippageBps = 300): Promise<CashOut> {
  const mine = await allPositions(owner).catch(() => [] as Position[]);
  const open = mine.filter((p) => p.contracts > 0 && !p.marketResult && p.marketStatus === 'open');
  const legs: CashOutLeg[] = [], skipped: CashOut['skipped'] = [];
  await Promise.all(open.map(async (p) => {
    try {
      const q = await quoteSell(owner, p.pubkey, slippageBps);
      legs.push({ kind: 'sell', positionPubkey: p.pubkey, label: sideOf(p), eventTitle: p.eventTitle, valueUsd: q.payoutUsd ?? (p.sellPrice != null ? p.sellPrice * p.contracts : p.valueUsd), quote: q });
    } catch (err) {
      skipped.push({ positionPubkey: p.pubkey, label: sideOf(p), eventTitle: p.eventTitle, why: err instanceof Error ? err.message : 'Could not be built right now.' });
    }
  }));
  legs.sort((a, b) => (b.valueUsd ?? 0) - (a.valueUsd ?? 0));
  return { legs, skipped };
}

// ── a public book to look at ────────────────────────────────────────────────────────────────────

/** The last wallet found with open bets on board games (kept a day), for an instant answer. */
export const lastLiveBook = () => sharedGet<string>('livebook:last');

/** A public wallet with open bets on games right now, for "See someone's live bets". Read only:
 *  wallets in the latest fills on board games, most games first; the first with an open bet on a
 *  board game wins. */
export function liveBookWallet(): Promise<string | null> {
  return cached('livebook', 120_000, async () => {
    const onBoard = new Set((await boardGames().catch(() => [] as Game[])).map((g) => g.id));
    const per = new Map<string, Set<string>>();
    for (const t of await readTape()) {
      if (!t.isBuy || !onBoard.has(t.eventId)) continue;
      if (!per.has(t.owner)) per.set(t.owner, new Set());
      per.get(t.owner)!.add(t.eventId);
    }
    const ranked = [...per.entries()].sort((a, b) => b[1].size - a[1].size).map(([o]) => o).slice(0, 10);
    for (const owner of ranked) {
      try {
        const open = (await allPositions(owner)).filter((p) => p.contracts > 0 && !p.marketResult && p.eventId && onBoard.has(p.eventId));
        if (open.length) { sharedSet('livebook:last', owner, 86_400); return owner; }
      } catch { /* next */ }
    }
    return (await sharedGet<string>('livebook:last')) ?? null;
  });
}

// ── beyond sports ───────────────────────────────────────────────────────────────────────────────
// World's other categories are questions rather than games, each answer its own yes/no market. The
// five-minute crypto up/down windows turn over too fast to read cold, so they are left out.

// World's categories besides sports (it has no esports or tech).
export const TOPIC_CATS: TopicCat[] = ['politics', 'crypto', 'economics', 'culture', 'finance', 'weather'];

const isUpDown = (e: any) => (Array.isArray(e?.tags) ? e.tags : []).some((t: string) => /^(up-or-down|5m|15m|1h)$/.test(t));
const openM = (m: Mkt) => m.status === 'open' && m.price.buyYes != null && m.price.buyYes > 0.005 && m.price.buyYes < 0.995;

function outcome(m: Mkt, only: boolean): Outcome {
  return { marketId: m.id, label: only ? 'Yes' : tidyLabel(m.title || m.yesLabel), chance: chanceOf(m.price), buyYes: m.price.buyYes, buyNo: m.price.buyNo };
}

function topic(e: any, markets?: Mkt[]): Topic | null {
  const title = String(e?.title ?? '').trim();
  if (!e?.ticker || !title) return null;
  const every: Mkt[] = markets ?? (Array.isArray(e.markets) ? e.markets : []).map((m: any) => mkt(m, String(e.ticker), ''));
  const ms = every.filter(openM);
  if (!ms.length) return null;
  const sorted = [...ms].sort((a, b) => (chanceOf(b.price) ?? 0) - (chanceOf(a.price) ?? 0));
  const close = Math.max(0, ...ms.map((m) => m.closeTime ?? 0));
  // A plain yes or no question has one market. One answer still open out of many (the rest all but
  // settled) keeps its own name, or "yes" would not say yes to what.
  const only = every.length === 1;
  return {
    id: String(e.ticker), category: String(e.category ?? ''), sub: Array.isArray(e.tags) && e.tags[0] ? String(e.tags[0]) : null, title: tidyTitle(title),
    image: e.imageUrl ?? null, volumeUsd: micro(e.volume) ?? 0,
    closeTime: close ? new Date(close * 1000).toISOString() : null, live: false,
    outcomes: sorted.slice(0, 4).map((m) => outcome(m, only)), openCount: ms.length, ...(only ? { yesNo: true } : {}),
  };
}

/** A question with Polymarket's art in place of World's stock picture, and each answer's own
 *  picture where it has one. Whatever is not looked up yet keeps what World sent. */
function withArt(t: Topic): Topic {
  const a = knownArt(t, t.outcomes.map((o) => o.label));
  if (!a) return t;
  return {
    ...t, image: isStock(t.image) ? a.image ?? t.image : t.image,
    outcomes: t.outcomes.map((o) => { const img = a.answers.get(norm(o.label)); return img ? { ...o, image: img } : o; }),
  };
}

/** A category's busiest open questions. Read once a minute per category. */
export async function topics(cat: TopicCat): Promise<Topics> {
  const raw = await cached(`topics:${cat}`, 60_000, async () => {
    const rows = await eventsList(`status=active&category=${cat}&withNestedMarkets=true&sortBy=volume&sortOrder=desc`, 1, 60);
    return { category: cat, topics: rows.filter((e) => !isUpDown(e)).map((e) => topic(e)).filter((t): t is Topic => !!t).slice(0, 40), now: Date.now() };
  });
  await warmArt(raw.topics, 1_500);
  return { ...raw, topics: raw.topics.map(withArt) };
}

export async function topicView(id: string): Promise<TopicView> {
  const e = await eventRaw(id);
  const markets: Mkt[] = (Array.isArray(e?.markets) ? e.markets : []).map((m: any) => mkt(m, String(e.ticker), ''));
  const t = topic(e, markets);
  if (!t) throw new VenueError('This question has no open answers right now.', 'closed', 404);
  markets.sort((a, b) => Number(!openM(a)) - Number(!openM(b)) || (b.price.buyYes ?? 0) - (a.price.buyYes ?? 0));
  await warmArt([t], 2_500);
  const named = markets.map((m) => ({ m, label: tidyLabel(m.title || m.yesLabel) }));
  const a = knownArt(t, named.map((x) => x.label));
  const art: Record<string, string> = {};
  for (const { m, label } of named) { const img = a?.answers.get(norm(label)); if (img) art[m.id] = img; }
  return { topic: withArt(t), markets, now: Date.now(), art };
}

// ── up or down rounds ───────────────────────────────────────────────────────────────────────────
// World runs Bitcoin rounds back to back: 5 minutes, 15 minutes and an hour. Each is one yes/no
// market, "up" if Chainlink's 60-second average BTC/USD price at the close is at least the one at
// the open. A round opens the moment the one before it closes, so there is always exactly one live.

const ROUND_SERIES: Record<RoundPeriod, string> = { '5m': 'WXBTC5M', '15m': 'WXBTC15M', '1h': 'WXBTC60M' };

/** The line and the close in dollars. The subtitle ("Price to beat: $43,401.38") is the venue's own
 *  words, so it sets the scale of the raw metadata figures, which have none of their own. */
function roundPrices(m: any): { toBeat: number | null; close: number | null } {
  const sub = /\$\s*([\d,]+(?:\.\d+)?)/.exec(String(m?.yesSubTitle ?? ''));
  const shown = sub ? Number(sub[1].replace(/,/g, '')) : null;
  const rawOpen = num(m?.metadata?.open_price), rawClose = num(m?.metadata?.close_price);
  const scale = shown && rawOpen ? rawOpen / shown : 1e11;
  return { toBeat: shown ?? (rawOpen ? rawOpen / scale : null), close: rawClose ? rawClose / scale : null };
}

function liveRound(e: any, period: RoundPeriod): Round | null {
  const raw = Array.isArray(e?.markets) ? e.markets[0] : null;
  if (!raw?.ticker) return null;
  const open = num(raw.openTime), close = num(raw.closeTime);
  if (!open || !close) return null;
  return {
    id: String(e.ticker), period, openTime: open, closeTime: close, toBeat: roundPrices(raw).toBeat,
    m: mkt(raw, String(e.ticker), ''), volumeUsd: micro(e.volume) ?? 0, traders: num(raw.uniqueTraders) ?? 0,
  };
}

/** The last dozen finished rounds of one length, newest first. */
function pastRounds(period: RoundPeriod): Promise<PastRound[]> {
  return cached(`rounds:past:${period}`, 10_000, async () => {
    const rows = await eventsList(`status=finalized&seriesTicker=${ROUND_SERIES[period]}&withNestedMarkets=true&sortBy=strikeDate&sortOrder=desc`, 1, 12);
    return rows.map((e): PastRound | null => {
      const raw = Array.isArray(e?.markets) ? e.markets[0] : null;
      if (!raw) return null;
      const { toBeat, close } = roundPrices(raw);
      const r = String(raw.result ?? '').toLowerCase();
      return { id: String(e.ticker), openTime: num(raw.openTime) ?? 0, closeTime: num(raw.closeTime) ?? 0, toBeat, close, up: r === 'yes' ? true : r === 'no' ? false : null };
    }).filter((x): x is PastRound => !!x && x.closeTime > 0).sort((a, b) => b.closeTime - a.closeTime);
  });
}

/** Bitcoin's live round of each length, the recent results, and the price by the minute. */
export function rounds(): Promise<Rounds> {
  return cached('rounds:BTC', 2_500, async () => {
    const now = Date.now();
    const [lives, pasts, chart] = await Promise.all([
      Promise.all(PERIODS.map(async (p) => {
        const rows = await eventsList(`status=active&seriesTicker=${ROUND_SERIES[p]}&withNestedMarkets=true&sortBy=strikeDate&sortOrder=asc`, 1, 4).catch(() => [] as any[]);
        // The round under way: opened already, not closed yet.
        const r = rows.map((e) => liveRound(e, p)).filter((x): x is Round => !!x).find((x) => x.openTime * 1000 <= now && x.closeTime * 1000 > now);
        return [p, r] as const;
      })),
      Promise.all(PERIODS.map(async (p) => [p, await pastRounds(p).catch(() => [] as PastRound[])] as const)),
      phxMinutes('BTC').catch(() => [] as { t: number; o: number; c: number }[]),
    ]);
    // Phoenix's mark runs a little apart from Chainlink's average (about 0.1% when measured), so a
    // round's chart is Phoenix moved onto the round's own scale: its line minus Phoenix's average
    // over the minute before it opened, the same minute Chainlink averages for the line.
    const before = (sec: number) => { const c = chart.find((x) => x.t === sec * 1000 - 60_000); return c ? (c.o + c.c) / 2 : null; };
    const offsets: number[] = [];
    for (const [, list] of pasts) for (const r of list) { const b = before(r.openTime); if (b != null && r.toBeat != null) offsets.push(r.toBeat - b); }
    offsets.sort((a, b) => a - b);
    const usual = offsets.length ? offsets[Math.floor(offsets.length / 2)] : null;
    const live: Rounds['live'] = {};
    for (const [p, r] of lives) if (r) { const b = before(r.openTime); live[p] = { ...r, offset: b != null && r.toBeat != null ? r.toBeat - b : usual }; }
    // A candle is stamped at its start; its close belongs at its end. The candle still in progress
    // has no close yet, and the live stream draws from there.
    const pts = chart.map((c) => [c.t + 60_000, c.c] as [number, number]).filter(([t]) => t <= now);
    return { asset: 'BTC', live, past: Object.fromEntries(pasts), chart: pts, now };
  });
}

/** Any event's markets, open or settled (a practice bet on a question or a round looks itself up here). */
export async function eventMarkets(id: string): Promise<EventMarkets> {
  const e = await eventRaw(id);
  if (!e?.ticker) throw new VenueError('That market was not found.', 'not_found', 404);
  const markets: Mkt[] = (Array.isArray(e.markets) ? e.markets : []).map((m: any) => mkt(m, String(e.ticker), ''));
  const first = markets[0];
  const title = first && isRoundTitle(first.title) ? (upDownSide(first.title, true) ?? '').replace(/ up,/, ',') + ' round' : String(e.title ?? '');
  return { id: String(e.ticker), title, markets, now: Date.now() };
}

/** A few live questions from across the categories for the board, one per category first. */
export function trending(): Promise<Topics['topics']> {
  return cached('trending', 180_000, async () => {
    const cats: TopicCat[] = ['politics', 'crypto', 'economics', 'culture', 'finance'];
    const lists = await Promise.all(cats.map((c) => topics(c).then((t) => t.topics).catch(() => [] as Topic[])));
    const fair = (t: Topic) => { const c = t.outcomes[0]?.chance; return c != null && c >= 0.03 && c <= 0.97; };
    const out: Topic[] = [];
    for (const l of lists) { const t = l.find((x) => x.yesNo && fair(x)) ?? l.find(fair); if (t) out.push(t); }
    for (const l of lists) for (const t of l) if (out.length < 8 && fair(t) && !out.includes(t)) { out.push(t); break; }
    return out.slice(0, 8);
  });
}

// ── chance through a game ───────────────────────────────────────────────────────────────────────

/** Each side's YES chance through a game, from World's own percentage history (both books). */
export async function chanceHistory(eventId: string, startTs: number, endTs: number, resolution: number): Promise<Map<string, [number, number][]>> {
  const j = await cached(`pct:${eventId}:${Math.floor(endTs / 60)}`, 60_000, () =>
    call<{ markets?: { ticker: string; points?: { ts: number; percentage: number }[] }[] }>(`/api/v1/event/${encodeURIComponent(eventId)}/percentage-history?startTs=${startTs}&endTs=${endTs}&resolution=${resolution}&maxMarkets=3`, {}, 15_000));
  const out = new Map<string, [number, number][]>();
  for (const m of j?.markets ?? []) out.set(m.ticker, (m.points ?? []).filter((p) => Number.isFinite(p.ts) && Number.isFinite(p.percentage)).map((p) => [p.ts * 1000, p.percentage] as [number, number]));
  return out;
}
