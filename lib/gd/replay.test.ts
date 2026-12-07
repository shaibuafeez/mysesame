import { describe, expect, it } from 'vitest';
import { replayRule, runReplay } from './replay';

const budget = { perBet: 5, daily: 20, usedToday: 0, lossesToday: 0, stopAfter: 2 };
const play = (text: string, b = budget) => { const p = replayRule(text); if (!p.ok) throw new Error(p.why); return runReplay(p.rule, b, 90, p.side); };

describe('the replay', () => {
  it('bets once when Arsenal go behind, and never again', () => {
    const r = play('$5 on Arsenal if they go behind before the 70th minute, at 2.0 or better');
    expect(r.placedAt).toBe(24);
    expect(r.used).toBe(5);
    expect(r.lines.filter((l) => l.tone === 'bet')).toHaveLength(1);
  });
  it('does not bet when the odds asked for never come', () => {
    const r = play('$5 on Arsenal if they go behind before the 70th minute, at 3.0 or better');
    expect(r.placedAt).toBeNull();
    expect(r.lines.some((l) => l.text.includes('3.00 or better'))).toBe(true);
  });
  it('does not bet when the budget is used', () => {
    expect(play('$5 on Arsenal if they go behind', { ...budget, usedToday: 20 }).placedAt).toBeNull();
  });
  it('plays a plain odds rule, for either team', () => {
    expect(play('Back Arsenal at 2.5 or better').placedAt).toBe(24);
    expect(play('Back Chelsea at 4 or better').placedAt).toBe(0);
  });
  it('refuses what the real agent would refuse', () => {
    expect(replayRule('Back Arsenal if Saka scores')).toMatchObject({ ok: false });
    expect(replayRule('$2 on Arsenal if they go behind')).toMatchObject({ ok: false });
    expect(replayRule('Back Arsenal')).toMatchObject({ ok: false });
  });
});
