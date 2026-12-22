// The betting agent: a helper that places bets for someone inside limits they set.
//
// Two kinds of limit, and the screens must never blur them:
//   - Solana enforces the daily allowance and where the money can go. The person's Swig wallet gives
//     the agent a role that can move at most `daily` USDC per day, and only into the agent's own
//     betting pocket (proven against Swig's mainnet program in spikes/swig/allowance.mjs).
//   - Sesame's agent follows the rest: per-bet size, which sports, and stopping after losses.
//
// Shared by the website, the iPhone app (via metro's watchFolders) and the server routes, so this
// file holds only types and pure helpers: no fetch, no React, no Node.

import type { Game } from './types';
import { oddsText } from './odds';
import { whenIn, type RuleWhen } from './rule';

/** New real-money agents. Off since 22 December 2026, when the Sesame Limits program was closed on
 *  mainnet: no new agent can be set up and no badge can be paired. Agents already on (Swig wallets)
 *  keep working, and their owners can still pause them and take their money back. */
export const REAL_AGENTS = false;
export const AGENTS_OFF = 'Real-money agents are off for now.';

export type AgentSport = 'football' | 'basketball' | 'tennis' | 'esports';

export const SPORTS: { id: AgentSport; label: string; venue: string }[] = [
  { id: 'football', label: 'Football', venue: 'Soccer' },
  { id: 'basketball', label: 'Basketball', venue: 'Basketball' },
  { id: 'tennis', label: 'Tennis', venue: 'Tennis' },
  // No esports for the agent: esports bets go to Jupiter (lib/gd/venue.ts), and the agent's path has
  // not been checked there.
];

export interface AgentRules {
  /** Dollars a day the agent may move into its pocket. Enforced on Solana. */
  daily: number;
  /** Most on one bet. Agent rule. */
  perBet: number;
  games: AgentSport[];
  /** Stop for the day after this many losing bets. Agent rule. */
  stopAfter: number;
}

export const DAILY_CHOICES = [20, 50, 100] as const;
/** Jupiter Predict's smallest bet is $5. */
export const PER_BET_CHOICES = [5, 10, 20] as const;
export const STOP_CHOICES = [1, 2, 3] as const;
/** New agents start at the lowest limits; the person raises them. */
export const DEFAULT_RULES: AgentRules = { daily: 20, perBet: 5, games: ['football'], stopAfter: 2 };

export type OrderStatus = 'waiting' | 'placed' | 'cancelled' | 'blocked' | 'expired';

/** "Back Barcelona at 2.50 or better": a bet the agent places when the odds get there. `below` is
 *  the buy price that matches those odds (odds of 2.50 is a price of 0.40 or less). */
export interface AgentOrder {
  id: string;
  createdAt: number;
  gameId: string;
  gameTitle: string;
  marketId: string;
  /** The side's name as shown on the board ("Barcelona"). */
  pick: string;
  /** Place the bet once the price is at or below this (0 to 1). */
  below: number;
  amount: number;
  status: OrderStatus;
  /** Where it came from: typed in Sesame, an AI app through the MCP link, a post on X, or the
   *  Solana Breakpoint badge. */
  via: 'sesame' | AgentAppId | 'x' | 'badge';
  placedAt?: number;
  price?: number;
  signature?: string;
  /** Why it was blocked, in plain words. */
  note?: string;
  /** A score condition: place it only if the backed team is behind (lib/gd/rule.ts). */
  when?: RuleWhen;
}

export type AgentEventKind = 'on' | 'paused' | 'resumed' | 'rules' | 'order' | 'cancelled' | 'placed' | 'blocked' | 'app';

export interface AgentEvent {
  id: string;
  at: number;
  kind: AgentEventKind;
  text: string;
  /** A Solana transaction to show as a receipt. */
  signature?: string;
}

export type AgentAppId = 'claude' | 'chatgpt' | 'grok';
export const APPS: { id: AgentAppId; name: string }[] = [
  { id: 'claude', name: 'Claude' },
  { id: 'chatgpt', name: 'ChatGPT' },
  { id: 'grok', name: 'Grok' },
];

