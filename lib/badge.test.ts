import { describe, expect, it } from 'vitest';
import { ascii, badgeBoard, badgeHeld, MAX_BYTES, shortName, wireBytes } from './badge';
import type { Board, Game, Mkt, Score } from './gd/types';

const NOW = Date.UTC(2026, 11, 18, 14, 0);
const mkt = (id: string, team: string | null, yes: number | null, no: number | null, result: string | null = null): Mkt => ({
  id, eventId: id.split('-')[0], title: team ?? 'Draw', type: 'moneyline', line: null, status: 'open', result, closeTime: null, resolveAt: null,
  team: team ? { name: team, abbr: null, logo: null, color: null } : null,
  price: { buyYes: yes, sellYes: yes != null ? yes - 0.01 : null, buyNo: no, sellNo: no != null ? no - 0.01 : null },
  yesLabel: team ?? 'Draw', noLabel: null, rules: '', combo: null,
});
let n = 0;
function game(p: { left: string; right: string; abbr?: [string, string]; live?: boolean; inHours?: number; draw?: boolean; sport?: string; volumeUsd?: number; noPrice?: boolean }): Game {
  const id = `G${++n}`;
  const winner = [mkt(`${id}-L`, p.left, p.noPrice ? null : 0.55, 0.47), mkt(`${id}-R`, p.right, 0.46, 0.56)];
  if (p.draw) winner.splice(1, 0, mkt(`${id}-D`, null, 0.25, 0.77));
  return {
    id, league: 'epl', leagueName: 'EPL', sport: p.sport ?? 'Soccer', title: `${p.left} vs ${p.right}`,
    left: { name: p.left, abbr: p.abbr?.[0] ?? null, logo: null, color: null }, right: { name: p.right, abbr: p.abbr?.[1] ?? null, logo: null, color: null },
    beginAt: Math.round((NOW + (p.inHours ?? 2) * 3_600_000) / 1000), live: p.live ?? false, active: true, closeTime: null,
    volumeUsd: p.volumeUsd ?? 1000, image: null, winner, marketCount: 3, closeCondition: '',
  };
}
const score = (id: string, l: string, r: string, period = '2H', elapsed: string | null = '67', ended = false): Score => ({
  eventId: id, home: null, away: null, left: l, right: r, raw: `${l}-${r}`, period, elapsed, status: ended ? 'final' : 'running',
  live: !ended, ended, updatedAt: new Date(NOW).toISOString(), finishedAt: null,
});

describe('badge board', () => {
  it('puts live games first, busiest first, then the next to start, in left, draw, right order', () => {
    const later = game({ left: 'Getafe', right: 'Sevilla', inHours: 5 });
    const soon = game({ left: 'Arsenal', right: 'Chelsea', abbr: ['ARS', 'CHE'], inHours: 1, draw: true });
    const quiet = game({ left: 'Lakers', right: 'Celtics', live: true, sport: 'Basketball', volumeUsd: 10 });
    const busy = game({ left: 'NIP', right: 'NAVI', live: true, sport: 'Esports', volumeUsd: 9000 });
    const b: Board = { games: [later, soon, quiet, busy], scores: { [busy.id]: score(busy.id, '1', '0', '2/3', null) }, now: NOW };
    const out = badgeBoard(b);
    expect(out.g.map((g) => g.id)).toEqual([busy.id, quiet.id, soon.id, later.id]);
    expect(out.g[0]).toMatchObject({ live: 1, sc: '1-0', pd: 'Map 2 of 3' });
    expect(out.g[1]).toMatchObject({ live: 1, sc: '', pd: 'Live' });
    expect(out.g[2].s.map((s) => s.n)).toEqual(['ARS', 'Draw', 'CHE']);
    expect(out.g[2].s[0]).toMatchObject({ b: 550, x: 540 });
  });

  it('leaves out finished games, games far ahead and games without a price on every side', () => {
    const over = game({ left: 'A', right: 'B', live: true });
    const far = game({ left: 'C', right: 'D', inHours: 60 });
    const unpriced = game({ left: 'E', right: 'F', noPrice: true });
    const b: Board = { games: [over, far, unpriced], scores: { [over.id]: score(over.id, '2', '1', 'FT', null, true) }, now: NOW };
    expect(badgeBoard(b).g).toEqual([]);
  });

  it('stays under the badge answer size however many games there are', () => {
    const games = Array.from({ length: 80 }, (_, i) => game({ left: `Some Very Long Club Name ${i}`, right: `Another Long Club Name ${i}`, inHours: 1 + i / 10, draw: true }));
    const out = badgeBoard({ games, scores: {}, now: NOW });
    expect(out.g.length).toBeGreaterThan(3);
    expect(wireBytes(out)).toBeLessThanOrEqual(MAX_BYTES);
  });
});

describe('badge names', () => {
  it('writes plain ASCII', () => {
    expect(ascii('FC Famalicão Esports')).toBe('FC Famalicao Esports');
    expect(ascii('Bayern München', 6)).toBe('Bayern');
  });
  it('uses the abbreviation, a player surname, or a short name', () => {
    expect(shortName('Los Angeles Lakers', 'lal', 'Basketball')).toBe('LAL');
    expect(shortName('Stefano Travaglia', null, 'Tennis')).toBe('Travaglia');
    expect(shortName('Getafe', null, 'Soccer')).toBe('Getafe');
    expect(shortName('Manchester City', null, 'Soccer')).toBe('Manchester');
  });
});

describe('badge held bets', () => {
  it('gives the sell price while open and 1000 or 0 once settled', () => {
    const g = game({ left: 'A', right: 'B', live: true });
    const live = badgeHeld({ game: g, markets: [], score: score(g.id, '1', '0'), now: NOW }, new Set([g.winner[0].id]));
    expect(live).toMatchObject({ sc: '1-0', pd: "67'", live: 1, end: 0 });
    expect(live.s[g.winner[0].id]).toEqual({ x: 540, r: null });

    const done = { ...g, winner: [mkt(`${g.id}-L`, 'A', 0.99, 0.01, 'yes'), mkt(`${g.id}-R`, 'B', 0.01, 0.99, 'no')] };
    const fin = badgeHeld({ game: done, markets: [], score: score(g.id, '2', '0', 'FT', null, true), now: NOW }, new Set(done.winner.map((m) => m.id)));
    expect(fin).toMatchObject({ pd: 'Final', live: 0, end: 1 });
    expect(fin.s[done.winner[0].id]).toEqual({ x: 1000, r: 1 });
    expect(fin.s[done.winner[1].id]).toEqual({ x: 0, r: 0 });
  });
});
