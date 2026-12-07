// "For you": which games to put in front of a fan, and why. Shaped like X's open-sourced For You
// pipeline (github.com/xai-org/x-algorithm), with hand-set weights instead of a trained model:
//
//   1. what we know    teams followed, games starred, people followed, bet history, dismissals
//   2. candidates      in-network (your teams, your starred games, your people's bets) and
//                      out-of-network (your leagues and sports, then whatever is busy right now)
//   3. filters         finished, nothing to bet on, already held, dismissed, more than 48 h away
//                      (unless it is a followed team's next game, up to a week out)
//   4. score           a weighted sum of signals, minus dismissals in the same league
//   5. adjust          out-of-network discount; repeats from one league decay (X's author decay)
//   6. select          each game once, in its strongest row, with the reason that put it there
//
// Pure: no React, no fetch. Shared by the website (and the app later).

import { chanceOf, isThin } from './odds';
import type { Game, Score } from './types';

export type RowKey = 'teams' | 'people' | 'because' | 'busy';
export interface Rec { game: Game; row: RowKey; score: number; reason: string }

export interface Signals {
  /** Team keys (sport:name) the fan follows. */
  teams: Set<string>;
  starred: Set<string>;
  /** Games the fan already holds a bet on (they live in the book, not here). */
  held: Set<string>;
  dismissed: Set<string>;
  /** How many of the fan's bets were in each league and each sport. */
  leagueBets: Map<string, number>;
  sportBets: Map<string, number>;
  /** People the fan follows who bet on each game recently, with what they picked. */
  peopleBets: Map<string, { names: string[]; count: number }>;
  /** Display names of followed teams by key, for the reason line. */
  teamNames: Map<string, string>;
}

const W = {
  team: 10, starred: 6, person: 5, league: 4, sport: 2,
  live: 3, soon: 2, today: 1, busy: 2.5, contest: 1,
  dismissedLeague: 0.75, outOfNetwork: 0.7, leagueDecay: 0.7,
};
const HOUR = 3_600_000;
const tk = (name: string, sport: string) => `${sport}:${name.trim().toLowerCase()}`;