/** What the screens get. Money in dollars; times in ms since epoch. */
export interface AgentView {
  owner: string;
  /** none: never set up. setup: approved in Sesame but the Swig transaction is not on chain yet. */
  status: 'none' | 'setup' | 'on' | 'paused';
  rules: AgentRules;
  autoBet: boolean;
  /** The person's Swig wallet and the agent's pocket, once set up. */
  swig: { address: string; wallet: string; pocket: string } | null;
  /** The Solana program that enforces the limits (ours, or Swig's for older agents), with explorer
   *  links to the program and to this person's limits account. Null before setup. */
  enforcer?: { kind: 'limits' | 'swig'; program: string; account: string; programUrl: string; accountUrl: string } | null;
  usedToday: number;
  refillsAt: number | null;
  /** USDC sitting in the agent's pocket right now (read from Solana). Null when unknown. */
  pocketUsd: number | null;
  orders: AgentOrder[];
  events: AgentEvent[];
  apps: { id: AgentAppId; connectedAt: number | null }[];
  /** Last characters of the private MCP link, for display. Null when no link exists yet. */
  linkTail: string | null;
  /** The Solana Breakpoint badge paired to the agent, and when the pairing runs out (ms). */
  badge?: { id: string; until: number } | null;
  /** Bet from X: the account to post at, and this person's linked X account. Absent when X is off. */
  x?: { relay: string; handle: string | null };
  now: number;
}

/** The exact text a wallet signs to open its agent (checked on the server). */
/** What your wallet signs to sign in to Sesame's own features (the agent, live rooms). */
export const signInText = (owner: string, iso: string) => `Sign in to Sesame\nWallet: ${owner}\nTime: ${iso}`;

export const leftToday = (v: Pick<AgentView, 'rules' | 'usedToday'>) => Math.max(0, v.rules.daily - v.usedToday);

export const sportOf = (g: Pick<Game, 'sport'>): AgentSport | null =>
  SPORTS.find((s) => s.venue.toLowerCase() === g.sport.toLowerCase())?.id ?? null;

export const losses = (n: number) => `${n} ${n === 1 ? 'loss' : 'losses'}`;
/** A price as decimal odds, the way the agent says it (a 0.40 price is "2.50"). */
export const oddsWord = (p: number) => oddsText(p);
export const usd = (n: number) => `$${Number.isInteger(n) ? n : n.toFixed(2)}`;

export function validRules(r: unknown): AgentRules | null {
  const o = r as Partial<AgentRules> | null;
  if (!o || typeof o !== 'object') return null;
  const daily = Number(o.daily), perBet = Number(o.perBet), stopAfter = Number(o.stopAfter);
  const games = Array.isArray(o.games) ? o.games.filter((g): g is AgentSport => SPORTS.some((s) => s.id === g)) : [];
  if (!(DAILY_CHOICES as readonly number[]).includes(daily)) return null;
  if (!(PER_BET_CHOICES as readonly number[]).includes(perBet) || perBet > daily) return null;
  if (!(STOP_CHOICES as readonly number[]).includes(stopAfter) || !games.length) return null;
  return { daily, perBet, games: [...new Set(games)], stopAfter };
}

// ── understanding a request ─────────────────────────────────────────────────────────────────────

export type AskResult =
  | { ok: true; order: Omit<AgentOrder, 'id' | 'createdAt' | 'status' | 'via'>; reply: string }
  | { ok: false; reply: string };

const norm = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N} ]/gu, ' ').replace(/\s+/g, ' ').trim();

/** What a side is called. Football winner markets say "Yes" and carry the team in the title, so the
 *  title (as the board shows it) comes first. */
export function sideLabel(m: Game['winner'][number]): string {
  if (/^draw$/i.test(m.title)) return 'Draw';
  return m.title || m.team?.name || m.yesLabel;
}

