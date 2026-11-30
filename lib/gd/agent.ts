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

export type AgentSport = 'football' | 'basketball' | 'tennis' | 'esports';

export const SPORTS: { id: AgentSport; label: string; venue: string }[] = [
  { id: 'football', label: 'Football', venue: 'Soccer' },
  { id: 'basketball', label: 'Basketball', venue: 'Basketball' },
  { id: 'tennis', label: 'Tennis', venue: 'Tennis' },
  { id: 'esports', label: 'Esports', venue: 'Esports' },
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

/** "Back Barcelona if they drop under 40¢": a bet the agent places when the price gets there. */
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
  /** Where it came from: typed in Sesame, or an AI app through the MCP link. */
  via: 'sesame' | AgentAppId;
  placedAt?: number;
  price?: number;
  signature?: string;
  /** Why it was blocked, in plain words. */
  note?: string;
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
  now: number;
}

/** The exact text a wallet signs to open its agent (checked on the server). */
export const signInText = (owner: string, iso: string) => `Sesame agent\nWallet: ${owner}\nTime: ${iso}`;

export const leftToday = (v: Pick<AgentView, 'rules' | 'usedToday'>) => Math.max(0, v.rules.daily - v.usedToday);

export const sportOf = (g: Pick<Game, 'sport'>): AgentSport | null =>
  SPORTS.find((s) => s.venue.toLowerCase() === g.sport.toLowerCase())?.id ?? null;

export const losses = (n: number) => `${n} ${n === 1 ? 'loss' : 'losses'}`;
export const cents = (p: number) => `${Math.round(p * 100)}¢`;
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
 * Reads requests like "Back Barcelona if they drop under 40¢", "put $3 on the Heat below 35c" or
 * "$5 on Sinner under 50". A bet with no price ("put $5 on Arsenal") waits for the current price.
 * Checks the agent's own rules; the daily allowance is checked again by Solana when it moves money.
 */
export function parseAsk(text: string, game: Game, view: Pick<AgentView, 'rules' | 'usedToday' | 'status'>): AskResult {
  const t = text.trim();
  if (!t) return { ok: false, reply: 'Tell me which side and the price, like “Back Barcelona if they drop under 40¢”.' };
  if (view.status !== 'on') return { ok: false, reply: view.status === 'paused' ? 'I’m paused. Turn me back on first.' : 'Turn me on first.' };

  const sport = sportOf(game);
  if (!sport || !view.rules.games.includes(sport)) {
    const allowed = SPORTS.filter((s) => view.rules.games.includes(s.id)).map((s) => s.label.toLowerCase()).join(', ');
    return { ok: false, reply: `This game isn’t on my list. I only bet on ${allowed}.` };
  }

  const amt = /\$\s?(\d+(?:\.\d{1,2})?)/.exec(t) ?? /(\d+(?:\.\d{1,2})?)\s?(?:dollars|usd|bucks)\b/i.exec(t);
  const price = /(?:under|below|less than|drops? to|<)\s*(\d{1,2})\s*(?:¢|c\b|cents?)?/i.exec(t) ?? /(\d{1,2})\s*(?:¢|c\b|cents)/i.exec(t);
  const amount = amt ? Number(amt[1]) : view.rules.perBet;

  // The side: whatever follows back / on / bet, up to "if", "under", "below" or a price.
  const sideWords = /(?:back|on|bet|take|pick)\s+(?:the\s+)?(.+?)(?:\s+(?:if|when|under|below|at|to win|for)\b|\s+\d|[,.!?]|$)/i.exec(t)?.[1] ?? t;
  const side = findSide(game, sideWords) ?? findSide(game, t);
  if (!side) {
    const names = game.winner.map(sideLabel).join(' or ');
    return { ok: false, reply: `Which side? ${names}.` };
  }
  const now = side.price.buyYes;
  const below = price ? Number(price[1]) / 100 : now;
  if (below == null || below <= 0 || below >= 1) return { ok: false, reply: `Nobody is selling ${sideLabel(side)} right now. Give me a price, like “under 40¢”.` };

  if (!(amount > 0)) return { ok: false, reply: 'How much? Say an amount, like “$5”.' };
  if (amount < 5) return { ok: false, reply: 'The smallest bet is $5.' };
  if (amount > view.rules.perBet) return { ok: false, reply: `That’s over your ${usd(view.rules.perBet)} per bet. Say ${usd(view.rules.perBet)} or less.` };
  const left = leftToday(view);
  if (amount > left) return { ok: false, reply: left > 0 ? `Only ${usd(left)} left today.` : 'Today’s limit is used. It refills tomorrow.' };

  return {
    ok: true,
    order: { gameId: game.id, gameTitle: game.title, marketId: side.id, pick: sideLabel(side), below, amount },
    reply: price ? `Done. ${usd(amount)} if it goes under ${cents(below)}.` : `Done. ${usd(amount)} on ${sideLabel(side)} at ${cents(below)} or better.`,
  };
}
