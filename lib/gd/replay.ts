// The agent's replay: a made-up football match and a runner that plays a rule through it with the
// real decision function (evaluate, lib/gd/rule.ts). Shared by the Agent page and by the AI
// connector's replay_rule tool, so a person and an AI app see the same thing. Pure and simulated:
// no real game, no real price, no money, nothing written anywhere.

import { evaluate, whenIn, type Budget, type Rule, type Snapshot, type Verdict } from './rule';

export const REPLAY_FLAG = 'Replay. Simulated events, no real funds.';
export const REPLAY_TEAMS = { left: 'Arsenal', right: 'Chelsea' } as const;

/** The scripted match, Arsenal (left) v Chelsea. Each entry holds from its minute on; `odds` are
 *  Arsenal's, `oddsRight` Chelsea's. */
export const SCRIPT: { minute: number; left: number; right: number; odds: number; oddsRight: number; note?: string }[] = [
  { minute: 0, left: 0, right: 0, odds: 1.9, oddsRight: 4.2, note: 'Kick off' },
  { minute: 24, left: 0, right: 1, odds: 2.6, oddsRight: 2.4, note: 'Chelsea score' },
  { minute: 58, left: 1, right: 1, odds: 2.1, oddsRight: 4.8, note: 'Arsenal score' },
  { minute: 81, left: 2, right: 1, odds: 1.25, oddsRight: 15, note: 'Arsenal score' },
  { minute: 90, left: 2, right: 1, odds: 1.02, oddsRight: 60, note: 'Full time' },
];
export const scriptAt = (minute: number) => [...SCRIPT].reverse().find((e) => e.minute <= minute)!;

export interface ReplayLine { minute: number; text: string; tone: 'bet' | 'skip' | 'info' }
export interface ReplayRun { lines: ReplayLine[]; placedAt: number | null; verdict: Verdict | null; used: number; over: boolean }

/** Plays the script up to a minute the way the engine would: one check a minute, the bet placed
 *  once, the budget used by it. `side` is the team the rule backs. */
export function runReplay(rule: Rule, budget: Budget, upTo: number, side: 'left' | 'right' = 'left'): ReplayRun {
  const lines: ReplayLine[] = [];
  let placedAt: number | null = null, last = '', verdict: Verdict | null = null, used = budget.usedToday, over = false;
  for (let m = 0; m <= upTo; m++) {
    const e = scriptAt(m);
    if (SCRIPT.some((x) => x.minute === m && x.note)) lines.push({ minute: m, text: `${e.note}. ${e.left}-${e.right}.`, tone: 'info' });
    if (over) continue;
    if (placedAt != null) { if (m === placedAt + 1) lines.push({ minute: m, text: 'Nothing more: the rule places once.', tone: 'info' }); continue; }
    const snap: Snapshot = { open: m < 90, ended: m >= 90, price: 1 / (side === 'left' ? e.odds : e.oddsRight), left: e.left, right: e.right, minute: m, live: true, scoreAgeMs: 5_000 };
    verdict = evaluate(rule, snap, { ...budget, usedToday: used });
    if (verdict.act === 'bet') { placedAt = m; used += rule.amount; lines.push({ minute: m, text: `Bet placed in the replay: ${verdict.why}`, tone: 'bet' }); }
    else if (verdict.why !== last && !(verdict.act === 'wait' && verdict.code === 'not-behind')) { lines.push({ minute: m, text: verdict.why, tone: 'skip' }); if (verdict.act === 'stop') over = true; }
    last = verdict.why;
  }
  return { lines, placedAt, verdict, used, over };
}

/** A rule for the replay from plain words ("$5 on Arsenal if they go behind before the 70th minute,
 *  at 2.0 or better"). Only what the real agent supports; anything else is an error, in words. */
export function replayRule(text: string): { ok: true; rule: Rule; side: 'left' | 'right'; pick: string } | { ok: false; why: string } {
  const t = text.trim();
  const side: 'left' | 'right' = /chelsea/i.test(t) && !/arsenal/i.test(t) ? 'right' : 'left';
  const cond = whenIn(t);
  if (cond === 'unsupported') return { ok: false, why: 'The agent can wait for odds, or for a team to go behind. That condition is not supported.' };
  const amt = /\$\s?(\d+(?:\.\d{1,2})?)/.exec(t);
  const amount = amt ? Number(amt[1]) : 5;
  if (!(amount >= 5)) return { ok: false, why: 'The smallest bet is $5.' };
  const rest = t.replace(/\$\s?\d+(?:\.\d{1,2})?/g, ' ').replace(/before (?:the )?\d{1,3}(?:st|nd|rd|th)?(?: minute| min|')?/gi, ' ');
  const o = /(?:odds(?:\s+of)?|at|@|reach(?:es)?)\s*(\d{1,3}(?:\.\d{1,2})?)/i.exec(rest) ?? /(\d{1,3}(?:\.\d{1,2})?)\s*(?:or better|or more|\+)/i.exec(rest);
  const min = o ? Number(o[1]) : null;
  if (min != null && !(min >= 1.01 && min <= 100)) return { ok: false, why: 'Odds go from 1.01 to 100.' };
  if (!cond && min == null) return { ok: false, why: 'Give a condition or odds, like "if they go behind" or "at 2.50 or better".' };
  const rule: Rule = { below: min != null ? 1 / min : 0.99, amount, ...(cond ? { when: { kind: 'behind' as const, side, ...(cond.beforeMinute != null ? { beforeMinute: cond.beforeMinute } : {}) } } : {}) };
  return { ok: true, rule, side, pick: REPLAY_TEAMS[side] };
}
