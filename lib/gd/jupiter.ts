/* eslint-disable @typescript-eslint/no-explicit-any -- this adapter parses the venue's untyped JSON into typed shapes; `any` stops at its edge. */
// The one place game day talks to its venue: Jupiter's Prediction API (beta), which lists
// Polymarket's sports games on Solana. Everything the browser sees goes through here, so the venue
// can change behind one adapter.
//
// Nothing here holds a key or moves money. Calls that could move money return an UNSIGNED
// transaction; the person's own wallet signs it in the browser. Jupiter refuses US and South Korea
// IPs, so every route that imports this runs in a European region.
import { getCache } from '@vercel/functions';
import { chanceOf } from './odds';
import { VenueError } from './venueError';
import 'server-only';
import { JUP_PREDICTION, RPC_URL, USDC_MINT } from '@/lib/sol/config';
import type {
  Activity, ActivityKind, Book, Board, CashOut, CashOutLeg, Crowd, Depth, EventView, FeedBet, ForYou, ForYouGame, Game, Leader, LeaderMetric, LeaderPeriod, Leaders, Level, Line, Mkt,
  Outcome, PeopleFeed, PnlPoint, PnlSeries, Position, Price, Profile, Quote, Score, SearchHit, Stream, Suggested, Team, Topic, TopicCat, Topics, TopicView, Trade, WalletRecord,
} from './types';

export { VenueError };

// ── transport ───────────────────────────────────────────────────────────────────────────────────

function headers(json = false): Record<string, string> {
  const h: Record<string, string> = {};
  if (json) h['content-type'] = 'application/json';
  const key = process.env.JUPITER_API_KEY;
  if (key) h['x-api-key'] = key;
  return h;
}

// Jupiter counts requests per organisation over a sliding minute: 30 keyless, 60 on the free plan,
// 600 on Developer. Calls past the budget wait for room (a few seconds at most) instead of being
// refused; screens show their last good data meanwhile. JUPITER_RPM overrides the budget.
const RPM = Number(process.env.JUPITER_RPM) || (process.env.JUPITER_API_KEY ? 55 : 27);
const sent: number[] = [];
async function slot(maxWaitMs = 4000) {
  const until = Date.now() + maxWaitMs;
  for (;;) {
    const now = Date.now();
    while (sent.length && now - sent[0] > 60_000) sent.shift();
    if (sent.length < RPM || now > until) { sent.push(now); return; }
    await new Promise((r) => setTimeout(r, Math.min(500, 60_000 - (now - sent[0]) + 5)));
  }
}

async function call<T>(path: string, init: RequestInit = {}, timeoutMs = 15_000, retried = false): Promise<T> {
  await slot();
  let r: Response;
  try {
    r = await fetch(`${JUP_PREDICTION}${path}`, { ...init, headers: { ...headers(!!init.body), ...(init.headers as Record<string, string> | undefined) }, cache: 'no-store', signal: AbortSignal.timeout(timeoutMs) });
  } catch {
    throw new VenueError('Jupiter Predict could not be reached. Nothing was sent.', 'unreachable');
  }
  // Rate limits are per second over a sliding minute: one patient retry clears a short burst.
  // Only reads retry; anything that builds a transaction is the person's to repeat.
  if (r.status === 429 && !retried && (!init.method || init.method === 'GET')) {
    await new Promise((res) => setTimeout(res, 1200));
    return call<T>(path, init, timeoutMs, true);
  }
  const j = await r.json().catch(() => null);
  if (r.status === 429) throw new VenueError('Updating. This refreshes by itself in a moment.', 'busy', 429);
  if (!r.ok) {
    const msg = typeof j?.message === 'string' ? j.message : typeof j?.error === 'string' ? j.error : `Jupiter Predict answered ${r.status}.`;
    throw new VenueError(msg, String(j?.code ?? r.status), r.status === 429 ? 429 : r.status === 404 ? 404 : r.status >= 500 ? 502 : 400);
  }
  return j as T;
}

// Shared short-lived cache with in-flight de-duplication, so a room full of browsers polling the
// board costs one venue call per window, well inside the keyless rate limit.
//
// The last good answer for each key is kept for an hour: when Jupiter is busy or slow, screens
// keep showing it (and catch up on the next read) instead of turning into an error.
const cache = new Map<string, { at: number; p: Promise<unknown> }>();
const good = new Map<string, { at: number; v: unknown }>();

// The same two layers, shared by every server instance in the region (Vercel's runtime cache):
// a fresh copy for the key's own window, and the last good copy for ten minutes. A new instance
// therefore starts warm instead of asking Jupiter again, and a busy Jupiter never reaches a screen
// while anyone in the region has seen the data recently. Outside Vercel this quietly does nothing.
const shared = (() => { try { return getCache({ namespace: 'sesame' }); } catch { return null; } })();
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
  if (cache.size > 500) for (const [k, v] of cache) if (Date.now() - v.at > 120_000) cache.delete(k);
  if (good.size > 800) for (const [k, v] of good) if (Date.now() - v.at > 3_600_000) good.delete(k);
  return p;
}

// ── parsing ─────────────────────────────────────────────────────────────────────────────────────

const usd = (v: unknown): number | null => (v == null || v === '' ? null : Number.isFinite(Number(v)) ? Number(v) / 1e6 : null);
const px = (v: unknown): number | null => { const n = usd(v); return n == null || n <= 0 ? null : n; };

function team(t: any, fallback: string): Team {
  return { name: (t?.name as string) || fallback, abbr: t?.abbreviation ? String(t.abbreviation).toUpperCase() : null, logo: t?.imageUrl || null, color: t?.color || null };
}

/** Players the venue has no country for get the UN flag (country-flags/un.png): not a real flag. */
const isPlaceholderFlag = (url: string | null | undefined) => !!url && /country-flags\/(un|world|xx|xxx|unk|unknown|none|int)\.\w+$/i.test(url);
/** A side with no real flag to show: a placeholder flag, or a tennis player with no picture at all. */
const noFlag = (t: Team, sport: string) => isPlaceholderFlag(t.logo) || (sport === 'Tennis' && !t.logo);
const bareTeam = (t: Team): Team => ({ ...t, logo: null, bare: true });

function price(p: any): Price {
  return { buyYes: px(p?.buyYesPriceUsd), sellYes: px(p?.sellYesPriceUsd), buyNo: px(p?.buyNoPriceUsd), sellNo: px(p?.sellNoPriceUsd) };
}

function mkt(m: any, eventId: string): Mkt {
  const opts: any[] = Array.isArray(m?.marketOptions) ? m.marketOptions : [];
  const yes = opts.find((o) => o?.buyYes === true);
  const no = opts.find((o) => o?.buyYes === false);
  const p = price(m?.pricing);
  return {
    id: String(m.marketId), eventId,
    title: String(m.title ?? ''),
    type: m.sportsMarketType ?? null,
    line: m.sportsLine == null ? null : Number(m.sportsLine),
    status: String(m.status ?? 'unknown'),
    result: m.result ?? null,
    closeTime: m.closeTime ?? null,
    resolveAt: m.resolveAt ?? null,
    team: m.team ? team(m.team, String(m.title ?? '')) : null,
    price: p,
    yesLabel: String(yes?.label ?? m.title ?? 'Yes'),
    noLabel: no ? String(no.label ?? 'No') : (p.buyNo != null ? 'No' : null),
    rules: [m.rulesPrimary, m.rulesSecondary].filter(Boolean).join('\n\n'),
    combo: m.comboStatus ?? null,
  };
}

const SPORT: Record<string, string> = {
  nba: 'Basketball', wnba: 'Basketball', cbb: 'Basketball', cwbb: 'Basketball', euroleague: 'Basketball',
  nfl: 'Football', cfb: 'Football', nhl: 'Hockey', mlb: 'Baseball', ufc: 'MMA',
  atp: 'Tennis', wta: 'Tennis', 'atp-doubles': 'Tennis', 'wta-doubles': 'Tennis',
};
function sportOf(e: any): string {
  const sub = String(e?.subcategory ?? '');
  if (SPORT[sub]) return SPORT[sub];
  const tags: string[] = Array.isArray(e?.tags) ? e.tags : [];
  const league = `${e?.metadata?.league ?? ''} ${sub}`.toLowerCase();
  if (/setka|table.?tennis|tt[-_ ]?cup/.test(league) || tags.includes('table-tennis')) return 'Table tennis';
  if (tags.includes('soccer')) return 'Soccer';
  if (tags.includes('tennis')) return 'Tennis';
  if (tags.includes('cricket') || sub.startsWith('cric')) return 'Cricket';
  if (tags.includes('esports') || e?.category === 'esports') return 'Esports';
  if (tags.includes('basketball')) return 'Basketball';
  if (tags.includes('hockey')) return 'Hockey';
  return 'Soccer';
}

const clean = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
const sameSide = (a: string, b: string) => { const x = clean(a), y = clean(b); return !!x && !!y && (x === y || x.includes(y) || y.includes(x)); };

/** "UFC 334: Josh Hokit vs. Ciryl Gane (Heavyweight)" → ["Josh Hokit", "Ciryl Gane"]. */
function sidesOf(title: string): [string, string] | null {
  // Esports titles end "(BO3) - BLAST Slam Last Chance Qualifier": the format and event go.
  const t = title.replace(/^[^:]{2,40}:\s+/, '').replace(/\s*\(BO\d+\)(\s+-\s+.*)?$/i, '').replace(/\s*\([^)]*\)\s*$/, '');
  const m = t.split(/\s+vs\.?\s+/i);
  return m.length === 2 && m[0] && m[1] ? [m[0].trim(), m[1].trim()] : null;
}