export function rank(games: Game[], scores: Record<string, Score | undefined>, sig: Signals, now: number, perRow = 6): Record<RowKey, Rec[]> {
  const totalBets = [...sig.leagueBets.values()].reduce((a, b) => a + b, 0) || 1;
  const totalSport = [...sig.sportBets.values()].reduce((a, b) => a + b, 0) || 1;
  const dismissedByLeague = new Map<string, number>();
  for (const g of games) if (sig.dismissed.has(g.id)) dismissedByLeague.set(g.league, (dismissedByLeague.get(g.league) ?? 0) + 1);

  // Each followed team's next game (the one on now counts), so a team with nothing in the next two
  // days still shows up.
  const nextOf = new Map<string, string>();
  for (const g of [...games].sort((a, b) => (a.beginAt ?? 0) - (b.beginAt ?? 0))) {
    if (scores[g.id]?.ended) continue;
    for (const t of [g.left, g.right]) { const k = tk(t.name, g.sport); if (sig.teams.has(k) && !nextOf.has(k)) nextOf.set(k, g.id); }
  }

  const recs: Rec[] = [];
  for (const g of games) {
    // 3. filters
    const s = scores[g.id];
    if (s?.ended || sig.held.has(g.id) || sig.dismissed.has(g.id)) continue;
    const startsIn = g.beginAt ? g.beginAt * 1000 - now : 0;
    const live = g.live || (!!g.beginAt && startsIn <= 0 && startsIn > -4 * HOUR);
    const followed = [g.left, g.right].filter((t) => sig.teams.has(tk(t.name, g.sport)));
    // Within two days, or a followed team's next game up to a week ahead.
    const next = startsIn <= 7 * 24 * HOUR && followed.some((t) => nextOf.get(tk(t.name, g.sport)) === g.id);
    if (!live && startsIn > 48 * HOUR && !next) continue;
    const open = g.winner.filter((m) => m.status === 'open' && !isThin(m.price));
    if (!open.length) continue;

    // 4. signals
    const people = sig.peopleBets.get(g.id);
    const leagueShare = (sig.leagueBets.get(g.league) ?? 0) / totalBets;
    const sportShare = (sig.sportBets.get(g.sport) ?? 0) / totalSport;
    const contest = open.some((m) => { const c = chanceOf(m.price); return c != null && c > 0.15 && c < 0.85; });
    let score =
      W.team * followed.length +
      W.starred * (sig.starred.has(g.id) ? 1 : 0) +
      W.person * Math.min(3, people?.count ?? 0) +
      W.league * leagueShare + W.sport * sportShare +
      (live ? W.live : startsIn < 3 * HOUR ? W.soon : startsIn < 12 * HOUR ? W.today : 0) +
      W.busy * Math.min(1, Math.log10(1 + g.volumeUsd) / 6) +
      (contest ? W.contest : 0);
    score *= W.dismissedLeague ** Math.min(3, dismissedByLeague.get(g.league) ?? 0);

    // 5. which row, and why: the strongest in-network reason wins; otherwise out of network
    let row: RowKey; let reason: string;
    if (followed.length) {
      row = 'teams';
      const names = followed.map((t) => sig.teamNames.get(tk(t.name, g.sport)) ?? t.name);
      reason = live ? `${names.join(' and ')} ${names.length > 1 ? 'are' : 'is'} live` : `You follow ${names.join(' and ')}`;
    } else if (people?.count) {
      row = 'people';
      reason = people.count === 1 ? `${people.names[0]} bet on this` : `${people.count} people you follow bet on this`;
    } else if (sig.starred.has(g.id)) {
      row = 'teams'; reason = 'You starred this game';
    } else if (leagueShare > 0 || sportShare > 0) {
      row = 'because'; reason = leagueShare > 0 ? `You bet on ${g.leagueName}` : `You bet on ${g.sport.toLowerCase()}`;
      score *= W.outOfNetwork;
    } else {
      row = 'busy'; reason = live ? 'Busy right now' : 'One of today’s busiest';
      score *= W.outOfNetwork;
    }
    recs.push({ game: g, row, score, reason });
  }

  // 6. select: best first within each row, repeats from one league decaying
  const out: Record<RowKey, Rec[]> = { teams: [], people: [], because: [], busy: [] };
  for (const key of Object.keys(out) as RowKey[]) {
    const pool = recs.filter((r) => r.row === key).sort((a, b) => b.score - a.score);
    const seen = new Map<string, number>();
    const adjusted = pool.map((r) => {
      const k = seen.get(r.game.league) ?? 0;
      seen.set(r.game.league, k + 1);
      return { ...r, score: r.score * W.leagueDecay ** k };
    }).sort((a, b) => b.score - a.score);
    out[key] = adjusted.slice(0, perRow);
  }
  return out;
}

/** Teams worth offering in the picker: from today's games, busiest first, one entry per team. */
export function pickableTeams(games: Game[], now: number): { key: string; name: string; sport: string; league: string; logo: string | null; abbr: string | null; color: string | null }[] {
  const seen = new Map<string, { key: string; name: string; sport: string; league: string; logo: string | null; abbr: string | null; color: string | null; vol: number }>();
  for (const g of games) {
    if (g.beginAt && g.beginAt * 1000 - now > 7 * 24 * HOUR) continue;
    for (const t of [g.left, g.right]) {
      const key = tk(t.name, g.sport);
      const cur = seen.get(key);
      if (!cur || cur.vol < g.volumeUsd) seen.set(key, { key, name: t.name, sport: g.sport, league: g.leagueName, logo: t.logo, abbr: t.abbr, color: t.color, vol: g.volumeUsd });
    }
  }
  // Sports teams first: esports volume (Polymarket's) dwarfs World's football and would fill the row.
  return [...seen.values()].sort((a, b) => Number(a.sport === 'Esports') - Number(b.sport === 'Esports') || b.vol - a.vol);
}
