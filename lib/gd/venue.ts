// Sesame's venues behind one door. Every route and screen imports from here and never needs to know
// which venue a game lives on:
//
//   World (./worldVenue) is the venue: sports, politics, crypto and every other category it lists.
//   Jupiter Predict (./jupiter) fills the one gap World has, esports, and nothing else.
//
// What goes where is decided by the id alone (./venueId: World tickers start "WX", Jupiter's
// "POLY-"), and by the wallet's own positions for a sale or a claim. Both venues take USDC from the
// same account, so a fan sees one board, one ticket and one book, with nothing to switch.
//
// Three rules keep the merge safe:
//   1. World's answer is the answer. Jupiter's part is added only when it arrives in time; when it is
//      slow or down, screens show its last good copy, or simply no esports, never an error.
//   2. Money paths are exact. A Jupiter bet is tagged when it is built, and the signed transaction
//      goes back to the venue that built it.
//   3. SESAME_ESPORTS=off hides esports and stops new esports bets, and bets already placed stay
//      visible and can still be cashed out. Nobody's money is ever stranded behind the switch.
//
// Leaders, the people feed, records and P&L, suggestions and every non-sports category stay World's.

import 'server-only';
import * as jup from './jupiter';
import { VenueError } from './venueError';
import { isJupiterId, venueOf } from './venueId';
import * as world from './worldVenue';
import type { Board, Book, CashOut, CashOutLeg, Depth, EventView, ForYou, Position, Quote, SearchHit } from './types';

export { VenueError, venueOf };
export {
  chanceHistory, lastLeaders, lastLiveBook, leaders, liveBookWallet, peopleFeed, send, suggested,
  TOPIC_CATS, topics, topicView, tradingActive, trending, walletPnl, walletRecord, rounds, eventMarkets,
} from './worldVenue';

const ESPORTS = process.env.SESAME_ESPORTS !== 'off';

// ── Jupiter's part, never in World's way ────────────────────────────────────────────────────────

const lastGood = new Map<string, { at: number; v: unknown }>();
const KEEP_MS = 15 * 60_000;

/** Jupiter's part of a screen, given at most `ms`. On a timeout or an error: the last good copy for
 *  `key` (up to fifteen minutes old), else `fallback`. A slow first answer still lands in Jupiter's
 *  own cache, so the next read has it. The board waits longer when this server has no copy yet: a
 *  fresh read of esports measured 2.9s, and at 2.5s a new server showed an empty Esports tab. */
async function soft<T>(key: string, p: Promise<T>, ms: number, fallback: T): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = Symbol('late');
  try {
    const v = await Promise.race([p, new Promise<typeof late>((r) => { timer = setTimeout(() => r(late), ms); })]);
    if (v !== late) {
      lastGood.set(key, { at: Date.now(), v });
      if (lastGood.size > 2000) for (const [k, x] of lastGood) if (Date.now() - x.at > KEEP_MS) lastGood.delete(k);
      return v as T;
    }
  } catch (e) {
    if (!(e instanceof VenueError)) console.warn(`[venue] esports ${key.split(':')[0]}:`, e instanceof Error ? e.message : e);
  } finally {
    clearTimeout(timer);
  }
  const g = lastGood.get(key);
  return g && Date.now() - g.at < KEEP_MS ? (g.v as T) : fallback;
}

/** A Jupiter quote remembers where it came from, so its signed transaction goes back there. */
interface JupiterContext { venue: 'jupiter'; jupiter: unknown }
const tagged = (q: Quote): Quote => ({ ...q, context: { venue: 'jupiter', jupiter: q.context } satisfies JupiterContext });
const isJupiterContext = (c: unknown): c is JupiterContext => !!c && typeof c === 'object' && (c as { venue?: unknown }).venue === 'jupiter';

