// A rule the agent follows, and the one function that decides what it does about it. Shared by the
// server's agent engine and the public replay on the Agent page, so the replay shows the real
// decision logic on scripted events, never a separate animation. Pure: no fetch, no clock, no keys.
//
// A rule is a waiting bet (side, stake, the worst odds to accept) with an optional score condition:
// "if they are behind", optionally "before the 70th minute". What "behind" means, exactly: the
// backed team has fewer goals than the other side at the moment of the check. If they are already
// behind when the rule is made, the condition is already met, and the reply says so.
//
// Money here is whole dollars for stakes and budgets (the agent only takes $5, $10, $20 stakes) and
// a price from 0 to 1 for odds. Token accounting is done by the venue and the limits program.

export interface RuleWhen {
  kind: 'behind';
  /** Which side of the game the backed team is. */
  side: 'left' | 'right';
  /** Only before this minute of the match (the 70th minute is 70). */
  beforeMinute?: number;
}

export interface Rule {
  /** Buy price at or below which the bet may be placed (odds of 2.00 is 0.50). */
  below: number;
  amount: number;
  when?: RuleWhen;
}

/** What is known about the game at one moment. */
export interface Snapshot {
  /** The market is open for betting. */
  open: boolean;
  ended: boolean;
  /** Buy price of the backed side now; null when nobody is offering it. */
  price: number | null;
  left: number | null;
  right: number | null;
  /** Minute of the match; null before kickoff or when the feed gives none. */
  minute: number | null;
  live: boolean;
  /** How old the score is, in ms; null when there is no score. */
  scoreAgeMs: number | null;
}

export interface Budget {
  perBet: number;
  daily: number;
  usedToday: number;
  /** Losing bets today, and how many stop the agent. */
  lossesToday: number;
  stopAfter: number;
}

export type Verdict =
  | { act: 'bet'; why: string }
  /** Nothing to do yet: keep watching. */
  | { act: 'wait'; why: string; code: 'not-live' | 'stale-score' | 'not-behind' | 'odds' | 'no-offer' | 'budget' }
  /** The rule is over without a bet. */
  | { act: 'stop'; why: string; code: 'closed' | 'too-late' | 'over-per-bet' | 'losses' };

/** A score older than this while a game is live is not trusted for a bet. */
export const STALE_SCORE_MS = 3 * 60_000;
const odds = (p: number) => (1 / p).toFixed(2);
const usd = (n: number) => `$${Number.isInteger(n) ? n : n.toFixed(2)}`;

export function evaluate(rule: Rule, s: Snapshot, b: Budget): Verdict {
  if (s.ended || !s.open) return { act: 'stop', code: 'closed', why: 'The market closed before the rule was met.' };
  if (rule.amount > b.perBet) return { act: 'stop', code: 'over-per-bet', why: `${usd(rule.amount)} is over the ${usd(b.perBet)} per bet limit.` };

  const w = rule.when;
  if (w) {
    if (!s.live || s.left == null || s.right == null) return { act: 'wait', code: 'not-live', why: 'Waiting for the game to start.' };
    if (s.scoreAgeMs == null || s.scoreAgeMs > STALE_SCORE_MS) return { act: 'wait', code: 'stale-score', why: 'The score is out of date. No bet until it is fresh.' };
    const mine = w.side === 'left' ? s.left : s.right;
    const theirs = w.side === 'left' ? s.right : s.left;
    const behind = mine < theirs;
    if (w.beforeMinute != null && s.minute != null && s.minute >= w.beforeMinute && !behind) {
      return { act: 'stop', code: 'too-late', why: `Minute ${w.beforeMinute} passed without a bet. The rule is over.` };
    }
    if (w.beforeMinute != null && s.minute != null && s.minute >= w.beforeMinute && behind) {
      return { act: 'stop', code: 'too-late', why: `They went behind after minute ${w.beforeMinute}. Too late for this rule.` };
    }
    if (!behind) return { act: 'wait', code: 'not-behind', why: `Watching: ${mine}-${theirs}, not behind.` };
  }

  if (s.price == null || !(s.price > 0) || s.price >= 1) return { act: 'wait', code: 'no-offer', why: 'Nobody is offering this side right now.' };
  if (s.price > rule.below) return { act: 'wait', code: 'odds', why: `Odds are ${odds(s.price)}. The rule wants ${odds(rule.below)} or better.` };
  if (b.lossesToday >= b.stopAfter) return { act: 'stop', code: 'losses', why: `Stopped after ${b.stopAfter} losing ${b.stopAfter === 1 ? 'bet' : 'bets'} today.` };
  if (b.usedToday + rule.amount > b.daily) return { act: 'wait', code: 'budget', why: `Today's ${usd(b.daily)} budget is used. ${usd(Math.max(0, b.daily - b.usedToday))} left.` };
  return { act: 'bet', why: `${usd(rule.amount)} at odds ${odds(s.price)}.` };
}

/** The minute of a match from a feed's clock text ("63", "63:12", "45+2'"). */
export function minuteOf(elapsed: string | null | undefined): number | null {
  const m = /(\d{1,3})/.exec(elapsed ?? '');
  return m ? Number(m[1]) : null;
}

/** The rule in one plain sentence, for the review step and the history. */
export function ruleText(rule: Rule, pick: string): string {
  const w = rule.when;
  const cond = w ? ` if they are behind${w.beforeMinute != null ? ` before minute ${w.beforeMinute}` : ''}` : '';
  return `${usd(rule.amount)} on ${pick}${cond}, at odds ${odds(rule.below)} or better. Once.`;
}

/** The score condition in a request, if it names one this agent supports ("if they go a goal
 *  behind", "if they fall behind before the 70th minute"). 'unsupported' for a condition it does
 *  not know, so the request is refused rather than quietly placed without it. */
export function whenIn(text: string): { beforeMinute?: number } | null | 'unsupported' {
  const t = text.toLowerCase();
  if (!/\b(if|when|once)\b/.test(t)) return null;
  const behind = /\b(go|goes|going|fall|falls|are|is|get|gets)\s+(a goal |one goal |1 goal )?behind\b|\btrail(s|ing)?\b|\bconcede(s)? first\b|\blosing\b/.test(t);
  // "if they drop under 40c" and "when the odds reach 3" are price conditions, read elsewhere.
  if (!behind && /\b(if|when|once)\b[^,.]*(\bodds\b|\bdrops?\b|\bunder\b|\bbelow\b|\breach(es)?\b|\bhits?\b|\bprice\b|¢|\bcents?\b)/.test(t)) return null;
  if (!behind) return 'unsupported';
  const min = /before (?:the )?(\d{1,3})(?:st|nd|rd|th)?(?: minute| min|')?/.exec(t) ?? /(?:by|until) (?:the )?(\d{1,3})(?:st|nd|rd|th)? minute/.exec(t);
  const beforeMinute = min ? Number(min[1]) : undefined;
  return beforeMinute != null && beforeMinute >= 1 && beforeMinute <= 120 ? { beforeMinute } : {};
}