function game(e: any): Game | null {
  const title = String(e?.metadata?.title ?? '');
  const sides = sidesOf(title);
  if (!sides) return null; // futures and props without two sides are not games
  const markets: Mkt[] = (Array.isArray(e.markets) ? e.markets : []).map((m: any) => mkt(m, String(e.eventId)));
  const ml = markets.filter((m) => m.type === 'moneyline');
  const leftM = ml.find((m) => sameSide(m.title, sides[0]));
  const rightM = ml.find((m) => sameSide(m.title, sides[1]));
  const draw = ml.find((m) => /^draw$/i.test(m.title));
  const winner = [leftM, draw, rightM].filter(Boolean) as Mkt[];
  const begin = Number(e.beginAt);
  const sport = sportOf(e);
  let left = leftM?.team ?? team(null, sides[0]), right = rightM?.team ?? team(null, sides[1]);
  // A player with no real flag shows no icon; if either side has none, neither does, so the two
  // rows of a game stay aligned. Every market's copy of the side follows.
  if (noFlag(left, sport) || noFlag(right, sport)) {
    left = bareTeam(left); right = bareTeam(right);
    for (const m of markets) if (m.team) m.team = bareTeam(m.team);
  }
  return {
    id: String(e.eventId),
    league: String(e.subcategory ?? ''),
    leagueName: sport === 'Esports' ? (title.match(/^([^:]{2,30}):/)?.[1] ?? String(e.metadata?.league ?? 'Esports'))
      : String(e.metadata?.league ?? e.subcategory ?? '').replace(/\s+20\d\d$/, ''),
    sport,
    title,
    left,
    right,
    beginAt: Number.isFinite(begin) && begin > 0 ? begin : null,
    live: !!e.isLive,
    active: e.isActive !== false,
    closeTime: e.metadata?.closeTime ?? null,
    volumeUsd: usd(e.volumeUsd) ?? 0,
    image: e.metadata?.imageUrl ?? null,
    winner,
    marketCount: markets.length,
    closeCondition: String(e.closeCondition ?? ''),
    slug: e.metadata?.slug ? String(e.metadata.slug) : null,
    stream: null,
  };
}

function score(s: any): Score {
  const raw: string | null = s?.score ?? null;
  // The raw score lists the sides in the order the game's title does ("Holy Cross vs. Brown" reads
  // "55-40" with Holy Cross on 55). Its homeTeam/awayTeam labels do not reliably match that order on
  // US games (checked against the venue's own prices on 2026-11-12), so they are not used to flip it.
  // Tennis comes as sets, "3-6, 0-1": each side gets its column of games.
  let left: string | null = null, right: string | null = null;
  // Tiebreaks come in brackets, "7-6(7-4)": the set score is what a fan reads, so the bracket goes.
  const sets = raw ? raw.replace(/\([^)]*\)/g, '').split(',').map((x) => x.trim().match(/^(\d+)\s*-\s*(\d+)$/)) : [];
  // Esports come as "kills|maps|format", "34-27|1-0|Bo3": maps decide the match, so maps are the score.
  const es = raw?.match(/^\s*\d+\s*-\s*\d+\s*\|\s*(\d+)\s*-\s*(\d+)\s*\|\s*Bo\d+\s*$/i);
  if (es) { left = es[1]; right = es[2]; }
  else if (raw && sets.length && sets.every(Boolean)) {
    left = sets.map((m) => m![1]).join(' ');
    right = sets.map((m) => m![2]).join(' ');
  }
  return {
    eventId: String(s.eventId), home: s?.homeTeam ?? null, away: s?.awayTeam ?? null,
    left, right, raw,
    period: s?.period || null, elapsed: s?.elapsed || null, status: s?.status || null,
    live: !!s?.live, ended: !!s?.ended, updatedAt: s?.updatedAt ?? null, finishedAt: s?.finishedTimestamp ?? null,
  };
}

function position(p: any): Position {
  const mm = p?.marketMetadata ?? {};
  const em = p?.eventMetadata ?? {};
  const contracts = p?.contractsDecimal != null ? Number(p.contractsDecimal) : p?.contractsMicro != null ? Number(p.contractsMicro) / 1e6 : Number(p?.contracts ?? 0);
  return {
    pubkey: String(p.pubkey), marketId: String(p.marketId), eventId: p.eventId ?? mm.eventId ?? null,
    isYes: !!p.isYes, contracts,
    costUsd: usd(p.totalCostUsd) ?? 0, valueUsd: usd(p.valueUsd), avgPrice: usd(p.avgPriceUsd), markPrice: usd(p.markPriceUsd), sellPrice: usd(p.sellPriceUsd),
    pnlUsd: usd(p.pnlUsd), feesUsd: usd(p.feesPaidUsd) ?? 0,
    payoutUsd: usd(p.payoutUsd) ?? contracts,
    claimable: !!p.claimable, claimed: !!p.claimed, claimedUsd: usd(p.claimedUsd) ?? 0,
    openedAt: Number(p.openedAt ?? 0), settlementDate: p.settlementDate ?? null,
    marketTitle: String(mm.title ?? ''), marketStatus: mm.status ?? null, marketResult: mm.result ?? null,
    eventTitle: em.title ?? null, category: em.category ?? null, closeTime: mm.closeTime ?? null,
  };
}

// ── reads ───────────────────────────────────────────────────────────────────────────────────────

async function eventsPage(q: string, category = 'sports'): Promise<any[]> {
  const j = await call<{ data?: any[] }>(`/events?category=${category}&includeMarkets=true&${q}`, {}, 25_000);
  return Array.isArray(j?.data) ? j.data : [];
}

/** Esports games live and next. Jupiter lists them under their own category; they change slowly
 *  enough to read once a minute, which keeps the board inside the request budget. */
function esportsEvents(): Promise<any[]> {
  return cached('esports-events', 60_000, async () => {
    const [live, soon] = await Promise.all([
      eventsPage('filter=live&start=0&end=30', 'esports'),
      eventsPage('filter=upcoming&sortBy=beginAt&sortDirection=asc&start=0&end=30', 'esports'),
    ]);
    return [...live, ...soon];
  });
}

// ── broadcasts ──────────────────────────────────────────────────────────────────────────────────
// Esports matches are broadcast free by their organisers, and Polymarket names the channel each
// market settles from as its resolution source (twitch.tv/BLASTDota, kick.com/cct_cs6). Those are
// shown through each platform's own embed player. Traditional sports have no free broadcast to
// embed, so they get none: their rights belong to broadcasters.

/** "https://www.twitch.tv/BLASTDota" → a stream; a results site like hltv.org → null. */
export function streamFrom(url: unknown): Stream | null {
  if (typeof url !== 'string') return null;
  let u: URL;
  try { u = new URL(url.trim()); } catch { return null; }
  const host = u.hostname.replace(/^www\.|^m\./, '');
  const first = u.pathname.split('/').filter(Boolean)[0] ?? '';
  const ok = /^[A-Za-z0-9_]{2,30}$/.test(first);
  if (host === 'twitch.tv' && ok && !['videos', 'directory', 'p'].includes(first.toLowerCase())) return { kind: 'twitch', channel: first, url: `https://www.twitch.tv/${first}` };
  if (host === 'kick.com' && ok) return { kind: 'kick', channel: first, url: `https://kick.com/${first}` };
  if (host === 'youtube.com' && u.pathname === '/watch' && /^[\w-]{11}$/.test(u.searchParams.get('v') ?? '')) {
    const v = u.searchParams.get('v')!;
    return { kind: 'youtube', channel: v, url: `https://www.youtube.com/watch?v=${v}` };
  }
  if (host === 'youtu.be' && /^[\w-]{11}$/.test(first)) return { kind: 'youtube', channel: first, url: `https://www.youtube.com/watch?v=${first}` };
  return null;
}

const streamCache = new Map<string, { at: number; s: Stream | null }>();
/** Broadcasts by Polymarket slug, read in one batch from Polymarket's public event API and kept
 *  for ten minutes. A failure here only means no stream is shown; it never fails the page. */
async function streamsFor(slugs: string[]): Promise<Map<string, Stream | null>> {
  const out = new Map<string, Stream | null>();
  const need: string[] = [];
  for (const sl of new Set(slugs)) {
    const hit = streamCache.get(sl);
    if (hit && Date.now() - hit.at < 600_000) out.set(sl, hit.s); else need.push(sl);
  }
  for (let i = 0; i < need.length; i += 40) {
    const batch = need.slice(i, i + 40);
    try {
      const q = batch.map((sl) => `slug=${encodeURIComponent(sl)}`).join('&');
      const r = await fetch(`https://gamma-api.polymarket.com/events?${q}&limit=${batch.length}`, { signal: AbortSignal.timeout(6000), cache: 'no-store' });
      if (!r.ok) continue;
      const rows = (await r.json()) as any[];
      const got = new Map<string, Stream | null>((Array.isArray(rows) ? rows : []).map((x) => [String(x?.slug), streamFrom(x?.resolutionSource)]));
      for (const sl of batch) { const st = got.get(sl) ?? null; streamCache.set(sl, { at: Date.now(), s: st }); out.set(sl, st); }
    } catch { /* no broadcast this time */ }
  }
  return out;
}

async function withStreams(games: Game[]): Promise<Game[]> {
  const slugs = games.filter((g) => g.sport === 'Esports' && g.slug).map((g) => g.slug!);
  if (!slugs.length) return games;
  const map = await streamsFor(slugs);
  return games.map((g) => (g.sport === 'Esports' && g.slug ? { ...g, stream: map.get(g.slug) ?? null } : g));
}

/** A game somebody is actually pricing: at least one side between 2¢ and 98¢. Lower-league games
 *  often list at 99¢ on every side with nobody offering, which is noise on a fan's board. */
function priced(g: Game): boolean {
  const ps = g.winner.map((m) => m.price.buyYes).filter((x): x is number => x != null);
  if (!ps.some((x) => x > 0.02 && x < 0.98)) return false;
  // Before kick-off, a side at 97¢ or more means an empty book on that side, not a real price.
  if (!g.live && ps.some((x) => x >= 0.97)) return false;
  return true;
}

