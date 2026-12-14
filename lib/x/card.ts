// A bet card: one game and one side, posted on X as a link (mysesame.app/x/<id>). People bet by
// commenting under the post: "yes $5" backs the card's side, "no $5" takes the other side.
// Shared by the server and the tests; nothing here touches the network.

export interface Card {
  id: string;
  gameId: string; gameTitle: string;
  /** The side the card backs, and the other side when the game has exactly two (no draw). */
  pick: string; other: string | null;
  by: string;                // the owner who made it
  createdAt: number;
  /** Set when the post is seen on X. */
  tweetId: string | null; conversationId: string | null;
  yes: number; no: number;   // comments that became bets
  /** A practice card: comments bet practice money, from anyone on X. No wallet, no real money. */
  practice?: boolean;
}

const ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
export const newCardId = () => [...globalThis.crypto.getRandomValues(new Uint8Array(6))].map((x) => ALPHABET[x % 32]).join('');
export const validCardId = (s: string) => /^[2-9A-HJ-NP-Z]{6}$/.test(s);

/** A bet slip: one person's bet from X, as it was set. Sesame's reply links to it (mysesame.app/x/s/<id>)
 *  so the reply shows a card made for that person. It holds no wallet and no balance. */
export interface Slip {
  id: string;
  handle: string | null;      // their X name, to put on the card
  gameId: string; gameTitle: string;
  pick: string;
  amount: number;
  odds: string;               // the odds the bet waits for, as shown: "1.56"
  behind: boolean;            // only if their team goes behind
  daily: number;
  createdAt: number;
  /** A practice bet, and the practice money left after it. */
  practice?: boolean; left?: number;
  /** Their X profile photo, to put on the card. */
  avatar?: string | null;
}
export const slipLink = (id: string) => `mysesame.app/x/s/${id}`;

const LINK = /\bmysesame\.app\/x\/([A-Za-z0-9]{6})\b/i;
/** The card a post links to. X shortens links in the text, so the full address is read first. */
export function cardIdIn(text: string, urls: string[] = []): string | null {
  for (const u of [...urls, text]) { const m = LINK.exec(u); if (m && validCardId(m[1].toUpperCase())) return m[1].toUpperCase(); }
  return null;
}

const YES = new Set(['yes', 'yeah', 'yep', 'in', 'im in', 'i am in', 'back', 'same', 'same bet', 'with you']);
const NO = new Set(['no', 'nope', 'nah', 'against', 'other side', 'bet against']);
const strip = (t: string) => t.replace(/https?:\/\/\S+/g, ' ').replace(/(^|\s)@\w+/g, ' ').replace(/\s+/g, ' ').trim();

/** "yes" or "no", with at most one amount. A question, a "not", or a full sentence is talk, not a bet. */
export function parseCardReply(raw: string): { side: 'yes' | 'no'; amount: number | null } | null {
  // Quote marks go: people copy “yes $5” from the post with its quotes on.
  const s = strip(raw).toLowerCase().replace(/['’‘"“”`]/g, '').trim();
  if (!s || s.length > 40 || /[?]|\b(not|dont|never|cancel|wont|no way)\b/.test(s)) return null;
  // "$5", "5$", "5 usd", or a bare "5" next to the yes or no.
  const m = /\$\s*(\d{1,5}(?:\.\d{1,2})?)|(\d{1,5}(?:\.\d{1,2})?)\s*(?:\$|usdc\b|usd\b|dollars?\b|bucks\b)|\b(\d{1,4})\b/.exec(s);
  const amount = m ? Number(m[1] ?? m[2] ?? m[3]) : null;
  if (amount != null && !(amount > 0)) return null;
  const words = (m ? s.replace(m[0], ' ') : s).replace(/[!.,]+/g, ' ').replace(/\b(for|on|it|too|now|please)\b/g, ' ').replace(/\s+/g, ' ').trim();
  return YES.has(words) ? { side: 'yes', amount } : NO.has(words) ? { side: 'no', amount } : null;
}

/** The words a card's maker posts. Written the way a fan would say it, so it can go out as it is.
 *  The link shows the card, and the @name is how Sesame sees the comments under the post. */
/** `withPicture`: the words to go with the card's picture attached. No link, because the picture
 *  already shows the card, and no @name when the poster is the relay account itself. */
export function cardPost(c: Pick<Card, 'id' | 'pick' | 'gameTitle' | 'other' | 'practice'>, relay: string, withPicture?: { own: boolean }): string {
  const rival = c.other ?? c.gameTitle.split(/\s+vs\.?\s+/i).find((t) => t.trim() && t.trim() !== c.pick)?.trim() ?? null;
  const open = rival ? `I'm backing ${c.pick} against ${rival}. Who's in?` : `I'm backing ${c.pick}. Who's in?`;
  const against = c.other ? ' Think I\'m wrong? Comment “no $5”.' : '';
  const how = c.practice
    ? `Comment “yes $5” and you're in with practice money.${against} No sign up, no real money.`
    : `Comment “yes $5” to bet with me from your own Sesame limit.${against}`;
  if (withPicture) return `${open}\n\n${how}${withPicture.own ? '' : ` @${relay}`}`;
  return `${open}\n\n${how}\n\n@${relay} mysesame.app/x/${c.id}`;
}

/** Practice money on X: everyone starts with the same pretend amount, kept against their X account.
 *  It is never real money and never becomes real money. */
export const PLAY_CASH = 100;
export interface PlayBet { cardId: string; gameId: string; gameTitle: string; marketId: string; pick: string; amount: number; price: number; at: number; status?: 'open' | 'won' | 'lost'; paid?: number }
export interface PlayWallet { cash: number; bets: PlayBet[] }
