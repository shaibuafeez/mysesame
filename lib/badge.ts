// What the Solana Breakpoint badge app (badge/sesame) reads. The badge's http answers are cut at
// about 3.5 KB, its Lua has 32-bit numbers, and its screen draws ASCII on older builds, so these
// shapes are small, prices are whole numbers (thousandths of a dollar) and names are plain ASCII.
//
// The badge only ever uses practice money: these routes give live games and live prices, never a
// way to place a real bet.

import type { Board, EventView, Game, Mkt, Score } from './gd/types';

/** The most an answer may be. The badge server cuts answers at about 3.5 KB, counted as it passes
 *  them on: as a quoted string, where every quote costs a byte more. A 3,167-byte board (3,869
 *  quoted) reached a real badge cut short and could not be read (18 Dec), so measure it quoted. */
export const MAX_BYTES = 3200;

/** An answer's size as the badge server passes it on. */
export function wireBytes(v: unknown): number {
  return Buffer.byteLength(JSON.stringify(JSON.stringify(v)));
}

/** One side of a game: its market, a short name, the full name, what $1 of payout costs to buy and
 *  sells for now, in thousandths (482 is 48.2 cents, odds 2.07). */
export interface BSide { m: string; n: string; f: string; b: number | null; x: number | null }
export interface BGame { id: string; lg: string; at: number | null; live: 0 | 1; sc: string; pd: string; s: BSide[] }
export interface BBoard { t: number; g: BGame[] }
/** A held market now: sell price, and 1 or 0 once it has settled. */
export interface BMkt { x: number | null; r: 0 | 1 | null }
export interface BHeld { sc: string; pd: string; live: 0 | 1; end: 0 | 1; s: Record<string, BMkt> }
export interface BBets { t: number; g: Record<string, BHeld> }

const LEAGUE: Record<string, string> = {
  nba: 'NBA', wnba: 'WNBA', nfl: 'NFL', nhl: 'NHL', mlb: 'MLB', mls: 'MLS', ucl: 'Champions League', uel: 'Europa League',
  lig: 'LaLiga', epl: 'Premier League', seriea: 'Serie A', bundesliga: 'Bundesliga', ligue1: 'Ligue 1', eredivisie: 'Eredivisie',
  primeira: 'Primeira Liga', belpro: 'Belgian Pro League', efl: 'Championship', ncaambb: 'College hoops', ncaafb: 'College football',
  ufcfight: 'UFC', atpmatch: 'ATP', wtamatch: 'WTA', cs2: 'Counter-Strike', val: 'Valorant', dota2: 'Dota 2', lol: 'LoL', mlbb: 'Mobile Legends',
};

/** Plain ASCII: accents dropped, anything else gone, spaces squeezed. */
export function ascii(s: string, max = 40): string {
  const t = s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\x20-\x7e]/g, '').replace(/\s+/g, ' ').trim();
  return t.length > max ? t.slice(0, max).trimEnd() : t;
}

const milli = (p: number | null | undefined): number | null => (p != null && p > 0 && p < 1 ? Math.round(p * 1000) : null);

/** A short name for the big type on the game screen: the venue's abbreviation, a player's surname,
 *  or the name itself when it is short. */
export function shortName(name: string, abbr: string | null, sport: string): string {
  const full = ascii(name, 40);
  if (abbr && /^[A-Za-z0-9]{2,6}$/.test(abbr)) return abbr.toUpperCase();
  if (full.length <= 8) return full;
  const words = full.split(' ');
  if (sport === 'Tennis' || sport === 'MMA') return ascii(words[words.length - 1], 10);
  return ascii(words[0], 10);
}

/** What one side sells for now: the best bid, else one minus the other side's ask, else its own ask
 *  (the same rule as the web's practice money, lib/gd/demo.ts). */
export function sellPrice(m: Mkt): number | null {
  const p = m.price;
  return p.sellYes ?? (p.buyNo != null ? 1 - p.buyNo : p.buyYes);
}

/** The side a market settled on: its posted result, or on a finished game a price pinned at either
 *  end. Null while unclear (lib/gd/client.ts settledSide, which is client only). */
export function settled(m: Mkt, over: boolean): 0 | 1 | null {
  if (m.result) return /^(yes|y|true|1)$/i.test(m.result) ? 1 : /^(no|n|false|0)$/i.test(m.result) ? 0 : null;
  if (!over) return null;
  const { buyYes, buyNo } = m.price;
  if (buyYes == null && buyNo == null) return null;
  const mid = buyYes != null && buyNo != null ? (buyYes + 1 - buyNo) / 2 : buyYes ?? 1 - buyNo!;
  return mid >= 0.97 ? 1 : mid <= 0.03 ? 0 : null;
}

export function isOver(s: Score | null | undefined): boolean {
  return !!s && (s.ended || (s.period || '').toUpperCase() === 'FT' || /final|ended|finished/i.test(s.status || ''));
}