/** Games being played now and the ones starting next, trimmed to what the board draws. */
// Some leagues (college football above all) arrive from Jupiter without team crests. Polymarket's
// public team list, where the other sports' crests come from, has them by school name: read a
// league's list once a day, and never hold a screen up for it (letters show until it lands).
type Crest = { logo: string; color: string | null; abbr: string | null };
function crests(league: string): Promise<Map<string, Crest>> {
  return cached(`crests:${league}`, 86_400_000, async () => {
    const pages = await Promise.all([0, 100, 200, 300, 400, 500, 600, 700].map(async (off) => {
      const r = await fetch(`https://gamma-api.polymarket.com/teams?league=${league}&limit=100&offset=${off}`, { signal: AbortSignal.timeout(8000) });
      if (!r.ok) throw new Error(`teams ${r.status}`);
      return (await r.json()) as any[];
    }));
    const map = new Map<string, Crest>();
    for (const t of pages.flat()) {
      if (!t?.logo || !t?.alias) continue;
      const c = { logo: String(t.logo), color: /^#[0-9a-f]{6}$/i.test(t.color ?? '') ? t.color : null, abbr: t.abbreviation ? String(t.abbreviation).toUpperCase() : null };
      for (const k of [String(t.alias), `${t.alias} ${t.name ?? ''}`]) if (!map.has(k.trim().toLowerCase())) map.set(k.trim().toLowerCase(), c);
    }
    return map;
  });
}

// The big US leagues come with abbreviation tiles ("ORL" on blue) instead of logos, in Jupiter's
// data and in Polymarket's team list alike. ESPN's public logo server has the real ones, keyed by
// ESPN's own team codes; matched here by nickname, resized to 128 px.
const ESPN: Record<string, Record<string, string>> = {
  nba: {
    hawks: 'atl', celtics: 'bos', nets: 'bkn', hornets: 'cha', bulls: 'chi', cavaliers: 'cle', mavericks: 'dal', nuggets: 'den', pistons: 'det', warriors: 'gs',
    rockets: 'hou', pacers: 'ind', clippers: 'lac', lakers: 'lal', grizzlies: 'mem', heat: 'mia', bucks: 'mil', timberwolves: 'min', pelicans: 'no', knicks: 'ny',
    thunder: 'okc', magic: 'orl', '76ers': 'phi', suns: 'phx', 'trail blazers': 'por', blazers: 'por', kings: 'sac', spurs: 'sa', raptors: 'tor', jazz: 'utah', wizards: 'wsh',
  },
  nfl: {
    cardinals: 'ari', falcons: 'atl', ravens: 'bal', bills: 'buf', panthers: 'car', bears: 'chi', bengals: 'cin', browns: 'cle', cowboys: 'dal', broncos: 'den',
    lions: 'det', packers: 'gb', texans: 'hou', colts: 'ind', jaguars: 'jax', chiefs: 'kc', raiders: 'lv', chargers: 'lac', rams: 'lar', dolphins: 'mia',
    vikings: 'min', patriots: 'ne', saints: 'no', giants: 'nyg', jets: 'nyj', eagles: 'phi', steelers: 'pit', '49ers': 'sf', seahawks: 'sea', buccaneers: 'tb', titans: 'ten', commanders: 'wsh',
  },
  nhl: {
    ducks: 'ana', bruins: 'bos', sabres: 'buf', flames: 'cgy', hurricanes: 'car', blackhawks: 'chi', avalanche: 'col', 'blue jackets': 'cbj', stars: 'dal', 'red wings': 'det',
    oilers: 'edm', panthers: 'fla', kings: 'la', wild: 'min', canadiens: 'mtl', predators: 'nsh', devils: 'nj', islanders: 'nyi', rangers: 'nyr', senators: 'ott',
    flyers: 'phi', penguins: 'pit', sharks: 'sj', kraken: 'sea', blues: 'stl', lightning: 'tb', 'maple leafs': 'tor', mammoth: 'utah', 'hockey club': 'utah', canucks: 'van', 'golden knights': 'vgk', capitals: 'wsh', jets: 'wpg',
  },
};
const isTile = (u: string | null) => !u || /Team(\+|%20| )Logos/i.test(u);
function espnLogo(league: string, name: string): string | null {
  const m = ESPN[league.toLowerCase()];
  if (!m) return null;
  const n = name.toLowerCase().trim();
  const key = Object.keys(m).sort((a, b) => b.length - a.length).find((k) => n === k || n.endsWith(` ${k}`));
  return key ? `https://a.espncdn.com/combiner/i?img=/i/teamlogos/${league.toLowerCase()}/500/${m[key]}.png&h=128&w=128` : null;
}

async function withCrests(games: Game[]): Promise<Game[]> {
  const lacks = (t: Team) => !t.logo && !t.bare;
  const leagues = [...new Set(games.filter((g) => lacks(g.left) || lacks(g.right)).map((g) => g.league.toLowerCase()))].filter((l) => /^[a-z0-9]{2,10}$/.test(l) && !ESPN[l]);
  if (!leagues.length) return withPro(games);
  const late = new Promise<null>((r) => setTimeout(() => r(null), 2500));
  const maps = new Map<string, Map<string, Crest>>();
  await Promise.all(leagues.map(async (l) => { const m = await Promise.race([crests(l).catch(() => null), late]); if (m) maps.set(l, m); }));
  if (!maps.size) return withPro(games);
  const fill = (t: Team, m?: Map<string, Crest>): Team => {
    const c = lacks(t) && m ? m.get(t.name.toLowerCase()) : undefined;
    return c ? { ...t, logo: c.logo, color: t.color ?? c.color, abbr: t.abbr ?? c.abbr } : t;
  };
  return withPro(games.map((g) => { const m = maps.get(g.league.toLowerCase()); return m ? { ...g, left: fill(g.left, m), right: fill(g.right, m) } : g; }));
}

function withPro(games: Game[]): Game[] {
  const pro = (t: Team, league: string): Team => { if (!isTile(t.logo)) return t; const u = espnLogo(league, t.name); return u ? { ...t, logo: u } : t; };
  return games.map((g) => (ESPN[g.league.toLowerCase()] ? { ...g, left: pro(g.left, g.league), right: pro(g.right, g.league) } : g));
}

export function boardGames(): Promise<Game[]> {
  return cached('board', 20_000, async () => {
    const [live, soon, esports] = await Promise.all([
      eventsPage('filter=live&start=0&end=60'),
      eventsPage('filter=upcoming&sortBy=beginAt&sortDirection=asc&start=0&end=60'),
      esportsEvents().catch(() => [] as any[]),
    ]);
    const seen = new Set<string>();
    const out: Game[] = [];
    for (const e of [...live, ...soon, ...esports]) {
      if (!e?.eventId || seen.has(e.eventId)) continue;
      seen.add(e.eventId);
      const g = game(e);
      if (g && g.sport !== 'Table tennis' && priced(g)) out.push({ ...g, winner: g.winner.map((m) => ({ ...m, rules: '' })) });
    }
    return withStreams(await withCrests(out));
  });
}

/** Live scores for up to 100 games per call, oriented to each game's left and right side. */
// The last score seen for each game. A busy venue answers with nothing, and a lagging replica can
// answer with an older score; neither should flip a hero to "Score unavailable" or 1:0 back to 0:0.
const lastScore = new Map<string, Score>();
const scoreTime = (s: Score) => { const t = Date.parse(String(s.updatedAt ?? '')); return Number.isFinite(t) ? t : 0; };

export async function scoresFor(games: Game[]): Promise<Record<string, Score>> {
  const ids = [...new Set(games.map((g) => g.id))].sort();
  const out: Record<string, Score> = {};
  for (let i = 0; i < ids.length; i += 100) {
    const chunk = ids.slice(i, i + 100);
    const rows = await cached(`scores:${chunk.join(',')}`, 8_000, async () => {
      const j = await call<{ data?: any[] }>(`/events/scores?eventIds=${encodeURIComponent(chunk.join(','))}`);
      return Array.isArray(j?.data) ? j.data : [];
    }).catch(() => [] as any[]);
    for (const s of rows) if (s?.eventId) out[s.eventId] = score(s);
  }
  for (const id of ids) {
    const fresh = out[id];
    const last = lastScore.get(id);
    // A reply without numbers ("Hawai'i —") counts as no reply when a real score is known.
    const now = fresh && (fresh.left != null || fresh.right != null || !last || last.left == null) ? fresh : undefined;
    if (now && (!last || scoreTime(now) >= scoreTime(last))) lastScore.set(id, now);
    else if (last && Date.now() - scoreTime(last) < 3 * 3_600_000) out[id] = last;
  }
  if (lastScore.size > 1500) for (const [k, v] of lastScore) if (Date.now() - scoreTime(v) > 6 * 3_600_000) lastScore.delete(k);
  return out;
}

export async function board(): Promise<Board> {
  const games = await boardGames();
  const now = Date.now() / 1000;
  // Scores matter for games underway or about to start.
  const scored = games.filter((g) => g.live || (g.beginAt != null && g.beginAt - now < 1800));
  return { games, scores: await scoresFor(scored), now: Date.now() };
}

function eventRaw(id: string): Promise<any> {
  return cached(`event:${id}`, 10_000, () => call<any>(`/events/${encodeURIComponent(id)}?includeMarkets=true&includeAllMarkets=true`, {}, 20_000));
}

export async function eventView(id: string): Promise<EventView> {
  const e = await eventRaw(id);
  const g = game(e);
  if (!g) throw new VenueError('That is not a game with two sides.', 'not_a_game', 404);
  const markets: Mkt[] = (Array.isArray(e.markets) ? e.markets : []).map((m: any) => mkt(m, g.id));
  // A game whose players show no icon shows none on its markets either.
  if (g.left.bare) for (const m of markets) if (m.team) m.team = bareTeam(m.team);
  const [scores, [withS]] = await Promise.all([scoresFor([g]), withCrests([g]).then(withStreams)]);
  return { game: withS, markets, score: scores[g.id] ?? null, now: Date.now() };
}

// ── on your games ───────────────────────────────────────────────────────────────────────────────

/** The kinds of market a fan reads first, in that order. Winner markets are left out on purpose. */
const FY_ORDER = [
  'spreads', 'totals', 'both_teams_to_score', 'soccer_first_to_score', 'soccer_halftime_result', 'first_half_totals',
  'soccer_team_totals', 'tennis_set_winner', 'tennis_set_totals', 'total_corners', 'soccer_second_half_result',
];
const fyRank = (t: string | null) => { const i = FY_ORDER.indexOf(t ?? ''); return i < 0 ? 50 : i; };

/** A market someone is actually pricing: between 4¢ and 96¢, open, and not one the person holds. */
function tradable(m: Mkt, held: Set<string>): boolean {
  const p = m.price.buyYes;
  return m.status === 'open' && !held.has(m.id) && m.type !== 'moneyline' && p != null && p > 0.04 && p < 0.96;
}

/** "POLY-6642715-1" → "POLY-6642715" (the two sides of one line). An id with no side suffix, such
 *  as a three-way half-time market "POLY-6896287", is its own base. */
const baseId = (id: string) => id.match(/^(.+-\d+)-\d{1,2}$/)?.[1] ?? id;
const lean = (m: Mkt): Mkt => ({ ...m, rules: '' });

/** Up to `n` lines on one game: per kind, the line closest to even (the main line the venue quotes
 *  most tightly), then kinds in the order a fan reads them. Each comes with its other side when the
 *  venue lists that side as a separate market. A line the person holds either side of is skipped. */
export function mainLines(markets: Mkt[], held: Set<string>, n = 3): Line[] {
  const byBase = new Map<string, Mkt[]>();
  for (const m of markets) { const k = baseId(m.id); if (!byBase.has(k)) byBase.set(k, []); byBase.get(k)!.push(m); }
  const best = new Map<string, Mkt>();
  for (const m of markets) {
    if (!tradable(m, held) || (byBase.get(baseId(m.id)) ?? []).some((x) => held.has(x.id))) continue;
    const k = m.type ?? 'other';
    const cur = best.get(k);
    if (!cur || Math.abs(m.price.buyYes! - 0.5) < Math.abs(cur.price.buyYes! - 0.5)) best.set(k, m);
  }
  return [...best.values()]
    .sort((a, b) => fyRank(a.type) - fyRank(b.type))
    .slice(0, n)
    .map((a) => {
      const other = (byBase.get(baseId(a.id)) ?? []).find((x) => x.id !== a.id && x.status === 'open') ?? null;
      // Read left to right the way the game is titled: the side named first in the market list first.
      const [x, y] = other && other.id < a.id ? [other, a] : [a, other];
      return { a: lean(x!), b: y ? lean(y) : null };
    });
}

const teamKey = (t: Team) => clean(t.name);

/** Markets on the games a person holds or follows, and the next games their teams play.
 *  Event reads share a 30-second cache, so a board full of fans costs a few venue calls a minute. */
export function forYou(ids: { id: string; reason: 'held' | 'followed' }[], held: Set<string>): Promise<ForYou> {
  return forYouFrom(ids, held, boardGames);
}

async function forYouFrom(ids: { id: string; reason: 'held' | 'followed' }[], held: Set<string>, lookup: () => Promise<Game[]>): Promise<ForYou> {
  const picked = ids.slice(0, 6);
  const rows = await Promise.allSettled(picked.map(async ({ id, reason }): Promise<ForYouGame | null> => {
    const e = await cached(`fy:${id}`, 30_000, () => eventRaw(id));
    const g = game(e);
    if (!g) return null;
    const markets: Mkt[] = (Array.isArray(e.markets) ? (e.markets as unknown[]) : []).map((m) => mkt(m, g.id));
    return { game: { ...g, winner: g.winner.map(lean) }, score: null, lines: mainLines(markets, held), marketCount: markets.length, reason };
  }));
  const games = rows.flatMap((r) => (r.status === 'fulfilled' && r.value ? [r.value] : []));
  const scores = await scoresFor(games.map((x) => x.game)).catch(() => ({} as Record<string, Score>));
  for (const x of games) x.score = scores[x.game.id] ?? null;

  // Their teams' next games: anything on the board, not yet started, with one of the same sides.
  const teams = new Set(games.flatMap((x) => [teamKey(x.game.left), teamKey(x.game.right)]));
  const have = new Set(picked.map((x) => x.id));
  const now = Date.now() / 1000;
  const next = (await lookup().catch(() => [] as Game[]))
    .filter((g) => !have.has(g.id) && !g.live && (g.beginAt ?? 0) > now && (teams.has(teamKey(g.left)) || teams.has(teamKey(g.right))))
    .sort((a, b) => (a.beginAt ?? 0) - (b.beginAt ?? 0))
    .slice(0, 4);
  return { games, next, now: Date.now() };
}

/** A wallet's positions, and a light copy of each game they sit on built from the same reply. */
interface Holdings { positions: Position[]; games: Game[] }

function holdings(owner: string): Promise<Holdings> {
  return cached(`hold:${owner}`, 8_000, async () => {
    const raw: any[] = [];
    for (let start = 0; start < 400; start += 100) {
      const j = await call<{ data?: any[]; pagination?: { hasNext?: boolean } }>(`/positions?ownerPubkey=${owner}&start=${start}&end=${start + 100}`);
      raw.push(...(j?.data ?? []));
      if (!j?.pagination?.hasNext) break;
    }
    const lite = new Map<string, Game>();
    for (const p of raw) { const g = liteGame(p, lite.get(String(p?.eventId ?? ''))); if (g) lite.set(g.id, g); }
    return { positions: raw.map(position), games: [...lite.values()] };
  });
}

async function allPositions(owner: string): Promise<Position[]> {
  return (await holdings(owner)).positions;
}

/** A game drawn from what a position says about it (title, start, live flag, the side's crest), so
 *  a settled bet needs no read of its own. No prices: those matter only while a game is open, and an
 *  open game is read in full. Each position fills in its own side's crest. */
function liteGame(p: any, prev?: Game): Game | null {
  const em = p?.eventMetadata, mm = p?.marketMetadata;
  if (!em?.eventId) return null;
  const g = prev ?? game({
    eventId: em.eventId, beginAt: em.beginAt, isLive: em.isLive, isActive: em.isActive, closeCondition: em.closeCondition,
    category: em.category, subcategory: em.subcategory, tags: em.tags,
    metadata: { title: em.title, imageUrl: em.imageUrl, closeTime: em.closeTime, league: em.league }, markets: [],
  });
  if (!g) return null;
  const t = mm?.sportsMarketType === 'moneyline' && mm?.team?.name ? team(mm.team, String(mm.team.name)) : null;
  if (!t || g.left.bare) return g;
  if (!g.left.logo && sameSide(t.name, g.left.name)) return { ...g, left: { ...g.left, logo: t.logo, color: t.color, abbr: t.abbr } };
  if (!g.right.logo && sameSide(t.name, g.right.name)) return { ...g, right: { ...g.right, logo: t.logo, color: t.color, abbr: t.abbr } };
  return g;
}

/** A wallet's sports positions with the games they sit on and those games' live scores. */
export async function book(owner: string): Promise<Book> {
  return bookFrom(owner, await allPositions(owner), boardGames);
}

/** A book from positions already read. Each game comes from `lookup` first. Otherwise a game with a
 *  bet still in play is read in full (its prices matter), and a settled one uses its light copy from
 *  `lite` when there is one. */
async function bookFrom(owner: string, all: Position[], lookup: () => Promise<Game[]>, lite: Game[] = []): Promise<Book> {
  const positions = all.filter((p) => p.eventId && (p.category === 'sports' || p.category == null || p.category === 'esports'));
  const ids = [...new Set(positions.map((p) => p.eventId!))];
  const fromBoard = new Map((await lookup().catch(() => [] as Game[])).map((g) => [g.id, g]));
  // A game's sides and markets change slowly next to its score and prices (both read fresh on every
  // call), so each game not in `lookup` is kept for ninety seconds and read six at a time: a wallet
  // with forty past games costs seven rounds once, then nothing until they expire.
  const light = new Map(lite.map((g) => [g.id, g]));
  const inPlay = new Set(all.filter((p) => p.contracts > 0 && p.marketStatus === 'open' && p.eventId).map((p) => p.eventId!));
  const found = new Map<string, Game>();
  for (const id of ids) if (!fromBoard.has(id) && !inPlay.has(id) && light.has(id)) found.set(id, light.get(id)!);
  const missing = ids.slice(0, 40).filter((id) => !fromBoard.has(id) && !found.has(id));
  for (let i = 0; i < missing.length; i += 6) {
    await Promise.all(missing.slice(i, i + 6).map(async (id) => {
      try { const g = await cached(`bookgame:${id}`, 90_000, async () => game(await eventRaw(id))); if (g) found.set(id, g); } catch { if (light.has(id)) found.set(id, light.get(id)!); }
    }));
  }
  const games = ids.slice(0, 40).flatMap((id) => { const g = fromBoard.get(id) ?? found.get(id); return g ? [g] : []; });
  const gameIds = new Set(games.map((g) => g.id));
  // Everything else still open (questions outside sports, or a game that would not load) is listed plainly.
  const others = all.filter((p) => !(p.eventId && gameIds.has(p.eventId)) && !p.claimed && p.contracts > 0 && !p.marketResult);
  return { owner, positions: positions.filter((p) => gameIds.has(p.eventId!)), games, scores: await scoresFor(games), now: Date.now(), others };
}

/** A public wallet with open bets on games right now, for "See someone's live bets". Read only.
 *  Candidates, best first: wallets in the latest public fills on board games (most games first),
 *  then this week's top bettors by volume (they nearly always have something open). The first with
 *  an open bet wins; the last one found is kept for a day, so the button always has a book to show
 *  even when the feed is quiet or Jupiter is busy. */
/** The last wallet found with open bets (kept a day), for an instant answer. */
export const lastLiveBook = () => sharedGet<string>('livebook:last');

export function liveBookWallet(): Promise<string | null> {
  return cached('livebook', 120_000, async () => {
    const candidates: string[] = [];
    try {
      // The rolling tape behind the live bets feed (it keeps fills past the feed's last twenty).
      const tape = await readTape();
      const games = new Set((await boardGames()).map((g) => g.id));
      const per = new Map<string, Set<string>>();
      for (const t of tape) {
        if (!t.isBuy || !(games.has(t.eventId) || sidesOf(t.eventTitle.replace(/^[^:]{2,40}:\s+/, '')))) continue;
        if (!per.has(t.owner)) per.set(t.owner, new Set());
        per.get(t.owner)!.add(t.eventId);
      }
      const ranked = [...per.entries()].sort((a, b) => b[1].size - a[1].size).map(([o]) => o).slice(0, 8);
      candidates.push(...ranked);
    } catch { /* the feed is optional here */ }
    try { candidates.push(...(await leaders('weekly', 'volume')).leaders.slice(0, 6).map((l) => l.owner)); } catch { /* optional too */ }
    // One positions call per candidate (the full book loads only for the wallet that is shown).
    // Best: a bet still in play on a game on the board, so the book opens on live scores.
    const onBoard = new Set((await boardGames().catch(() => [] as Game[])).map((g) => g.id));
    const sportsOpen: string[] = [];
    for (const owner of [...new Set(candidates)].slice(0, 12)) {
      try {
        const open = (await allPositions(owner)).filter((p) => p.contracts > 0 && !p.claimable && !p.claimed && !p.marketResult && p.eventId);
        const games = open.filter((p) => onBoard.has(p.eventId!) || p.category === 'sports' || p.category === 'esports');
        if (games.some((p) => onBoard.has(p.eventId!))) { sharedSet('livebook:last', owner, 86_400); return owner; }
        if (games.length) sportsOpen.push(owner);
      } catch { /* could not check (usually a busy venue): only verified books are shown */ }
    }
    // Nobody on a board game: take the first whose book actually shows a game (bets on games further
    // out than the board still load; season-long picks do not count).
    for (const owner of sportsOpen.slice(0, 3)) {
      try {
        const b = await book(owner);
        if (b.games.length && b.positions.some((p) => p.contracts > 0 && !p.claimable && !p.claimed && !p.marketResult)) { sharedSet('livebook:last', owner, 86_400); return owner; }
      } catch { /* next */ }
    }
    return (await sharedGet<string>('livebook:last')) ?? null;
  });
}

export async function tradingActive(): Promise<boolean> {
  return cached('trading', 15_000, async () => (await call<{ trading_active?: boolean }>('/trading-status'))?.trading_active === true);
}

// ── transactions (unsigned) ─────────────────────────────────────────────────────────────────────

/** Asks the cluster to run the unsigned transaction as if signed, so a doomed order never reaches the wallet. */
async function simulate(txBase64: string): Promise<Quote['simulation']> {
  try {
    const r = await fetch(RPC_URL, {
      method: 'POST', headers: { 'content-type': 'application/json' }, cache: 'no-store', signal: AbortSignal.timeout(10_000),
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'simulateTransaction', params: [txBase64, { encoding: 'base64', sigVerify: false, replaceRecentBlockhash: true, commitment: 'processed' }] }),
    });
    const j = await r.json();
    if (j?.error) return { ok: false, error: String(j.error.message ?? 'simulation failed'), units: null };
    const v = j?.result?.value;
    if (!v) return null;
    const logs: string[] = Array.isArray(v.logs) ? v.logs : [];
    const why = v.err ? (logs.find((l) => /insufficient|Error|failed/i.test(l)) ?? JSON.stringify(v.err)) : null;
    return { ok: !v.err, error: why, units: v.unitsConsumed ?? null };
  } catch {
    return null; // the RPC did not answer; the quote stands, the wallet will simulate too
  }
}

