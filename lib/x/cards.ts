// Reading a card for its public page and picture: the card, and the game's odds right now.
import 'server-only';
import { sideLabel } from '@/lib/gd/agent';
import { oddsText } from '@/lib/gd/odds';
import { eventView } from '@/lib/gd/venue';
import { validCardId, type Card, type Slip } from './card';
import { X } from './config';
import { kvGet } from './kv';

export interface CardView { card: Card; relay: string; odds: string | null; otherOdds: string | null; live: boolean; open: boolean; league: string; left: { name: string; logo: string | null } | null; right: { name: string; logo: string | null } | null; beginAt: number | null }

export async function cardView(raw: string): Promise<CardView | null> {
  const id = raw.toUpperCase();
  if (!validCardId(id)) return null;
  const card = await kvGet<Card>(`x:card:${id}`);
  if (!card) return null;
  const game = (await eventView(card.gameId).catch(() => null))?.game ?? null;
  const price = (name: string | null) => { const p = name && game ? game.winner.find((m) => sideLabel(m) === name)?.price.buyYes : null; return p != null && p > 0 && p < 1 ? oddsText(p) : null; };
  return { card, relay: X.relayHandle, odds: price(card.pick), otherOdds: price(card.other), live: !!game?.live, open: !!game?.active, league: game?.leagueName ?? '',
    left: game ? { name: game.left.name, logo: game.left.bare ? null : game.left.logo } : null, right: game ? { name: game.right.name, logo: game.right.bare ? null : game.right.logo } : null, beginAt: game?.beginAt ?? null };
}

export interface SlipView { slip: Slip; pays: string | null; league: string; logo: string | null; live: boolean }

/** A slip for its page and picture: the bet as it was set, and the team's badge. */
export async function slipView(raw: string): Promise<SlipView | null> {
  const id = raw.toUpperCase();
  if (!validCardId(id)) return null;
  const slip = await kvGet<Slip>(`x:slip:${id}`);
  if (!slip) return null;
  const game = (await eventView(slip.gameId).catch(() => null))?.game ?? null;
  const team = game ? [game.left, game.right].find((t) => t.name === slip.pick) ?? null : null;
  const odds = Number(slip.odds);
  // What the stake returns at the odds the bet waits for. Left out when the bet takes any odds.
  const pays = !slip.behind && odds > 1 ? `$${(slip.amount * odds).toFixed(2)}` : null;
  return { slip, pays, league: game?.leagueName ?? '', logo: team && !team.bare ? team.logo : null, live: !!game?.live };
}
