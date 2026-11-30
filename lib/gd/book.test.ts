import { describe, expect, it } from 'vitest';
import { exposure, settled, summarise } from './book';
import type { Game, Mkt, Position } from './types';

const mkt = (id: string, title: string): Mkt => ({
  id, eventId: 'G1', title, type: 'moneyline', line: null, status: 'open', result: null, closeTime: null, resolveAt: null, team: null,
  price: { buyYes: 0.5, sellYes: 0.49, buyNo: 0.5, sellNo: 0.49 }, yesLabel: title, noLabel: null, rules: '', combo: null,
});

const game = (id: string, sport: string, winners: string[]): Game => ({
  id, league: 'x', leagueName: 'X', sport, title: 'A vs. B', left: { name: 'A', abbr: null, logo: null, color: null }, right: { name: 'B', abbr: null, logo: null, color: null },
  beginAt: null, live: true, active: true, closeTime: null, volumeUsd: 0, image: null, winner: winners.map((w) => mkt(w, w)), marketCount: winners.length, closeCondition: '',
});

let n = 0;
const pos = (o: Partial<Position> & Pick<Position, 'marketId' | 'isYes' | 'costUsd' | 'payoutUsd'>): Position => ({
  pubkey: `p${n++}`, eventId: 'G1', contracts: o.payoutUsd, valueUsd: o.costUsd, avgPrice: null, markPrice: null, sellPrice: null, pnlUsd: 0, feesUsd: 0,
  claimable: false, claimed: false, claimedUsd: 0, openedAt: 0, settlementDate: null, marketTitle: o.marketId, marketStatus: 'open', marketResult: null,
  eventTitle: null, category: 'sports', closeTime: null, ...o,
});

describe('exposure', () => {
  const g = game('G1', 'Soccer', ['A', 'DRAW', 'B']);

  it('one side: best is the payout, worst is nothing', () => {
    const x = exposure(g, [pos({ marketId: 'A', isYes: true, costUsd: 4, payoutUsd: 10 })]);
    expect(x.cost).toBe(4);
    expect(x.best).toBe(10);
    expect(x.worst).toBe(0);
  });

  it('YES on both teams pays once, never twice; the draw loses both', () => {
    const x = exposure(g, [
      pos({ marketId: 'A', isYes: true, costUsd: 5, payoutUsd: 10 }),
      pos({ marketId: 'B', isYes: true, costUsd: 3, payoutUsd: 6 }),
    ]);
    expect(x.best).toBe(10);
    expect(x.worst).toBe(0);
  });

  it('NO on the draw pays when either team wins', () => {
    const x = exposure(g, [pos({ marketId: 'DRAW', isYes: false, costUsd: 7, payoutUsd: 10 })]);
    expect(x.best).toBe(10);
    expect(x.worst).toBe(0);
  });

  it('a full hedge across all three results has a floor', () => {
    const x = exposure(g, [
      pos({ marketId: 'A', isYes: true, costUsd: 4, payoutUsd: 10 }),
      pos({ marketId: 'DRAW', isYes: true, costUsd: 3, payoutUsd: 10 }),
      pos({ marketId: 'B', isYes: true, costUsd: 3, payoutUsd: 10 }),
    ]);
    expect(x.best).toBe(10);
    expect(x.worst).toBe(10);
  });

  it('other markets count in the best case only', () => {
    const x = exposure(g, [
      pos({ marketId: 'A', isYes: true, costUsd: 4, payoutUsd: 10 }),
      pos({ marketId: 'TOTAL-O', isYes: true, costUsd: 2, payoutUsd: 4 }),
    ]);
    expect(x.best).toBe(14);
    expect(x.worst).toBe(0);
  });

  it('settled and claimed positions are not in play', () => {
    const x = exposure(g, [
      pos({ marketId: 'A', isYes: true, costUsd: 4, payoutUsd: 10, claimable: true }),
      pos({ marketId: 'B', isYes: true, costUsd: 2, payoutUsd: 5, marketResult: 'no' }),
    ]);
    expect(x.legs).toHaveLength(0);
    expect(x.cost).toBe(0);
  });
});

describe('summarise and settled', () => {
  it('adds games up and splits by sport, biggest stake first', () => {
    const g1 = game('G1', 'Soccer', ['A', 'B']);
    const g2 = game('G2', 'Basketball', ['C', 'D']);
    const s = summarise([g1, g2], [
      pos({ marketId: 'A', isYes: true, costUsd: 2, payoutUsd: 4 }),
      pos({ eventId: 'G2', marketId: 'C', isYes: true, costUsd: 6, payoutUsd: 9 }),
    ]);
    expect(s.games.map((x) => x.game.id)).toEqual(['G2', 'G1']);
    expect(s.cost).toBe(8);
    expect(s.best).toBe(13);
    expect(s.bySport[0]).toEqual({ sport: 'Basketball', cost: 6, share: 0.75 });
  });

  it('wins, losses and what is still to claim', () => {
    const r = settled([
      pos({ marketId: 'A', isYes: true, costUsd: 4, payoutUsd: 10, claimable: true }),
      pos({ marketId: 'B', isYes: true, costUsd: 3, payoutUsd: 7, claimed: true, claimedUsd: 7 }),
      pos({ marketId: 'C', isYes: true, costUsd: 5, payoutUsd: 9, marketResult: 'no' }),
      pos({ marketId: 'D', isYes: true, costUsd: 1, payoutUsd: 2 }),
    ]);
    expect(r.wonUsd).toBe(17);
    expect(r.lostUsd).toBe(5);
    expect(r.claimableUsd).toBe(10);
  });
});