function quote(j: any, sim: Quote['simulation']): Quote {
  if (!j?.transaction) throw new VenueError(j?.message ?? 'Jupiter Predict could not build that order.', String(j?.code ?? 'build_failed'), 400);
  const o = j.order ?? {};
  const contracts = o.contractsDecimal != null ? Number(o.contractsDecimal) : o.contractsMicro != null ? Number(o.contractsMicro) / 1e6 : o.contracts != null ? Number(o.contracts) : null;
  return {
    transaction: j.transaction, context: j.execution?.context ?? null,
    orderPubkey: o.orderPubkey ?? null, positionPubkey: o.positionPubkey ?? null,
    contracts, costUsd: usd(o.orderCostUsd), feeUsd: usd(o.estimatedTotalFeeUsd), payoutUsd: usd(o.payoutUsd),
    maxPrice: usd(o.maxBuyPriceUsd), minPrice: usd(o.minSellPriceUsd), slippageBps: o.slippageBps ?? o.maxSlippageBps ?? null,
    simulation: sim, builtAt: Date.now(),
  };
}

export async function quoteBuy(owner: string, marketId: string, isYes: boolean, amountUsd: number): Promise<Quote> {
  const j = await call<any>('/orders', {
    method: 'POST',
    body: JSON.stringify({ ownerPubkey: owner, marketId, isYes, isBuy: true, depositAmount: String(Math.round(amountUsd * 1e6)), depositMint: USDC_MINT }),
  }, 25_000);
  return quote(j, j?.transaction ? await simulate(j.transaction) : null);
}

