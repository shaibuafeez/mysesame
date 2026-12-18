import { describe, expect, it } from 'vitest';
import { askSide, DEFAULT_RULES } from './agent';
import type { Game, Mkt } from './types';

const mkt = (id: string, team: string, yes: number | null, status = 'open'): Mkt => ({
  id, eventId: 'G1', title: team, type: 'moneyline', line: null, status, result: null, closeTime: null, resolveAt: null,
  team: { name: team, abbr: null, logo: null, color: null }, price: { buyYes: yes, sellYes: null, buyNo: null, sellNo: null },
  yesLabel: team, noLabel: `Not ${team}`, rules: '', combo: null,
});
const game: Game = {
  id: 'G1', league: 'epl', leagueName: 'Premier League', sport: 'Soccer', title: 'Arsenal vs Chelsea',
  left: { name: 'Arsenal', abbr: 'ARS', logo: null, color: null }, right: { name: 'Chelsea', abbr: 'CHE', logo: null, color: null },
  beginAt: null, live: true, active: true, closeTime: null, volumeUsd: 0, image: null,
  winner: [mkt('G1-A', 'Arsenal', 0.48), mkt('G1-C', 'Chelsea', null), mkt('G1-X', 'Spurs', 0.2, 'closed')], marketCount: 3, closeCondition: '',
};
const view = { status: 'on' as const, usedToday: 15, rules: { ...DEFAULT_RULES, daily: 20, perBet: 10, games: ['football' as const] } };

describe('a side picked on the badge', () => {
  it('becomes an order at the odds now or better', () => {
    const r = askSide('G1-A', 5, game, view);
    expect(r).toMatchObject({ ok: true, order: { gameId: 'G1', marketId: 'G1-A', pick: 'Arsenal', below: 0.48, amount: 5 } });
  });
  it('keeps the agent rules: on, its sports, $5 to the per-bet cap, what is left today', () => {
    expect(askSide('G1-A', 5, game, { ...view, status: 'paused' }).ok).toBe(false);
    expect(askSide('G1-A', 5, game, { ...view, rules: { ...view.rules, games: ['basketball'] } }).ok).toBe(false);
    expect(askSide('G1-A', 4, game, view)).toMatchObject({ ok: false, reply: 'The smallest bet is $5.' });
    expect(askSide('G1-A', 6, game, view).ok).toBe(false); // only $5 left today
    expect(askSide('G1-A', 5, game, { ...view, usedToday: 0, rules: { ...view.rules, perBet: 5 } }).ok).toBe(true);
    expect(askSide('G1-A', 10, game, { ...view, usedToday: 0, rules: { ...view.rules, perBet: 5 } }).ok).toBe(false);
  });
  it('refuses a side with no price, a closed side, or a market from another game', () => {
    expect(askSide('G1-C', 5, game, view).ok).toBe(false);
    expect(askSide('G1-X', 5, game, view).ok).toBe(false);
    expect(askSide('OTHER', 5, game, view).ok).toBe(false);
  });
});
