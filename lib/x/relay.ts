// Bet from X. Someone who has linked their X account in Sesame posts at the relay account:
//   "@mysesame $5 on Arsenal if they go behind"
// and their own agent gets that as a waiting bet, the same as if they had typed it in Sesame.
//
// What keeps it safe:
//   - A post is only ever read as a bet request through the agent's strict parser (parseAsk). No
//     model reads it, so there is nothing in a post that can be "told" to do anything else.
//   - It can only reach the agent of the person who posted it, and only after they linked that X
//     account while signed in to Sesame. An unlinked account gets a short reply and nothing else.
//   - It goes through the same limits as every other bet: per bet, per day, the sports list.
//     X is one more way in, never a way round.
//   - A post is acted on once: its id is claimed before anything happens (kvClaim).
//   - Old posts are ignored, reposts are ignored, and each person has an hourly cap.
// It never moves money itself. It adds a waiting bet; the agent engine does the rest.

import 'server-only';
import { oddsWord, parseAsk, sideLabel, usd, type AgentView, type AskResult } from '@/lib/gd/agent';
import { ruleText } from '@/lib/gd/rule';
import type { Game } from '@/lib/gd/types';
import type { Mention } from './api';
import { cardIdIn, parseCardReply, PLAY_CASH, type Card, type PlayBet, type PlayWallet } from './card';

type Order = Extract<AskResult, { ok: true }>['order'];

export const MAX_AGE_MS = 15 * 60_000;
export const PER_HOUR = 6;
export const MIN_BET = 5;

/** The words of the request: the post without @names and links. */
export const clean = (text: string) => text.replace(/https?:\/\/\S+/g, ' ').replace(/(^|\s)@\w+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 300);

export interface Deps {
  now: () => number;
  /** True once, for the first caller, per post. */
  claim: (tweetId: string) => Promise<boolean>;
  /** The Sesame wallet this X account is linked to, if any. */
  ownerOf: (authorId: string) => Promise<string | null>;
  view: (owner: string) => Promise<AgentView>;
  findGame: (words: string) => Promise<Game | null>;
  /** How many X bets this owner has asked for in the last hour, counting this one. */
  bump: (owner: string) => Promise<number>;
  /** Adds the waiting bet and starts the agent. */
  place: (owner: string, order: Extract<AskResult, { ok: true }>['order']) => Promise<void>;
  reply: (tweetId: string, text: string) => Promise<void>;
  /** Bet cards. All optional: without them only whole-sentence posts work. */
  card?: (id: string) => Promise<Card | null>;
  /** Remembers which post on X is this card, so comments under it can be told apart. */
  bindCard?: (id: string, tweetId: string, conversationId: string) => Promise<void>;
  cardOfThread?: (conversationId: string) => Promise<Card | null>;
  gameById?: (gameId: string) => Promise<Game | null>;
  countCard?: (id: string, side: 'yes' | 'no') => Promise<void>;
  /** Saves a slip for this bet and gives back its link, so the reply shows a card made for the person.
   *  Optional, and never in the way: without it, or if it fails, the reply is words only. */
  slip?: (owner: string, order: Order, daily: number) => Promise<string | null>;
  /** The first post of a thread, looked up once. For a card whose own post was never seen in the
   *  mentions, such as one posted from the relay account itself. */
  rootPost?: (conversationId: string) => Promise<Mention | null>;
  /** The newest card this person made. For a post that went out without the card's link, such as
   *  one where the picture was attached and the link removed. */
  lastCard?: (owner: string) => Promise<Card | null>;
  /** Practice money, kept against an X account. Without these a practice card takes no bets. */
  play?: (authorId: string) => Promise<PlayWallet | null>;
  savePlay?: (authorId: string, w: PlayWallet) => Promise<void>;
  playSlip?: (m: Mention, bet: PlayBet, left: number) => Promise<string | null>;
}

const withSlip = async (d: Deps, owner: string, order: Order, daily: number, text: string) => {
  const link = d.slip ? await d.slip(owner, order, daily).catch(() => null) : null;
  return link ? `${text}\n\n${link}` : text;
};