export async function quoteSell(owner: string, positionPubkey: string): Promise<Quote> {
  const j = await call<any>(`/positions/${encodeURIComponent(positionPubkey)}`, { method: 'DELETE', body: JSON.stringify({ ownerPubkey: owner }) }, 25_000);
  return quote(j, j?.transaction ? await simulate(j.transaction) : null);
}

export async function buildClaim(owner: string, positionPubkey: string): Promise<{ transaction: string; payoutUsd: number | null }> {
  const j = await call<any>(`/positions/${encodeURIComponent(positionPubkey)}/claim`, { method: 'POST', body: JSON.stringify({ ownerPubkey: owner }) }, 25_000);
  if (!j?.transaction) throw new VenueError('Jupiter Predict could not build that claim.', 'claim_failed', 400);
  return { transaction: j.transaction, payoutUsd: usd(j?.position?.payoutUsd) };
}

export async function execute(signedTransaction: string, context: unknown): Promise<{ signature: string }> {
  const j = await call<any>('/execute', { method: 'POST', body: JSON.stringify({ signedTransaction, context }) }, 45_000);
  if (j?.status !== 'Success' || j?.error || !j?.signature) throw new VenueError(typeof j?.error === 'string' ? j.error : 'The order did not go through. Nothing was spent.', 'execute_failed', 400);
  return { signature: j.signature };
}

/** A signed claim goes straight to the cluster (claims have no execute step on the venue). */
export async function send(signedTransaction: string): Promise<{ signature: string }> {
  const r = await fetch(RPC_URL, {
    method: 'POST', headers: { 'content-type': 'application/json' }, cache: 'no-store', signal: AbortSignal.timeout(20_000),
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'sendTransaction', params: [signedTransaction, { encoding: 'base64', preflightCommitment: 'confirmed', maxRetries: 3 }] }),
  }).catch(() => null);
  const j = await r?.json().catch(() => null);
  if (!j?.result) throw new VenueError(j?.error?.message ?? 'The claim could not be sent. Nothing changed.', 'send_failed', 400);
  return { signature: j.result };
}

export async function orderStatus(orderPubkey: string): Promise<{ status: string | null; event: string | null }> {
  try {
    const j = await call<any>(`/orders/status/${encodeURIComponent(orderPubkey)}`);
    return { status: j?.status ?? null, event: j?.latestEventType ?? null };
  } catch { return { status: null, event: null }; }
}


// ── the crowd: Jupiter's public trade feed ─────────────────────────────────────────────────────
//
// GET /trades returns only the latest twenty fills across every market (about ten minutes of
// activity), with no filter by game. So this server keeps what it has seen: every read merges the
// new fills into a tape held in memory for six hours, and a game's crowd is that tape filtered to
// the game. The tape starts empty when the server starts, which `since` reports honestly.

const TAPE_MS = 6 * 3600_000;
const tape = new Map<string, Trade>();
const tapeSince = Date.now();

function trade(t: any): Trade | null {
  if (!t?.id || !t?.eventId || !t?.ownerPubkey) return null;
  const isYes = t.side !== 'no';
  const opts: any[] = Array.isArray(t.marketOptions) ? t.marketOptions : [];
  const opt = opts.find((o) => o?.buyYes === isYes)?.label as string | undefined;
  const mt = String(t.marketTitle ?? '');
  // "Yes"/"No" options name the answer, not the side: "Yes · Marine Le Pen" reads as the market title.
  const pick = opt && !/^(yes|no)$/i.test(opt) ? opt : isYes ? mt : /^draw$/i.test(mt) ? 'No draw' : `Not ${mt}`;
  return {
    id: String(t.id), owner: String(t.ownerPubkey), eventId: String(t.eventId), marketId: String(t.marketId ?? ''),
    pick: pick.replace(/^O\s+(?=\d)/, 'Over ').replace(/^U\s+(?=\d)/, 'Under '), isYes, isBuy: t.action !== 'sell',
    amountUsd: usd(t.amountUsd) ?? 0, price: px(t.priceUsd), at: Number(t.timestamp ?? 0),
    marketTitle: mt, eventTitle: String(t.eventTitle ?? ''),
  };
}

async function readTape(): Promise<Trade[]> {
  await cached('tape', 10_000, async () => {
    const j = await call<{ data?: any[] }>('/trades');
    for (const raw of j?.data ?? []) { const t = trade(raw); if (t) tape.set(t.id, t); }
    const cut = Date.now() / 1000 - TAPE_MS / 1000;
    for (const [k, t] of tape) if (t.at < cut) tape.delete(k);
    return true;
  }).catch(() => false);
  return [...tape.values()].sort((a, b) => b.at - a.at);
}

/** Fills on sports games (titles with two sides), newest first; one game's fills when `eventId` is set. */
export async function crowd(eventId?: string | null): Promise<Crowd> {
  const all = await readTape();
  const trades = all.filter((t) => (eventId ? t.eventId === eventId : !!sidesOf(t.eventTitle.replace(/^[^:]{2,40}:\s+/, ''))) && t.amountUsd > 0);
  return { trades: trades.slice(0, eventId ? 120 : 60), since: tapeSince, now: Date.now() };
}

// ── records: profile, history, P&L ──────────────────────────────────────────────────────────────

function profile(p: any): Profile {
  const n = (v: unknown) => Number(v ?? 0) || 0;
  return {
    owner: String(p.ownerPubkey), realizedPnlUsd: usd(p.realizedPnlUsd) ?? 0, volumeUsd: usd(p.totalVolumeUsd) ?? 0,
    predictions: n(p.predictionsCount), correct: n(p.correctPredictions), wrong: n(p.wrongPredictions), trades: n(p.trades),
    activeContracts: p.totalActiveContractsDecimal != null ? Number(p.totalActiveContractsDecimal) : n(p.totalActiveContracts),
    positionsValueUsd: usd(p.totalPositionsValueUsd) ?? 0,
  };
}

const KIND: Record<string, ActivityKind> = { order_created: 'placed', order_failed: 'refunded', order_closed: 'refunded', payout_claimed: 'collected', position_lost: 'lost' };

function activity(e: any): Activity | null {
  const type = String(e?.eventType ?? '');
  const kind: ActivityKind | undefined = type === 'order_filled' ? (e.isBuy ? 'filled' : 'sold') : KIND[type];
  if (!kind) return null;
  const mm = e.marketMetadata ?? {}, em = e.eventMetadata ?? {};
  const dec = (d: unknown, m: unknown) => (d != null ? Number(d) : m != null ? Number(m) / 1e6 : 0);
  const contracts = kind === 'collected' || kind === 'lost' ? dec(e.contractsSettledDecimal, e.contractsSettledMicro)
    : kind === 'filled' || kind === 'sold' ? dec(e.filledContractsDecimal, e.filledContractsMicro) : dec(e.contractsDecimal, e.contractsMicro);
  return {
    id: String(e.id), kind, at: Number(e.timestamp ?? 0), signature: e.signature || null,
    marketId: String(e.marketId ?? ''), eventId: e.eventId ?? mm.eventId ?? null, positionPubkey: e.positionPubkey || null,
    isYes: !!e.isYes, contracts,
    price: px(e.avgFillPriceUsd) ?? px(e.maxBuyPriceUsd) ?? px(e.minSellPriceUsd),
    costUsd: usd(e.totalCostUsd) ?? usd(e.depositAmountUsd) ?? 0, feeUsd: usd(e.feeUsd) ?? 0,
    proceedsUsd: usd(e.netProceedsUsd) ?? 0, payoutUsd: usd(e.payoutAmountUsd) ?? 0, pnlUsd: usd(e.realizedPnl),
    marketTitle: String(mm.title ?? ''), eventTitle: String(em.title ?? ''), category: em.category ?? null,
  };
}

