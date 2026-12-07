import { describe, expect, it } from 'vitest';
import { rank, type Signals } from './rank';
import type { Game, Mkt, Score } from './types';

const NOW = Date.UTC(2026, 10, 30, 18, 0);
const mkt = (id: string, yes: number, no: number): Mkt => ({
  id, eventId: id, title: id, type: 'moneyline', line: null, status: 'open', result: null, closeTime: null, resolveAt: null, team: null,
  price: { buyYes: yes, sellYes: yes - 0.01, buyNo: no, sellNo: no - 0.01 }, yesLabel: 'Yes', noLabel: 'No', rules: '', combo: null,
});
let n = 0;
function game(p: Omit<Partial<Game>, 'left' | 'right'> & { left: string; right: string; inHours?: number }): Game {
  const id = `G${++n}`;
  return {
    id, league: p.league ?? 'EPL', leagueName: p.leagueName ?? 'Premier League', sport: p.sport ?? 'Soccer', title: `${p.left} vs ${p.right}`,
    left: { name: p.left, abbr: null, logo: null, color: null }, right: { name: p.right, abbr: null, logo: null, color: null },
    beginAt: Math.round((NOW + (p.inHours ?? 2) * 3_600_000) / 1000), live: p.live ?? false, active: true, closeTime: null,
    volumeUsd: p.volumeUsd ?? 10_000, image: null, winner: p.winner ?? [mkt(`${id}-a`, 0.55, 0.47), mkt(`${id}-b`, 0.46, 0.56)],
    marketCount: 10, closeCondition: '',
  };
}
const sig = (s: Partial<Signals>): Signals => ({
  teams: new Set(), starred: new Set(), held: new Set(), dismissed: new Set(), leagueBets: new Map(), sportBets: new Map(),
  peopleBets: new Map(), teamNames: new Map(), ...s,
});

describe('For you ranking', () => {
  const arsenal = game({ left: 'Arsenal', right: 'Chelsea' });
  const lakers = game({ left: 'Lakers', right: 'Celtics', sport: 'Basketball', league: 'NBA', leagueName: 'NBA', live: true });
  const liga = game({ left: 'Getafe', right: 'Sevilla', league: 'LIGA', leagueName: 'La Liga' });
  const busy = game({ left: 'NIP', right: 'NAVI', sport: 'Esports', league: 'CS', leagueName: 'Counter-Strike', live: true, volumeUsd: 900_000 });
  const far = game({ left: 'Arsenal', right: 'Spurs', inHours: 72 });
  const ended = game({ left: 'Arsenal', right: 'Leeds', live: true });
  const games = [arsenal, lakers, liga, busy, far, ended];
  const scores: Record<string, Score | undefined> = { [ended.id]: { ended: true } as Score };

  it('puts a followed team in Your teams with its name as the reason', () => {
    const r = rank(games, scores, sig({ teams: new Set(['Soccer:arsenal']), teamNames: new Map([['Soccer:arsenal', 'Arsenal']]) }), NOW);
    expect(r.teams.map((x) => x.game.id)).toEqual([arsenal.id]);
    expect(r.teams[0].reason).toBe('You follow Arsenal');
  });

  it('filters finished games, games more than 48 h away, held and dismissed games', () => {
    const r = rank(games, scores, sig({ teams: new Set(['Soccer:arsenal']), held: new Set([lakers.id]), dismissed: new Set([liga.id]) }), NOW);
    const all = Object.values(r).flat().map((x) => x.game.id);
    expect(all).not.toContain(ended.id);
    expect(all).not.toContain(far.id);
    expect(all).not.toContain(lakers.id);
    expect(all).not.toContain(liga.id);
  });

  it('shows a followed team\'s next game even when it is days away, but only its next one', () => {
    const r = rank(games, scores, sig({ teams: new Set(['Soccer:spurs']), teamNames: new Map([['Soccer:spurs', 'Spurs']]) }), NOW);
    expect(r.teams.map((x) => x.game.id)).toEqual([far.id]);
    const later = game({ left: 'Spurs', right: 'Leeds', inHours: 120 });
    const r2 = rank([...games, later], scores, sig({ teams: new Set(['Soccer:spurs']) }), NOW);
    expect(r2.teams.map((x) => x.game.id)).toEqual([far.id]);
  });

  it('puts games your people bet on in Your people, naming one person', () => {
    const r = rank(games, scores, sig({ peopleBets: new Map([[lakers.id, { names: ['Brave Otter'], count: 1 }]]) }), NOW);
    expect(r.people[0].game.id).toBe(lakers.id);
    expect(r.people[0].reason).toBe('Brave Otter bet on this');
  });

  it('uses bet history for Because you bet, and the rest is Busy right now', () => {
    const r = rank(games, scores, sig({ leagueBets: new Map([['LIGA', 3]]), sportBets: new Map([['Soccer', 3]]) }), NOW);
    expect(r.because[0].game.id).toBe(liga.id);
    expect(r.because[0].reason).toBe('You bet on La Liga');
    expect(r.busy.map((x) => x.game.id)).toContain(busy.id);
  });

  it('a followed team outranks a busy game, and a thin book is never suggested', () => {
    const thin = game({ left: 'Arsenal', right: 'Fulham', winner: [mkt('t1', 0.7, 0.5)] });
    const r = rank([...games, thin], scores, sig({ teams: new Set(['Soccer:arsenal']) }), NOW);
    expect(r.teams.map((x) => x.game.id)).not.toContain(thin.id);
    expect(r.teams[0].score).toBeGreaterThan(r.busy[0]?.score ?? 0);
  });
});
