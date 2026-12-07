import { describe, expect, it } from 'vitest';
import { evaluate, minuteOf, ruleText, whenIn, STALE_SCORE_MS, type Budget, type Rule, type Snapshot } from './rule';

const budget: Budget = { perBet: 5, daily: 20, usedToday: 0, lossesToday: 0, stopAfter: 2 };
// Arsenal (left) 0-1 down in minute 23, score ten seconds old, odds 2.60.
const behind: Snapshot = { open: true, ended: false, price: 1 / 2.6, left: 0, right: 1, minute: 23, live: true, scoreAgeMs: 10_000 };
const rule: Rule = { below: 0.5, amount: 5, when: { kind: 'behind', side: 'left', beforeMinute: 70 } };

describe('evaluate', () => {
  it('bets when the team is behind, the score is fresh and the odds are good enough', () => {
    expect(evaluate(rule, behind, budget).act).toBe('bet');
  });
  it('waits while they are level or ahead', () => {
    const v = evaluate(rule, { ...behind, left: 1, right: 1 }, budget);
    expect(v).toMatchObject({ act: 'wait', code: 'not-behind' });
  });
  it('counts a team already behind when the rule is made', () => {
    expect(evaluate(rule, { ...behind, minute: 2 }, budget).act).toBe('bet');
  });
  it('does not bet below the odds asked for, and says why', () => {
    const v = evaluate(rule, { ...behind, price: 1 / 1.8 }, budget);
    expect(v).toMatchObject({ act: 'wait', code: 'odds' });
    expect(v.why).toContain('1.80');
  });
  it('does not bet on a stale or missing score', () => {
    expect(evaluate(rule, { ...behind, scoreAgeMs: STALE_SCORE_MS + 1 }, budget)).toMatchObject({ act: 'wait', code: 'stale-score' });
    expect(evaluate(rule, { ...behind, scoreAgeMs: null }, budget)).toMatchObject({ act: 'wait', code: 'stale-score' });
    expect(evaluate(rule, { ...behind, live: false }, budget)).toMatchObject({ act: 'wait', code: 'not-live' });
  });
  it('stops when the market is closed or the game is over', () => {
    expect(evaluate(rule, { ...behind, open: false }, budget)).toMatchObject({ act: 'stop', code: 'closed' });
    expect(evaluate(rule, { ...behind, ended: true }, budget)).toMatchObject({ act: 'stop', code: 'closed' });
  });
  it('stops once the minute has passed, behind or not', () => {
    expect(evaluate(rule, { ...behind, minute: 70 }, budget)).toMatchObject({ act: 'stop', code: 'too-late' });
    expect(evaluate(rule, { ...behind, minute: 81, left: 1, right: 1 }, budget)).toMatchObject({ act: 'stop', code: 'too-late' });
  });
  it('refuses a stake over the per bet limit', () => {
    expect(evaluate({ ...rule, amount: 10 }, behind, budget)).toMatchObject({ act: 'stop', code: 'over-per-bet' });
  });
  it('waits when the bet would pass the daily budget, to the dollar', () => {
    expect(evaluate(rule, behind, { ...budget, usedToday: 15 }).act).toBe('bet');
    expect(evaluate(rule, behind, { ...budget, usedToday: 16 })).toMatchObject({ act: 'wait', code: 'budget' });
  });
  it('stops after the losses limit', () => {
    expect(evaluate(rule, behind, { ...budget, lossesToday: 2 })).toMatchObject({ act: 'stop', code: 'losses' });
  });
  it('waits when nobody offers the side', () => {
    expect(evaluate(rule, { ...behind, price: null }, budget)).toMatchObject({ act: 'wait', code: 'no-offer' });
  });
  it('a plain odds rule needs no score', () => {
    const plain: Rule = { below: 0.5, amount: 5 };
    expect(evaluate(plain, { ...behind, live: false, left: null, right: null, scoreAgeMs: null }, budget).act).toBe('bet');
  });
});

describe('whenIn', () => {
  it('reads the supported condition', () => {
    expect(whenIn('Back Arsenal if they go a goal behind')).toEqual({});
    expect(whenIn('$5 on Arsenal if they fall behind before the 70th minute, at 2.0 or better')).toEqual({ beforeMinute: 70 });
    expect(whenIn('back sevilla when they are trailing')).toEqual({});
  });
  it('has no condition for a plain odds request', () => {
    expect(whenIn('Back Barcelona at 2.50 or better')).toBeNull();
    expect(whenIn('$5 on the Heat when the odds reach 3')).toBeNull();
    expect(whenIn('Back Barcelona if they drop under 40¢')).toBeNull();
  });
  it('flags a condition it does not support', () => {
    expect(whenIn('Back Arsenal if Saka scores')).toBe('unsupported');
    expect(whenIn('bet on Chelsea when it rains')).toBe('unsupported');
  });
});

describe('helpers', () => {
  it('reads the minute from a clock', () => {
    expect(minuteOf('63')).toBe(63);
    expect(minuteOf("45+2'")).toBe(45);
    expect(minuteOf(null)).toBeNull();
  });
  it('says the rule in one sentence', () => {
    expect(ruleText(rule, 'Arsenal')).toBe('$5 on Arsenal if they are behind before minute 70, at odds 2.00 or better. Once.');
  });
});