/** One row per order, in its final state: a placed order that then filled or was refunded shows once. */
function tidy(rows: Activity[]): Activity[] {
  const done = new Set(rows.filter((r) => r.kind !== 'placed').map((r) => `${r.positionPubkey}:${r.marketId}`));
  const seenRefund = new Set<string>();
  return rows.filter((r) => {
    if (r.kind === 'placed') return !done.has(`${r.positionPubkey}:${r.marketId}`);
    if (r.kind === 'refunded') { const k = `${r.positionPubkey}:${r.at}`; if (seenRefund.has(k)) return false; seenRefund.add(k); }
    return true;
  });
}

async function historyPage(owner: string, start: number, n: number) {
  const j = await cached(`hist:${owner}:${start}:${n}`, 30_000, () => call<{ data?: any[]; pagination?: { total?: number; hasNext?: boolean } }>(`/history?ownerPubkey=${owner}&start=${start}&end=${start + n}`, {}, 20_000));
  return { rows: (j?.data ?? []).map(activity).filter((x): x is Activity => !!x), raw: j?.data ?? [], total: Number(j?.pagination?.total ?? 0), hasNext: !!j?.pagination?.hasNext };
}

// ── people you follow ───────────────────────────────────────────────────────────────────────────

const tidyGame = (t: string) => t.replace(/^[^:]{2,40}:\s+/, '').replace(/\s*\(BO\d+\)(\s+-\s+.*)?$/i, '').replace(/\s+vs\.?\s+/i, ' v ');

/** A wallet's buys as bets: fills on the same side of the same market within ten minutes are one bet. */
function betsFrom(owner: string, activity: Activity[]): FeedBet[] {
  const out: FeedBet[] = [];
  const fills = activity.filter((a) => a.kind === 'filled' && a.eventId && a.costUsd > 0).sort((a, b) => b.at - a.at);
  for (const a of fills) {
    const at = a.at < 1e12 ? a.at * 1000 : a.at;
    const last = out[out.length - 1];
    if (last && last.owner === owner && last.marketId === a.marketId && last.isYes === a.isYes && last.at - at < 10 * 60_000) {
      const contracts = last.costUsd / last.price + a.contracts;
      last.costUsd += a.costUsd;
      last.price = last.costUsd / contracts;
      continue;
    }
    out.push({
      id: `${owner}:${a.id}`, owner, at, eventId: a.eventId!, marketId: a.marketId, isYes: a.isYes,
      sports: ['sports', 'esports'].includes((a.category ?? 'sports').toLowerCase()),
      pick: a.isYes ? a.marketTitle : `Not ${a.marketTitle}`, game: tidyGame(a.eventTitle),
      costUsd: a.costUsd, price: a.price ?? (a.contracts > 0 ? a.costUsd / a.contracts : 0), now: null, open: true,
    });
  }
  return out;
}

/** The newest bets of up to 20 wallets, with what the same side costs now for the newest games. */
export async function peopleFeed(owners: string[]): Promise<PeopleFeed> {
  // One history read per wallet (not the profile too), kept 90 s, so following people costs little of
  // Jupiter's per-minute budget; a refused read falls back to that wallet's last good copy.
  const uniq = [...new Set(owners)].slice(0, 20);
  const recs = await Promise.all(uniq.map((o) =>
    cached(`hist60:${o}`, 90_000, () => historyPage(o, 0, 60)).then((h) => ({ owner: o, activity: tidy(h.rows) }), () => null)));
  const items = recs.flatMap((r) => (r ? betsFrom(r.owner, r.activity) : [])).sort((a, b) => b.at - a.at).slice(0, 40);
  // Prices for at most five games per read keeps this inside Jupiter's request budget.
  const events = [...new Set(items.map((b) => b.eventId))].slice(0, 5);
  const byId = new Map<string, Mkt>();
  await Promise.all(events.map(async (id) => {
    try { const e = await eventRaw(id); for (const m of Array.isArray(e?.markets) ? e.markets : []) { const x = mkt(m, id); byId.set(x.id, x); } } catch { /* price unknown */ }
  }));
  for (const b of items) {
    const m = byId.get(b.marketId);
    if (!m) continue;
    b.now = b.isYes ? m.price.buyYes : m.price.buyNo;
    b.open = m.status === 'open' && !m.result;
  }
  return { items, now: Date.now() };
}

/** Realized P&L over time. Jupiter documents /profiles/{owner}/pnl-history; it answered 404 to
 *  keyless calls on 2026-11-24, so when it does not answer, the same series is built from the
 *  wallet's history: every sale, collected win and lost bet carries its realized P&L. */
async function jupiterPnl(owner: string): Promise<PnlPoint[] | null> {
  try {
    const j = await call<any>(`/profiles/${owner}/pnl-history?interval=1w&count=26`, {}, 6_000);
    const h: any[] = Array.isArray(j?.history) ? j.history : [];
    const pts = h.map((x) => ({ at: Number(x.timestamp ?? x.time ?? x.at ?? 0), usd: usd(x.realizedPnlUsd ?? x.pnlUsd ?? x.pnl ?? x.value) ?? 0 })).filter((x) => x.at > 0);
    return pts.length >= 2 ? pts.sort((a, b) => a.at - b.at) : null;
  } catch { return null; }
}

/** Realized P&L from history: every sale, collected win and lost bet carries its realized P&L. */
function pnlFromHistory(history: any[]): PnlPoint[] {
  const steps = history
    .filter((e) => e?.realizedPnl != null && ['order_filled', 'payout_claimed', 'position_lost'].includes(e.eventType))
    .map((e) => ({ at: Number(e.timestamp ?? 0), d: usd(e.realizedPnl) ?? 0 }))
    .sort((a, b) => a.at - b.at);
  let run = 0;
  const pnl = steps.map((x) => ({ at: x.at, usd: Math.round((run += x.d) * 100) / 100 }));
  if (pnl.length) pnl.unshift({ at: pnl[0].at - 1, usd: 0 });
  return pnl;
}

/** A wallet's record: Jupiter's profile and the latest activity, read in parallel. */
export function walletRecord(owner: string, start = 0): Promise<WalletRecord> {
  return cached(`rec:${owner}:${start}`, 45_000, async () => {
    const [prof, first] = await Promise.all([
      start === 0 ? call<any>(`/profiles/${owner}`).then(profile).catch(() => null) : Promise.resolve(null),
      historyPage(owner, start, 100),
    ]);
    return { owner, profile: prof, activity: tidy(first.rows).slice(0, 80), total: first.total, hasMore: first.hasNext, now: Date.now() };
  });
}

/** Realized P&L over time. Jupiter documents /profiles/{owner}/pnl-history; it answered 404 even
 *  with a key on 2026-11-24, so the line is rebuilt from the latest 300 history entries unless that
 *  endpoint starts answering. Separate from the record so the numbers never wait on the chart. */
export function walletPnl(owner: string): Promise<PnlSeries> {
  return cached(`pnl:${owner}`, 90_000, async () => {
    const [jp, pages] = await Promise.all([
      jupiterPnl(owner),
      Promise.all([0, 100, 200].map((s) => historyPage(owner, s, 100).catch(() => null))),
    ]);
    const ok = pages.filter((x): x is NonNullable<typeof x> => !!x);
    const raw = ok.flatMap((x) => x.raw);
    const total = ok[0]?.total ?? 0;
    return { owner, pnl: jp ?? pnlFromHistory(raw), source: jp ? 'jupiter' : 'history', covered: raw.length, total, now: Date.now() };
  });
}

// ── leaders ─────────────────────────────────────────────────────────────────────────────────────

/** Win rate on one or two predictions is luck, so that ranking only counts wallets with a record. */
const MIN_FOR_WIN_RATE = 10;

// Leaderboards move slowly and Jupiter rate-limits them hard. The last good board for each period
// and metric is kept for a day (in memory and in the region's runtime cache) and served whenever
// Jupiter says no; a refusal also pauses asking for that board for a minute, so a page full of
// polling browsers never turns one 429 into a stream of them.
const LEAD_KEEP_S = 86_400;
const leadLast = new Map<string, Leaders>();
const leadPause = new Map<string, number>();

/** The last board Jupiter gave for this period and metric, up to a day old, or null. */
export async function lastLeaders(period: LeaderPeriod, metric: LeaderMetric): Promise<Leaders | null> {
  const k = `${period}:${metric}`;
  return leadLast.get(k) ?? (await sharedGet<Leaders>(`leaders:last:${k}`));
}

export function leaders(period: LeaderPeriod, metric: LeaderMetric): Promise<Leaders> {
  const k = `${period}:${metric}`;
  return cached(`lead:${k}`, 300_000, async () => {
    if (Date.now() < (leadPause.get(k) ?? 0)) {
      const last = await lastLeaders(period, metric);
      if (last) return last;
      throw new VenueError('Updating. This refreshes by itself in a moment.', 'busy', 503);
    }
    let j: { data?: any[] } | null;
    try {
      j = await call<{ data?: any[] }>(`/leaderboards?period=${period}&metric=${metric}&limit=100`);
    } catch (e) {
      leadPause.set(k, Date.now() + 60_000);
      const last = await lastLeaders(period, metric);
      if (last) return last;
      throw e instanceof VenueError && e.status === 429 ? new VenueError(e.message, 'busy', 503) : e;
    }
    const rows: any[] = j?.data ?? [];
    // Rows with no volume and a large profit are artefacts of Jupiter's own tally (seen 2026-11-24:
    // "$12,718 profit on $0 volume"); a ranking of real bettors leaves them out.
    const real = rows.filter((r) => (usd(r.totalVolumeUsd) ?? 0) > 0);
    const keep = metric === 'win_rate' ? real.filter((r) => Number(r.predictionsCount ?? 0) >= MIN_FOR_WIN_RATE) : real;
    const list: Leader[] = keep.slice(0, 50).map((r, i) => ({
      rank: i + 1, owner: String(r.ownerPubkey), pnlUsd: usd(r.realizedPnlUsd) ?? 0, volumeUsd: usd(r.totalVolumeUsd) ?? 0,
      predictions: Number(r.predictionsCount ?? 0), correct: Number(r.correctPredictions ?? 0), wrong: Number(r.wrongPredictions ?? 0),
      winRate: r.winRatePct != null ? Number(r.winRatePct) : null,
    }));
    const v: Leaders = { period, metric, leaders: list, periodStart: rows[0]?.periodStart ?? null, periodEnd: rows[0]?.periodEnd ?? null, minPredictions: metric === 'win_rate' ? MIN_FOR_WIN_RATE : 0, now: Date.now() };
    leadLast.set(k, v);
    sharedSet(`leaders:last:${k}`, v, LEAD_KEEP_S);
    return v;
  });
}

