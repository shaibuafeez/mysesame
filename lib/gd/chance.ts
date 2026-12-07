// How each side's chance moved through a game: World's own percentage history for the game's winner
// markets (one YES probability per bucket, rebuilt from both order books, so it stays continuous
// when one side is thin); for an esports match on Jupiter, Polymarket's (./chancePoly). Read only,
// cached a minute per game.

import { polyChance } from './chancePoly';
import { chanceHistory, eventView } from './venue';
import { isJupiterId } from './venueId';
import type { Chance, ChanceSide } from './types';

const memo = new Map<string, { at: number; v: Promise<Chance> }>();

export function chance(eventId: string): Promise<Chance> {
  const hit = memo.get(eventId);
  if (hit && Date.now() - hit.at < 60_000) return hit.v;
  // Esports matches are on Jupiter, whose markets mirror Polymarket's: their history is Polymarket's.
  const v = isJupiterId(eventId) ? polyChance(eventId) : load(eventId);
  memo.set(eventId, { at: Date.now(), v });
  v.catch(() => memo.delete(eventId));
  if (memo.size > 300) memo.delete(memo.keys().next().value!);
  return v;
}

/** World's allowed bucket sizes, in seconds. */
const RESOLUTIONS = [60, 300, 900, 3600];

async function load(eventId: string): Promise<Chance> {
  const now = Date.now();
  const { game } = await eventView(eventId);
  const kickoff = game.beginAt ? game.beginAt * (game.beginAt < 1e12 ? 1000 : 1) : null;
  // From half an hour before kickoff (or the last six hours) to now, at most about 240 points.
  const start = Math.floor((kickoff ? Math.min(kickoff - 30 * 60_000, now - 30 * 60_000) : now - 6 * 3600_000) / 1000);
  const end = Math.floor(now / 1000);
  const resolution = RESOLUTIONS.find((r) => (end - start) / r <= 240) ?? 3600;
  const hist = await chanceHistory(eventId, start, end, resolution).catch(() => new Map<string, [number, number][]>());
  const sides = game.winner.map((m): ChanceSide => {
    const draw = /^draw$/i.test(m.title);
    return { marketId: m.id, name: draw ? 'Draw' : m.title, draw, points: hist.get(m.id) ?? [] };
  });
  return { eventId, kickoff, sides, now };
}