/** Which side of the game the words name: a team's full name, its short code, or any word of it. */
export function findSide(game: Game, words: string) {
  const w = norm(words);
  const sides = game.winner.filter((m) => m.price.buyYes != null || m.status === 'open');
  const names = (m: Game['winner'][number]) => [sideLabel(m), m.team?.name, /^yes$/i.test(m.yesLabel) ? null : m.yesLabel].filter((x): x is string => !!x).map(norm);
  const exact = sides.find((m) => names(m).includes(w) || (m.team?.abbr && norm(m.team.abbr) === w));
  if (exact) return exact;
  return sides.find((m) => names(m).some((label) =>
    label.includes(w) || w.includes(label) || label.split(' ').some((t) => t.length > 2 && w.split(' ').includes(t)))) ?? null;
}

/**
 * Reads requests like "Back Barcelona at 2.50 or better", "$3 on the Heat when the odds reach 3" or
 * "$5 on Sinner @ 2.1". Prices in cents still work ("under 40¢"). A bet with no odds ("put $5 on
 * Arsenal") takes the current odds or better.
 * Checks the agent's own rules; the daily allowance is checked again by Solana when it moves money.
 */
export function parseAsk(text: string, game: Game, view: Pick<AgentView, 'rules' | 'usedToday' | 'status'>): AskResult {
  const t = text.trim();
  if (!t) return { ok: false, reply: 'Tell me which side and the odds, like “Back Barcelona at 2.50 or better”.' };
  if (view.status !== 'on') return { ok: false, reply: view.status === 'paused' ? 'I’m paused. Turn me back on first.' : 'Turn me on first.' };

  const sport = sportOf(game);
  if (!sport || !view.rules.games.includes(sport)) {
    const allowed = SPORTS.filter((s) => view.rules.games.includes(s.id)).map((s) => s.label.toLowerCase()).join(', ');
    return { ok: false, reply: `This game isn’t on my list. I only bet on ${allowed}.` };
  }

  // A score condition ("if they go a goal behind"). One the agent does not know is refused, never
  // dropped: a bet placed without its condition is not the bet that was asked for.
  const cond = whenIn(t);
  if (cond === 'unsupported') return { ok: false, reply: 'I can wait for odds, or for a team to go behind. Try “Back Arsenal if they go a goal behind”.' };
  if (cond && sport !== 'football') return { ok: false, reply: 'I can only watch the score in football for now.' };

  const amt = /\$\s?(\d+(?:\.\d{1,2})?)/.exec(t) ?? /(\d+(?:\.\d{1,2})?)\s?(?:dollars|usd|bucks)\b/i.exec(t);
  const target = targetPrice(t);
  const amount = amt ? Number(amt[1]) : view.rules.perBet;

  // The side: whatever follows back / on / bet, up to "if", "under", "below" or a price.
  const sideWords = /(?:back|on|bet|take|pick)\s+(?:the\s+)?(.+?)(?:\s+(?:if|when|under|below|at|to win|for)\b|\s+\d|[,.!?]|$)/i.exec(t)?.[1] ?? t;
  const side = findSide(game, sideWords) ?? findSide(game, t);
  if (!side) {
    const names = game.winner.map(sideLabel).join(' or ');
    return { ok: false, reply: `Which side? ${names}.` };
  }
  const now = side.price.buyYes;
  if (target === 'bad') return { ok: false, reply: 'Odds go from 1.01 to 100, like “at 2.50 or better”.' };
  const below = target ?? now;
  if (below == null || below <= 0 || below >= 1) return { ok: false, reply: `Nobody is offering ${sideLabel(side)} right now. Give me odds, like “at 2.50 or better”.` };

  if (!(amount > 0)) return { ok: false, reply: 'How much? Say an amount, like “$5”.' };
  if (amount < 5) return { ok: false, reply: 'The smallest bet is $5.' };
  if (amount > view.rules.perBet) return { ok: false, reply: `That’s over your ${usd(view.rules.perBet)} per bet. Say ${usd(view.rules.perBet)} or less.` };
  const left = leftToday(view);
  if (amount > left) return { ok: false, reply: left > 0 ? `Only ${usd(left)} left today.` : 'Today’s limit is used. It refills tomorrow.' };

  if (cond) {
    const label = sideLabel(side);
    const which: 'left' | 'right' | null = label === game.left.name ? 'left' : label === game.right.name ? 'right' : null;
    if (!which) return { ok: false, reply: 'Name the team to watch, like “Back Arsenal if they go a goal behind”.' };
    // With no odds named, a team that goes behind gets longer odds, so any odds from 1.01 up are taken.
    const floor = target ?? 0.99;
    const mins = cond.beforeMinute != null ? ` before minute ${cond.beforeMinute}` : '';
    return {
      ok: true,
      order: { gameId: game.id, gameTitle: game.title, marketId: side.id, pick: label, below: floor, amount, when: { kind: 'behind', side: which, ...(cond.beforeMinute != null ? { beforeMinute: cond.beforeMinute } : {}) } },
      reply: `Done. ${usd(amount)} on ${label} if they are behind${mins}${target != null ? `, at odds ${oddsWord(floor)} or better` : ''}. Once.`,
    };
  }

  return {
    ok: true,
    order: { gameId: game.id, gameTitle: game.title, marketId: side.id, pick: sideLabel(side), below, amount },
    reply: target != null ? `Done. ${usd(amount)} on ${sideLabel(side)} when the odds reach ${oddsWord(below)}.` : `Done. ${usd(amount)} on ${sideLabel(side)} at ${oddsWord(below)} or better.`,
  };
}