// ── order book depth ────────────────────────────────────────────────────────────────────────────
//
// The venue's book lists bids on each side in cents. Buying YES takes the NO bids (a NO bid at 47¢
// is a YES offer at 53¢), and buying NO takes the YES bids, so each side's offers are the other
// side's bids, flipped.

const flip = (bids: unknown): Level[] => (Array.isArray(bids) ? bids : [])
  .map((b: any) => ({ price: Math.round(100 - Number(b?.[0])) / 100, size: Number(b?.[1]) }))
  .filter((l) => l.price > 0 && l.price < 1 && l.size > 0)
  .sort((a, b) => a.price - b.price);

export function depth(marketId: string): Promise<Depth> {
  return cached(`depth:${marketId}`, 4_000, async () => {
    const j = await call<any>(`/orderbook/${encodeURIComponent(marketId)}`);
    return { marketId, yes: flip(j?.no), no: flip(j?.yes), at: Date.now() };
  });
}

// ── search ──────────────────────────────────────────────────────────────────────────────────────

export function search(q: string): Promise<SearchHit[]> {
  return searchFrom(q, boardGames, ['sports', 'esports'], true);
}

function searchFrom(q: string, lookup: () => Promise<Game[]>, gameCats: string[], questions: boolean): Promise<SearchHit[]> {
  const query = q.trim().slice(0, 60);
  return cached(`search:${gameCats.join('+')}:${questions ? 'q' : ''}:${query.toLowerCase()}`, 30_000, async () => {
    const j = await call<{ data?: any[] }>(`/events/search?query=${encodeURIComponent(query)}&limit=20`);
    const onBoard = new Map((await lookup().catch(() => [] as Game[])).map((g) => [g.id, g]));
    const out: SearchHit[] = [];
    const now = Date.now();
    for (const e of j?.data ?? []) {
      if (e?.isActive === false || /closed|resolved|settled/i.test(String(e?.status ?? ''))) continue;
      const title = String(e?.metadata?.title ?? '');
      if (gameCats.includes(String(e?.category))) {
        if (!sidesOf(title)) continue;
        const begin = Number(e.beginAt);
        const beginAt = Number.isFinite(begin) && begin > 0 ? begin : null;
        // A game that started hours ago and is not live is over (or never happened): not a result.
        if (!e.isLive && beginAt != null && beginAt * 1000 < now - 6 * 3_600_000) continue;
        out.push({
          game: onBoard.get(String(e.eventId)) ?? null, id: String(e.eventId), title, league: String(e.metadata?.league ?? e.subcategory ?? '').replace(/\s+20\d\d$/, ''), sport: sportOf(e),
          beginAt, live: !!e.isLive, image: e.metadata?.imageUrl ?? null, volumeUsd: usd(e.volumeUsd) ?? 0, kind: 'game',
        });
      } else if (questions && TOPIC_CATS.includes(e?.category) && title) {
        // Questions beyond sports ("bitcoin", "Fed"): open ones only, listed after games.
        const close = Date.parse(String(e.metadata?.closeTime ?? ''));
        if (Number.isFinite(close) && close < now - 30 * 86_400_000) continue;
        out.push({
          game: null, id: String(e.eventId), title, league: String(e.category), sport: String(e.category),
          beginAt: null, live: false, image: e.metadata?.imageUrl ?? null, volumeUsd: usd(e.volumeUsd) ?? 0, kind: 'question',
        });
      }
    }
    const rank = (h: SearchHit) => (h.kind === 'question' ? 2 : h.live ? 0 : 1);
    return out.sort((a, b) => rank(a) - rank(b) || (a.beginAt ?? 9e9) - (b.beginAt ?? 9e9) || b.volumeUsd - a.volumeUsd).slice(0, 14);
  });
}

// ── suggested games ─────────────────────────────────────────────────────────────────────────────

/** Jupiter's own suggestions when its endpoint answers (it returned 404 keyless on 2026-11-24);
 *  otherwise games on the board from the leagues this wallet already bets on. Games, never sides. */
export function suggested(owner: string): Promise<Suggested> {
  return cached(`sugg:${owner}`, 180_000, async () => {
    const board = await boardGames().catch(() => [] as Game[]);
    const mine = await allPositions(owner).catch(() => [] as Position[]);
    const held = new Set(mine.map((p) => p.eventId));
    try {
      const j = await call<{ data?: any[] }>(`/events/suggested/${owner}?provider=polymarket`, {}, 8_000);
      const games = (j?.data ?? []).map(game).filter((g): g is Game => !!g && !held.has(g.id) && g.active).slice(0, 4);
      if (games.length) return { games, source: 'jupiter', leagues: [], now: Date.now() };
    } catch { /* fall through */ }
    const byId = new Map(board.map((g) => [g.id, g]));
    const leagueCount = new Map<string, number>();
    for (const p of mine) {
      const g = p.eventId ? byId.get(p.eventId) : undefined;
      const lg = g?.league ?? null;
      if (lg) leagueCount.set(lg, (leagueCount.get(lg) ?? 0) + 1);
    }
    // Positions on games no longer on the board still name their league in the event read.
    if (!leagueCount.size) {
      for (const p of mine.slice(0, 8)) {
        if (!p.eventId) continue;
        const e = await cached(`ev-lg:${p.eventId}`, 600_000, () => eventRaw(p.eventId!)).catch(() => null);
        if (e?.subcategory) leagueCount.set(String(e.subcategory), (leagueCount.get(String(e.subcategory)) ?? 0) + 1);
      }
    }
    const leagues = [...leagueCount.entries()].sort((a, b) => b[1] - a[1]).map(([l]) => l);
    if (!leagues.length) return { games: [], source: 'none', leagues: [], now: Date.now() };
    const now = Date.now() / 1000;
    const games = board
      .filter((g) => leagues.includes(g.league) && !held.has(g.id) && (g.live || (g.beginAt ?? 0) > now))
      .sort((a, b) => leagues.indexOf(a.league) - leagues.indexOf(b.league) || Number(b.live) - Number(a.live) || b.volumeUsd - a.volumeUsd)
      .slice(0, 4);
    const names = [...new Set(games.map((g) => g.leagueName))];
    return { games, source: games.length ? 'leagues' : 'none', leagues: names, now: Date.now() };
  });
}

// ── sell everything ─────────────────────────────────────────────────────────────────────────────

const sideOf = (p: Position) => (p.isYes ? p.marketTitle : /^draw$/i.test(p.marketTitle) ? 'No draw' : `Not ${p.marketTitle}`);

/** One unsigned transaction per open position: a sale for each bet still in play (at most
 *  `slippageBps` under the current price), a claim for each win waiting to be collected.
 *  Jupiter's DELETE /positions builds them all at once but refuses the whole batch when one bet has
 *  no buyers ("Not enough buyers available"), so then each bet is built on its own and the ones
 *  that cannot be sold this second are listed with the reason instead of blocking the rest. */
export async function cashOutAll(owner: string, slippageBps = 300): Promise<CashOut> {
  const mine = await allPositions(owner).catch(() => [] as Position[]);
  const byPk = new Map(mine.map((p) => [p.pubkey, p]));
  try {
    const j = await call<{ data?: any[] }>('/positions', { method: 'DELETE', body: JSON.stringify({ ownerPubkey: owner, minSellPriceSlippageBps: slippageBps }) }, 30_000);
    const rows: any[] = Array.isArray(j?.data) ? j.data : [];
    const legs = await Promise.all(rows.map(async (r): Promise<CashOutLeg | null> => {
      if (!r?.transaction) return null;
      const claimLeg = !r.execution && !!r.position;
      const pk = String(r.order?.positionPubkey ?? r.position?.pubkey ?? r.position?.positionPubkey ?? r.positionPubkey ?? '');
      const p = byPk.get(pk);
      const q: Quote = claimLeg
        ? { transaction: r.transaction, context: null, orderPubkey: null, positionPubkey: pk || null, contracts: p?.contracts ?? null, costUsd: null, feeUsd: 0, payoutUsd: usd(r.position?.payoutUsd) ?? p?.payoutUsd ?? null, maxPrice: null, minPrice: null, slippageBps: null, simulation: null, builtAt: Date.now() }
        : quote(r, await simulate(r.transaction));
      return {
        kind: claimLeg ? 'claim' : 'sell', positionPubkey: pk, label: p ? sideOf(p) : 'A bet on Jupiter', eventTitle: p?.eventTitle ?? null,
        valueUsd: claimLeg ? q.payoutUsd : p?.sellPrice != null ? p.sellPrice * p.contracts : p?.valueUsd ?? null, quote: q,
      };
    }));
    return { legs: legs.filter((x): x is CashOutLeg => !!x), skipped: [] };
  } catch (e) {
    if (!(e instanceof VenueError) || e.status === 429) throw e;
  }
  const open = mine.filter((p) => !p.claimed && p.contracts > 0 && (p.claimable || (!p.marketResult && p.marketStatus === 'open')));
  const legs: CashOutLeg[] = [], skipped: CashOut['skipped'] = [];
  await Promise.all(open.map(async (p) => {
    try {
      if (p.claimable) {
        const c = await buildClaim(owner, p.pubkey);
        legs.push({ kind: 'claim', positionPubkey: p.pubkey, label: sideOf(p), eventTitle: p.eventTitle, valueUsd: c.payoutUsd ?? p.payoutUsd,
          quote: { transaction: c.transaction, context: null, orderPubkey: null, positionPubkey: p.pubkey, contracts: p.contracts, costUsd: null, feeUsd: 0, payoutUsd: c.payoutUsd ?? p.payoutUsd, maxPrice: null, minPrice: null, slippageBps: null, simulation: null, builtAt: Date.now() } });
      } else {
        const q = await quoteSell(owner, p.pubkey);
        legs.push({ kind: 'sell', positionPubkey: p.pubkey, label: sideOf(p), eventTitle: p.eventTitle, valueUsd: p.sellPrice != null ? p.sellPrice * p.contracts : p.valueUsd, quote: q });
      }
    } catch (err) {
      skipped.push({ positionPubkey: p.pubkey, label: sideOf(p), eventTitle: p.eventTitle, why: err instanceof Error ? err.message : 'Could not be built right now.' });
    }
  }));
  legs.sort((a, b) => (b.valueUsd ?? 0) - (a.valueUsd ?? 0));
  return { legs, skipped };
}

// ── beyond sports ───────────────────────────────────────────────────────────────────────────────
// Every other Jupiter category is questions rather than games: "Fed decision in December?" with
// answers that each trade as their own yes/no market. They read the same way as a side of a game:
// the price to buy YES is the market's chance, and a share pays $1 if that answer is right.