/** A venue error's code, read by shape so it holds across bundles (each could carry its own copy of the class). */
const codeOf = (e: unknown): string | null => { const c = e instanceof Error ? (e as Error & { code?: unknown }).code : null; return typeof c === 'string' ? c : null; };

/** Is this one of the wallet's Jupiter positions? Read from the positions the book already keeps. */
async function onJupiter(owner: string, positionPubkey: string): Promise<boolean> {
  const mine = await jup.positionsOf(owner).catch(() => [] as Position[]);
  return mine.some((p) => p.pubkey === positionPubkey);
}

// ── what you can bet on ─────────────────────────────────────────────────────────────────────────

export async function board(): Promise<Board> {
  const [w, e] = await Promise.all([world.board(), ESPORTS ? soft('board', jup.esportsBoard(), lastGood.has('board') ? 2500 : 7000, null) : null]);
  if (!e?.games.length) return w;
  return { games: [...w.games, ...e.games], scores: { ...w.scores, ...e.scores }, now: w.now };
}

export function eventView(id: string): Promise<EventView> {
  return isJupiterId(id) ? jup.eventView(id) : world.eventView(id);
}

export async function forYou(ids: { id: string; reason: 'held' | 'followed' }[], held: Set<string>): Promise<ForYou> {
  const mine = ids.filter((x) => isJupiterId(x.id));
  const rest = ids.filter((x) => !isJupiterId(x.id));
  const [w, e] = await Promise.all([
    rest.length || !mine.length ? world.forYou(rest, held) : null,
    mine.length ? soft(`foryou:${mine.map((x) => x.id).join(',')}`, jup.esportsForYou(mine, held), 5000, null) : null,
  ]);
  if (!e) return w ?? { games: [], next: [], now: Date.now() };
  if (!w) return e;
  // Back in the order they were asked for: what the fan holds before what they follow.
  const order = new Map(ids.map((x, i) => [x.id, i]));
  const games = [...w.games, ...e.games].sort((a, b) => (order.get(a.game.id) ?? 99) - (order.get(b.game.id) ?? 99)).slice(0, 6);
  const next = [...w.next, ...e.next].sort((a, b) => (a.beginAt ?? 0) - (b.beginAt ?? 0)).slice(0, 4);
  return { games, next, now: w.now };
}

export async function search(q: string): Promise<SearchHit[]> {
  const [w, e] = await Promise.all([world.search(q), ESPORTS ? soft(`search:${q.trim().toLowerCase()}`, jup.esportsSearch(q), 2500, [] as SearchHit[]) : []]);
  if (!e.length) return w;
  // World's own order: games before questions, live first, then soonest, then busiest.
  const rank = (h: SearchHit) => (h.kind === 'question' ? 2 : h.live ? 0 : 1);
  return [...w, ...e].sort((a, b) => rank(a) - rank(b) || (a.beginAt ?? 9e9) - (b.beginAt ?? 9e9) || b.volumeUsd - a.volumeUsd).slice(0, 14);
}

export function depth(marketId: string): Promise<Depth> {
  return isJupiterId(marketId) ? jup.depth(marketId) : world.depth(marketId);
}

export function crowd(eventId?: string | null) {
  return eventId && isJupiterId(eventId) ? jup.crowd(eventId) : world.crowd(eventId);
}

// ── your bets ───────────────────────────────────────────────────────────────────────────────────

/** One book: World's bets, then any the wallet holds on Jupiter, each next to its game's score. */
export async function book(owner: string): Promise<Book> {
  const [w, j] = await Promise.all([world.book(owner), soft(`book:${owner}`, jup.sideBook(owner), 4000, null)]);
  if (!j) return w;
  const have = new Set(w.games.map((g) => g.id));
  return {
    owner,
    positions: [...w.positions, ...j.positions],
    games: [...w.games, ...j.games.filter((g) => !have.has(g.id))],
    scores: { ...j.scores, ...w.scores },
    now: w.now,
    others: [...(w.others ?? []), ...(j.others ?? [])],
  };
}

