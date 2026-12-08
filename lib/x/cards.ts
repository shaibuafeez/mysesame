// Reading a card for its public page and picture: the card, and the game's odds right now.
import 'server-only';
import { sideLabel } from '@/lib/gd/agent';
import { oddsText } from '@/lib/gd/odds';
import { eventView } from '@/lib/gd/venue';
import { validCardId, type Card } from './card';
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