export const TOPIC_CATS: TopicCat[] = ['politics', 'crypto', 'economics', 'culture', 'tech', 'finance', 'weather'];

const open = (m: Mkt) => m.status === 'open' && m.price.buyYes != null && m.price.buyYes > 0.005 && m.price.buyYes < 0.995;


function outcome(m: Mkt, only: boolean): Outcome {
  return { marketId: m.id, label: only ? 'Yes' : m.title || m.yesLabel, chance: chanceOf(m.price), buyYes: m.price.buyYes, buyNo: m.price.buyNo };
}

const msOf = (t: number | string | null | undefined) => {
  if (t == null || t === '') return null;
  const n = typeof t === 'number' ? t : Date.parse(t);
  if (!Number.isFinite(n)) return null;
  return n < 1e12 ? n * 1000 : n;
};

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
/** A market whose whole title is a date ("December 31", "March 31, 2027", "by June 2027", "2027"),
 *  as epoch ms; anything else is null. A missing year is the current one. */
function titleDate(title: string): number | null {
  const s = title.trim().toLowerCase().replace(/^(by|before|on|until|end of)\s+/, '').replace(/[?.]$/, '');
  const yearNow = new Date().getUTCFullYear();
  const md = s.match(/^([a-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s+(20\d\d))?$/);
  const my = s.match(/^([a-z]{3,9})\.?,?\s+(20\d\d)$/);
  const y = s.match(/^(20\d\d)$/);
  if (md || my) {
    const mi = MONTHS.indexOf((md ?? my)![1].slice(0, 3));
    if (mi < 0) return null;
    if (md) return Date.UTC(md[3] ? +md[3] : yearNow, mi, +md[2]);
    return Date.UTC(+my![2], mi + 1, 0); // "June 2027": the end of that month
  }
  return y ? Date.UTC(+y[1], 11, 31) : null;
}

/** Answers that differ only by date ("out by December 31", "March 31, 2027", ...): their dates,
 *  from each market's close where it has one, else from its title. Null when they are not a date ladder. */
function dateLadder(ms: Mkt[]): Map<Mkt, number> | null {
  if (ms.length < 2) return null;
  const out = new Map<Mkt, number>();
  for (const m of ms) {
    const fromTitle = titleDate(m.title || m.yesLabel || '');
    if (fromTitle == null) return null;
    out.set(m, msOf(m.closeTime) ?? fromTitle);
  }
  return out;
}

function topic(e: any, markets?: Mkt[]): Topic | null {
  const title = String(e?.metadata?.title ?? '').trim();
  if (!e?.eventId || !title) return null;
  const ms: Mkt[] = (markets ?? (Array.isArray(e.markets) ? e.markets : []).map((m: any) => mkt(m, String(e.eventId)))).filter(open);
  if (!ms.length) return null;
  const sorted = [...ms].sort((a, b) => (chanceOf(b.price) ?? 0) - (chanceOf(a.price) ?? 0));
  // "Netanyahu out by end of 2026?" holds several dated markets (December 31, March 31 2027, ...).
  // The one the question asks about closes when the question does; it leads, whatever its chance.
  const eventClose = msOf(e.metadata?.closeTime);
  const headline = !eventClose || ms.length < 2 ? null
    : ms.find((m) => { const c = msOf(m.closeTime); return c != null && Math.abs(c - eventClose) < 2 * 86_400_000; }) ?? null;
  // A date ladder reads soonest first; anything else, the headline then likeliest first.
  const dates = dateLadder(ms);
  const ordered = dates ? [...ms].sort((a, b) => dates.get(a)! - dates.get(b)!)
    : headline ? [headline, ...sorted.filter((m) => m !== headline)] : sorted;
  // When it closes: the leading market's close, else the latest open market's (an event's own date
  // can be one that has already passed while later markets run on).
  const closes = msOf(headline?.closeTime) ?? Math.max(0, ...ms.map((m) => msOf(m.closeTime) ?? 0)) ?? eventClose;
  const only = ms.length === 1;
  return {
    id: String(e.eventId), category: String(e.category ?? ''), sub: e.subcategory ? String(e.subcategory) : null, title,
    image: e.metadata?.imageUrl ?? null, volumeUsd: usd(e.volumeUsd) ?? 0,
    closeTime: closes ? new Date(closes).toISOString() : (e.metadata?.closeTime || null), live: !!e.isLive,
    outcomes: ordered.slice(0, 4).map((m) => outcome(m, only)), openCount: ms.length, ...(dates ? { dated: true } : {}),
  };
}

/** A category's busiest open questions. Read once a minute per category. */
export function topics(cat: TopicCat): Promise<Topics> {
  return cached(`topics:${cat}`, 60_000, async () => {
    const rows = await eventsPage('sortBy=volume&sortDirection=desc&start=0&end=40', cat);
    return { category: cat, topics: rows.map((e) => topic(e)).filter((t): t is Topic => !!t), now: Date.now() };
  });
}

/** One question with every answer, likeliest first (soonest first when the answers are dates);
 *  closed answers go last. */
export async function topicView(id: string): Promise<TopicView> {
  const e = await eventRaw(id);
  const markets: Mkt[] = (Array.isArray(e?.markets) ? e.markets : []).map((m: any) => mkt(m, String(e.eventId)));
  const t = topic(e, markets);
  if (!t) throw new VenueError('This question has no open answers right now.', 'closed', 404);
  const rank = (m: Mkt) => (open(m) ? 0 : 1);
  const dates = dateLadder(markets);
  markets.sort((a, b) => rank(a) - rank(b) || (dates ? dates.get(a)! - dates.get(b)! : (b.price.buyYes ?? 0) - (a.price.buyYes ?? 0)));
  return { topic: t, markets: markets.map((m) => ({ ...m, rules: m.rules })), now: Date.now() };
}

/** A few live questions from across the categories for the board: one per category first,
 *  preferring plain yes/no questions (the easiest to read cold), each priced between 3¢ and 97¢. */
export function trending(): Promise<Topics['topics']> {
  return cached('trending', 180_000, async () => {
    const cats: TopicCat[] = ['politics', 'crypto', 'economics', 'culture', 'tech', 'finance'];
    const lists = await Promise.all(cats.map((c) => topics(c).then((t) => t.topics).catch(() => [] as Topic[])));
    const fair = (t: Topic) => { const c = t.outcomes[0]?.chance; return c != null && c >= 0.03 && c <= 0.97; };
    const out: Topic[] = [];
    for (const l of lists) { const t = l.find((x) => x.openCount === 1 && fair(x)) ?? l.find(fair); if (t) out.push(t); }
    for (const l of lists) for (const t of l) if (out.length < 8 && fair(t) && !out.includes(t)) { out.push(t); break; }
    return out.slice(0, 8);
  });
}

// ── esports, beside World ───────────────────────────────────────────────────────────────────────
// World is Sesame's venue and lists no esports; Jupiter does. lib/gd/venue.ts sends esports here
// and everything else to World, so a fan sees one board and one book. These read only what that
// needs: esports games (never Jupiter's whole sports board, which World already covers) and the
// wallet's Jupiter positions, at a pace that stays inside the free plan's sixty calls a minute.

/** Esports games live and next, priced, with their free broadcasts. Read once a minute. */
export function esportsGames(): Promise<Game[]> {
  return cached('esports-games', 60_000, async () => {
    const seen = new Set<string>();
    const out: Game[] = [];
    for (const e of await esportsEvents()) {
      if (!e?.eventId || seen.has(e.eventId)) continue;
      seen.add(e.eventId);
      const g = game(e);
      if (g && g.sport === 'Esports' && priced(g)) out.push({ ...g, winner: g.winner.map(lean) });
    }
    return withStreams(await withCrests(out));
  });
}

/** The esports part of the board, with live map scores for matches under way or about to start. */
export async function esportsBoard(): Promise<Board> {
  const games = await esportsGames();
  const now = Date.now() / 1000;
  const scored = games.filter((g) => g.live || (g.beginAt != null && g.beginAt - now < 1800));
  return { games, scores: scored.length ? await scoresFor(scored) : {}, now: Date.now() };
}

// Most wallets never hold a Jupiter bet, and asking for each one's positions every few seconds
// would spend the request budget on empty answers. So an empty wallet is asked once a minute, a
// wallet with Jupiter bets (or one that just traded here) every eight seconds.
const posMemo = new Map<string, { at: number; any: boolean; p: Promise<Holdings> }>();
const traded = new Map<string, number>();

/** Call when a wallet starts a bet or sale here, so its book catches up within seconds. */
export function noteTrade(owner: string): void {
  traded.set(owner, Date.now() + 30 * 60_000);
  posMemo.delete(owner);
  cache.delete(`hold:${owner}`);
  if (traded.size > 2000) for (const [k, t] of traded) if (t < Date.now()) traded.delete(k);
}

function holdingsOf(owner: string): Promise<Holdings> {
  const hit = posMemo.get(owner);
  const warm = (traded.get(owner) ?? 0) > Date.now();
  if (hit && Date.now() - hit.at < (warm || hit.any ? 8_000 : 60_000)) return hit.p;
  const entry = { at: Date.now(), any: hit?.any ?? false, p: holdings(owner) };
  posMemo.set(owner, entry);
  entry.p.then((h) => { entry.any = h.positions.length > 0; }, () => { if (posMemo.get(owner) === entry) posMemo.delete(owner); });
  if (posMemo.size > 3000) for (const [k, v] of posMemo) if (Date.now() - v.at > 300_000) posMemo.delete(k);
  return entry.p;
}

/** A wallet's Jupiter positions, every category. */
export async function positionsOf(owner: string): Promise<Position[]> {
  return (await holdingsOf(owner)).positions;
}

/** The wallet's Jupiter bets as a book (esports, plus anything it bet here before World), or null
 *  when it has none. Games come from the esports list first, then one by one. */
export async function sideBook(owner: string): Promise<Book | null> {
  const h = await holdingsOf(owner);
  if (!h.positions.some((p) => p.contracts > 0 && !p.claimed)) return null;
  return bookFrom(owner, h.positions, esportsGames, h.games);
}

/** "On your games" for esports games the fan holds or follows; next matches from the esports list. */
export function esportsForYou(ids: { id: string; reason: 'held' | 'followed' }[], held: Set<string>): Promise<ForYou> {
  return forYouFrom(ids, held, esportsGames);
}

/** Esports games that match a search (World answers for everything else). */
export function esportsSearch(q: string): Promise<SearchHit[]> {
  return searchFrom(q, esportsGames, ['esports'], false);
}