// ── money: every transaction is built by the venue that holds the market ────────────────────────

export async function quoteBuy(owner: string, marketId: string, isYes: boolean, amountUsd: number): Promise<Quote> {
  if (!isJupiterId(marketId)) return world.quoteBuy(owner, marketId, isYes, amountUsd);
  if (!ESPORTS) throw new VenueError('Esports bets are paused right now. Your open bets are safe.', 'paused', 503);
  jup.noteTrade(owner);
  return tagged(await jup.quoteBuy(owner, marketId, isYes, amountUsd));
}

/** Sells a whole bet. World's positions are checked first (the venue nearly every bet is on); a bet
 *  World does not have is sold on Jupiter if the wallet holds it there. */
export async function quoteSell(owner: string, positionPubkey: string, slippageBps?: number): Promise<Quote> {
  try {
    return await world.quoteSell(owner, positionPubkey, slippageBps);
  } catch (e) {
    if (codeOf(e) !== 'no_position' || !(await onJupiter(owner, positionPubkey))) throw e;
    jup.noteTrade(owner);
    return tagged(await jup.quoteSell(owner, positionPubkey));
  }
}

/** World pays wins out by itself; a Jupiter win is collected with one signature. */
export async function buildClaim(owner: string, positionPubkey: string): Promise<{ transaction: string; payoutUsd: number | null }> {
  if (!(await onJupiter(owner, positionPubkey))) return world.buildClaim(owner, positionPubkey);
  jup.noteTrade(owner);
  return jup.buildClaim(owner, positionPubkey);
}

/** A signed bet or sale goes back to the venue that built it. */
export function execute(signedTransaction: string, context: unknown): Promise<{ signature: string }> {
  return isJupiterContext(context) ? jup.execute(signedTransaction, context.jupiter) : world.execute(signedTransaction, context);
}

/** Only Jupiter has orders to follow (World fills in the same transaction, and its quotes carry no
 *  order to ask about). */
export function orderStatus(orderPubkey: string): Promise<{ status: string | null; event: string | null }> {
  return jup.orderStatus(orderPubkey);
}

/** Cash out everything, on both venues at once: one list of transactions, best first. A venue that
 *  cannot build its part this second lists its bets as skipped instead of failing the rest. */
const AGAIN = 'Could not be cashed out this second. Try again in a moment.';

export async function cashOutAll(owner: string, slippageBps = 300): Promise<CashOut> {
  const jupiterPart = async (): Promise<CashOut | null> => {
    const mine = await jup.positionsOf(owner).catch(() => [] as Position[]);
    const live = mine.filter((p) => !p.claimed && p.contracts > 0 && (p.claimable || (!p.marketResult && p.marketStatus === 'open')));
    if (!live.length) return null;
    jup.noteTrade(owner);
    try {
      const c = await jup.cashOutAll(owner, slippageBps);
      // A bet Jupiter was too busy to build reads as what it is in a cash-out: try again shortly.
      const skipped = c.skipped.map((x) => (/^Updating\b/.test(x.why) ? { ...x, why: AGAIN } : x));
      return { legs: c.legs.map((l): CashOutLeg => (l.kind === 'sell' ? { ...l, quote: tagged(l.quote) } : l)), skipped };
    } catch {
      return { legs: [], skipped: live.map((p) => ({ positionPubkey: p.pubkey, label: p.isYes ? p.marketTitle : `Not ${p.marketTitle}`, eventTitle: p.eventTitle, why: AGAIN })) };
    }
  };
  const [w, j] = await Promise.all([world.cashOutAll(owner, slippageBps), jupiterPart()]);
  if (!j) return w;
  return { legs: [...w.legs, ...j.legs].sort((a, b) => (b.valueUsd ?? 0) - (a.valueUsd ?? 0)), skipped: [...w.skipped, ...j.skipped] };
}