export type Outcome = 'placed' | 'practice' | 'refused' | 'not-linked' | 'no-game' | 'too-many' | 'skipped' | 'card-posted';

/** One post, start to finish. Always answers the person, except for posts it skips. */
export async function handleMention(m: Mention, d: Deps): Promise<Outcome> {
  if (m.isRepost || d.now() - m.createdAt > MAX_AGE_MS) return 'skipped';
  // A post that carries a card's link is that card going up on X. Nothing is bet; it is remembered
  // so the comments under it can be read. Only its maker's first post counts.
  const posted = d.card ? cardIdIn(m.text, m.urls) : null;
  if (posted && d.card && d.bindCard) {
    const c = await d.card(posted);
    if (c && !c.tweetId && (await d.ownerOf(m.authorId)) === c.by && (await d.claim(m.id))) { await d.bindCard(c.id, m.id, m.conversationId ?? m.id); return 'card-posted'; }
    if (c) return 'skipped';
  }
  // A comment under a card: "yes $5" or "no $5". Anything else under a card is just talk.
  let under = m.conversationId && d.cardOfThread ? await d.cardOfThread(m.conversationId) : null;
  if (!under && m.conversationId && m.conversationId !== m.id && d.rootPost && d.card && d.bindCard && parseCardReply(m.text)) {
    const root = await d.rootPost(m.conversationId).catch(() => null);
    const id = root ? cardIdIn(root.text, root.urls) : null;
    const maker = root ? await d.ownerOf(root.authorId) : null;
    // No link in the post: take the newest card its author made, if that one is not on X yet.
    const last = !id && maker && d.lastCard ? await d.lastCard(maker).catch(() => null) : null;
    const c = id ? await d.card(id) : last && d.now() - last.createdAt < 48 * 3_600_000 ? last : null;
    if (root && c && !c.tweetId && maker === c.by) { await d.bindCard(c.id, root.id, m.conversationId); under = { ...c, tweetId: root.id, conversationId: m.conversationId }; }
  }
  if (under) return under.practice ? practiceReply(m, under, d) : cardReply(m, under, d);
  // A yes or no under some other post is not a bet request, and the person is owed no instruction.
  if (m.conversationId && m.conversationId !== m.id && parseCardReply(m.text)) return 'skipped';

  const words = clean(m.text);
  if (!words) return 'skipped';
  if (!(await d.claim(m.id))) return 'skipped';                       // already handled, here or elsewhere

  const owner = await d.ownerOf(m.authorId);
  if (!owner) { await d.reply(m.id, 'Link your X account in Sesame first, then post again: mysesame.app/gameday/agent'); return 'not-linked'; }
  if ((await d.bump(owner)) > PER_HOUR) { await d.reply(m.id, `That is more than ${PER_HOUR} bets from X in an hour. Try again later.`); return 'too-many'; }

  const game = await d.findGame(words);
  if (!game) { await d.reply(m.id, 'Which game? Name both teams, like “Arsenal Chelsea”.'); return 'no-game'; }
  const v = await d.view(owner);
  const res = parseAsk(words, game, v);
  if (!res.ok) { await d.reply(m.id, res.reply); return 'refused'; }

  await d.place(owner, res.order);
  const said = res.order.when ? ruleText(res.order, res.order.pick) : res.reply.replace(/^Done\. /, '');
  await d.reply(m.id, await withSlip(d, owner, res.order, v.rules.daily, `Set. ${said} ${game.title}. Inside your ${usd(v.rules.daily)} a day.`));
  return 'placed';
}

