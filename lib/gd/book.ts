// A person's book, organised: what is in play per game, what it is worth, and what it pays in the
// best and worst outcome. Pure functions, no fetching, so the numbers can be tested.
//
// Best and worst are worked out per game. The winner markets of one game are mutually exclusive
// (only one side wins), so a hedge (YES on both teams, or YES on a team and NO on it) is counted
// once, at its real payout for each result. Other markets on the game (spreads, totals, ...) are
// treated as independent: the best case counts each as landing, the worst as not.

import type { Game, Position } from './types';

export interface GameExposure {
  game: Game;
  legs: Position[];
  cost: number;
  worth: number;
  pnl: number;
  /** What the open positions pay in the best and worst result, in dollars. */
  best: number;
  worst: number;
}

export interface BookSummary {
  games: GameExposure[];
  cost: number;
  worth: number;
  pnl: number;
  best: number;
  worst: number;
  bySport: { sport: string; cost: number; share: number }[];
}

export interface Settled {
  won: Position[];
  lost: Position[];
  /** Paid or payable on the wins, and what the losses cost. */
  wonUsd: number;
  lostUsd: number;
  claimableUsd: number;
}

/** Still in play: not claimed, contracts left, and no result that went against it. */
export const isLive = (p: Position) => !p.claimed && p.contracts > 0 && !p.claimable && !p.marketResult;

/** What one position pays if `winner` (a winner-market id) is the result of its game. */
function paysIf(p: Position, winner: string): number {
  const right = p.isYes ? p.marketId === winner : p.marketId !== winner;
  return right ? p.payoutUsd : 0;
}

export function exposure(game: Game, positions: Position[]): GameExposure {
  const legs = positions.filter(isLive);
  const cost = legs.reduce((a, p) => a + p.costUsd, 0);
  const worth = legs.reduce((a, p) => a + (p.valueUsd ?? 0), 0);
  const winnerIds = new Set(game.winner.map((m) => m.id));
  const onWinner = legs.filter((p) => winnerIds.has(p.marketId));
  const other = legs.filter((p) => !winnerIds.has(p.marketId));
  let wBest = 0, wWorst = 0;
  if (onWinner.length) {
    const results = [...winnerIds].map((w) => onWinner.reduce((a, p) => a + paysIf(p, w), 0));
    wBest = Math.max(...results);
    wWorst = Math.min(...results);
  }
  const otherPays = other.reduce((a, p) => a + p.payoutUsd, 0);
  return { game, legs, cost, worth, pnl: worth - cost, best: wBest + otherPays, worst: wWorst };
}

export function summarise(games: Game[], positions: Position[]): BookSummary {
  const byGame = new Map<string, Position[]>();
  for (const p of positions) if (p.eventId) { if (!byGame.has(p.eventId)) byGame.set(p.eventId, []); byGame.get(p.eventId)!.push(p); }
  const rows = games
    .map((g) => exposure(g, byGame.get(g.id) ?? []))
    .filter((x) => x.legs.length > 0)
    .sort((a, b) => b.cost - a.cost);
  const sum = (k: 'cost' | 'worth' | 'best' | 'worst') => rows.reduce((a, x) => a + x[k], 0);
  const cost = sum('cost');
  const sports = new Map<string, number>();
  for (const x of rows) sports.set(x.game.sport, (sports.get(x.game.sport) ?? 0) + x.cost);
  const bySport = [...sports.entries()].map(([sport, c]) => ({ sport, cost: c, share: cost > 0 ? c / cost : 0 })).sort((a, b) => b.cost - a.cost);
  return { games: rows, cost, worth: sum('worth'), pnl: sum('worth') - cost, best: sum('best'), worst: sum('worst'), bySport };
}

export function settled(positions: Position[]): Settled {
  // A win the venue pays out by itself is marked 'won' until the payout lands.
  const won = positions.filter((p) => p.claimable || p.claimed || p.marketResult === 'won').sort((a, b) => b.payoutUsd - a.payoutUsd);
  const lost = positions.filter((p) => !p.claimable && !p.claimed && !!p.marketResult && p.marketResult !== 'won').sort((a, b) => b.costUsd - a.costUsd);
  return {
    won, lost,
    wonUsd: won.reduce((a, p) => a + (p.claimed ? p.claimedUsd || p.payoutUsd : p.payoutUsd), 0),
    lostUsd: lost.reduce((a, p) => a + p.costUsd, 0),
    claimableUsd: won.filter((p) => p.claimable && !p.claimed).reduce((a, p) => a + p.payoutUsd, 0),
  };
}