/** "Q3 4:12", "Set 2", "Map 2 of 3", "67'", "Half-time", "Final", or "Live". */
export function period(s: Score | null | undefined, sport: string): string {
  if (!s) return '';
  const p = (s.period || '').toUpperCase();
  if (isOver(s)) return 'Final';
  if (p === 'HT') return 'Half-time';
  if (p === 'SUS' || /suspend/i.test(s.status || '')) return 'Suspended';
  if (/^S\d$/.test(p)) return `Set ${p.slice(1)}`;
  if (/^Q\d$/.test(p)) return ascii(`Q${p.slice(1)}${s.elapsed ? ` ${s.elapsed}` : ''}`, 16);
  if (/^P\d$/.test(p)) return ascii(`Period ${p.slice(1)}${s.elapsed ? ` ${s.elapsed}` : ''}`, 16);
  if (/^[12]H$/.test(p)) return s.elapsed ? ascii(`${s.elapsed}'`, 8) : p === '1H' ? 'First half' : 'Second half';
  if (sport === 'Esports' && /^\d+\/\d+$/.test(p)) { const [a, b] = p.split('/'); return a === '0' ? 'Starting' : `Map ${a} of ${b}`; }
  return ascii([s.period, s.elapsed].filter(Boolean).join(' '), 16) || 'Live';
}

export function scoreText(s: Score | null | undefined): string {
  return s?.left != null && s.right != null && !/\s/.test(s.left) && !/\s/.test(s.right) ? ascii(`${s.left}-${s.right}`, 12) : '';
}

/** Left side, the draw when there is one, right side: the order the game screen shows them. */
function sides(g: Game): BSide[] {
  const out: BSide[] = [];
  const find = (name: string) => g.winner.find((m) => m.team?.name === name) ?? null;
  const left = find(g.left.name), right = find(g.right.name);
  const draw = g.winner.find((m) => m !== left && m !== right) ?? null;
  const add = (m: Mkt | null, n: string, f: string) => { if (m) out.push({ m: m.id, n, f, b: milli(m.price.buyYes), x: milli(sellPrice(m)) }); };
  add(left, shortName(g.left.name, g.left.abbr, g.sport), ascii(g.left.name, 24));
  if (draw) add(draw, 'Draw', 'Draw');
  add(right, shortName(g.right.name, g.right.abbr, g.sport), ascii(g.right.name, 24));
  return out;
}

function compact(g: Game, s: Score | undefined): BGame {
  const live = g.live && !isOver(s);
  return {
    id: g.id,
    lg: LEAGUE[g.league] ?? ascii(g.leagueName || g.league, 14),
    at: g.beginAt,
    live: live ? 1 : 0,
    sc: live ? scoreText(s) : '',
    pd: live ? period(s, g.sport) || 'Live' : '',
    s: sides(g),
  };
}

/** Games a fan can back now: open, both sides priced, not over. Live first (busiest first), then the
 *  next to start in the coming 36 hours, kept under the badge's answer size. */
export function badgeBoard(b: Board, nowMs = b.now): BBoard {
  const now = Math.floor(nowMs / 1000);
  const ok = (g: Game) => {
    if (!g.active || isOver(b.scores[g.id])) return false;
    const ss = sides(g);
    return ss.length === g.winner.length && ss.length >= 2 && ss.every((x) => x.b != null);
  };
  const live = b.games.filter((g) => g.live && ok(g)).sort((a, c) => c.volumeUsd - a.volumeUsd);
  const next = b.games
    .filter((g) => !g.live && g.beginAt != null && g.beginAt > now - 600 && g.beginAt < now + 36 * 3600 && ok(g))
    .sort((a, c) => (a.beginAt! - c.beginAt!) || (c.volumeUsd - a.volumeUsd));
  const picked = [...live.slice(0, 6), ...next].slice(0, 12);
  const out: BBoard = { t: now, g: [] };
  for (const g of picked) {
    const c = compact(g, b.scores[g.id]);
    out.g.push(c);
    if (wireBytes(out) > MAX_BYTES) { out.g.pop(); break; }
  }
  return out;
}

/** The held markets of one game, for practice bets' cash-out value and the result. */
export function badgeHeld(ev: EventView, ids: Set<string>): BHeld {
  const s = ev.score;
  const over = isOver(s);
  const all = [...ev.game.winner, ...ev.markets];
  const out: BHeld = { sc: scoreText(s), pd: period(s, ev.game.sport), live: ev.game.live && !over ? 1 : 0, end: over ? 1 : 0, s: {} };
  for (const m of all) {
    if (!ids.has(m.id) || out.s[m.id]) continue;
    const r = settled(m, over);
    out.s[m.id] = { x: r != null ? r * 1000 : milli(sellPrice(m)), r };
  }
  return out;
}