/** One side of one game, chosen on a screen rather than typed (the badge): the same checks as
 *  parseAsk, with the side named by its market id and the bet placed at today's odds or better. */
export function askSide(marketId: string, amount: number, game: Game, view: Pick<AgentView, 'rules' | 'usedToday' | 'status'>): AskResult {
  if (view.status !== 'on') return { ok: false, reply: view.status === 'paused' ? 'Your agent is paused. Turn it back on in Sesame.' : 'Turn your agent on in Sesame first.' };
  const sport = sportOf(game);
  if (!sport || !view.rules.games.includes(sport)) {
    const allowed = SPORTS.filter((s) => view.rules.games.includes(s.id)).map((s) => s.label.toLowerCase()).join(', ');
    return { ok: false, reply: `Your agent only bets on ${allowed}.` };
  }
  const side = game.winner.find((m) => m.id === marketId);
  if (!side || side.status !== 'open') return { ok: false, reply: 'This side is closed for new bets.' };
  const below = side.price.buyYes;
  if (below == null || below <= 0 || below >= 1) return { ok: false, reply: 'Nobody is offering this side right now.' };
  if (!(amount >= 5)) return { ok: false, reply: 'The smallest bet is $5.' };
  if (amount > view.rules.perBet) return { ok: false, reply: `That is over your ${usd(view.rules.perBet)} per bet.` };
  const left = leftToday(view);
  if (amount > left) return { ok: false, reply: left > 0 ? `Only ${usd(left)} left today.` : 'Today’s limit is used. It refills tomorrow.' };
  const pick = sideLabel(side);
  return {
    ok: true,
    order: { gameId: game.id, gameTitle: game.title, marketId: side.id, pick, below, amount },
    reply: `${usd(amount)} on ${pick} at ${oddsWord(below)} or better.`,
  };
}

/** The price a request names, from odds ("at 2.50", "odds of 3", "@2.1", "2.5 or better") or, as
 *  before, from cents ("under 40¢", "35c"). Null when it names none; 'bad' for odds out of range. */
export function targetPrice(t: string): number | null | 'bad' {
  const c = /(\d{1,2})\s*(?:¢|c\b|cents?\b)/i.exec(t) ?? /(?:under|below|less than|drops? to|<)\s*(\d{1,2})(?![\d.])/i.exec(t);
  if (c) return Number(c[1]) / 100;
  const o = /(?:odds(?:\s+of)?|at|@|reach(?:es)?|hits?|over|above)\s*(\d{1,3}(?:\.\d{1,2})?)(?![\d.]|\s*(?:dollars|usd|bucks))/i.exec(t.replace(/\$\s?\d+(?:\.\d{1,2})?/g, ' '))
    ?? /(\d{1,3}(?:\.\d{1,2})?)\s*(?:or better|or more|\+)/i.exec(t.replace(/\$\s?\d+(?:\.\d{1,2})?/g, ' '));
  if (!o) return null;
  const odds = Number(o[1]);
  return odds >= 1.01 && odds <= 100 ? 1 / odds : 'bad';
}