/** One comment under a card. The bet is the commenter's own, from their own agent and limits. */
async function cardReply(m: Mention, c: Card, d: Deps): Promise<Outcome> {
  const r = parseCardReply(m.text);
  if (!r) return 'skipped';
  if (!(await d.claim(m.id))) return 'skipped';
  const owner = await d.ownerOf(m.authorId);
  if (!owner) { await d.reply(m.id, 'Link your X account in Sesame first, then comment again: mysesame.app/gameday/agent'); return 'not-linked'; }
  if ((await d.bump(owner)) > PER_HOUR) { await d.reply(m.id, `That is more than ${PER_HOUR} bets from X in an hour. Try again later.`); return 'too-many'; }
  const pick = r.side === 'yes' ? c.pick : c.other;
  if (!pick) { await d.reply(m.id, `This game can end in a draw, so “no” has no single side. Comment “yes $5” to back ${c.pick}.`); return 'refused'; }
  const game = d.gameById ? await d.gameById(c.gameId) : null;
  if (!game) { await d.reply(m.id, 'This game is not taking bets any more.'); return 'no-game'; }
  const v = await d.view(owner);
  // No amount named: the smallest bet, never the most the limit allows.
  const res = parseAsk(`$${r.amount ?? MIN_BET} on ${pick}`, game, v);
  if (!res.ok) { await d.reply(m.id, res.reply); return 'refused'; }
  await d.place(owner, res.order);
  await d.countCard?.(c.id, r.side);
  await d.reply(m.id, await withSlip(d, owner, res.order, v.rules.daily, `Set. ${res.reply.replace(/^Done\. /, '')} Inside your ${usd(v.rules.daily)} a day.`));
  return 'placed';
}

const money = (n: number) => `$${Number.isInteger(n) ? n : n.toFixed(2)}`;

/** One comment under a practice card. Anyone on X can do it: there is no wallet and no real money,
 *  only a pretend balance kept against their X account. The bet is taken at the live price. */
async function practiceReply(m: Mention, c: Card, d: Deps): Promise<Outcome> {
  const r = parseCardReply(m.text);
  if (!r || !d.play || !d.savePlay) return 'skipped';
  if (!(await d.claim(m.id))) return 'skipped';
  if ((await d.bump(`x:${m.authorId}`)) > PER_HOUR) { await d.reply(m.id, `That is more than ${PER_HOUR} practice bets from X in an hour. Try again later.`); return 'too-many'; }
  const pick = r.side === 'yes' ? c.pick : c.other;
  if (!pick) { await d.reply(m.id, `This game can end in a draw, so “no” has no single side. Comment “yes $5” to back ${c.pick}.`); return 'refused'; }
  const game = d.gameById ? await d.gameById(c.gameId) : null;
  const side = game && game.active !== false ? game.winner.find((x) => sideLabel(x) === pick) : null;
  if (!game || !side) { await d.reply(m.id, 'This game is not taking bets any more.'); return 'no-game'; }
  const price = side.price.buyYes;
  if (!(price != null && price > 0 && price < 1)) { await d.reply(m.id, 'Few offers on this side right now. Try again in a minute.'); return 'refused'; }
  const amount = r.amount ?? MIN_BET;
  if (amount < 1) { await d.reply(m.id, 'The smallest practice bet is $1.'); return 'refused'; }
  const w = (await d.play(m.authorId)) ?? { cash: PLAY_CASH, bets: [] };
  if (amount > w.cash + 1e-9) { await d.reply(m.id, `You have ${money(w.cash)} of practice money left.`); return 'refused'; }
  const bet: PlayBet = { cardId: c.id, gameId: game.id, gameTitle: game.title, marketId: side.id, pick, amount, price, at: d.now() };
  const left = Math.round((w.cash - amount) * 100) / 100;
  await d.savePlay(m.authorId, { cash: left, bets: [bet, ...w.bets].slice(0, 200) });
  await d.countCard?.(c.id, r.side);
  const link = d.playSlip ? await d.playSlip(m, bet, left).catch(() => null) : null;
  const text = `Set. ${money(amount)} of practice money on ${pick} at ${oddsWord(price)}. ${money(left)} of practice money left. No real money. Link X in Sesame to keep track.`;
  await d.reply(m.id, link ? `${text}\n\n${link}` : text);
  return 'practice';
}
