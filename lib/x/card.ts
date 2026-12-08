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
}

const ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
export const newCardId = () => [...globalThis.crypto.getRandomValues(new Uint8Array(6))].map((x) => ALPHABET[x % 32]).join('');
export const validCardId = (s: string) => /^[2-9A-HJ-NP-Z]{6}$/.test(s);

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
  const s = strip(raw).toLowerCase().replace(/['’]/g, '');
  if (!s || s.length > 40 || /[?]|\b(not|dont|never|cancel|wont|no way)\b/.test(s)) return null;
  const m = /\$\s*(\d{1,5}(?:\.\d{1,2})?)|(\d{1,5}(?:\.\d{1,2})?)\s*(?:usdc|usd|dollars?|bucks)\b/.exec(s);
  const amount = m ? Number(m[1] ?? m[2]) : null;
  if (amount != null && !(amount > 0)) return null;
  const words = (m ? s.replace(m[0], ' ') : s).replace(/[!.,]+/g, ' ').replace(/\b(for|on|it|too|now|please)\b/g, ' ').replace(/\s+/g, ' ').trim();
  return YES.has(words) ? { side: 'yes', amount } : NO.has(words) ? { side: 'no', amount } : null;
}

/** The words a card's maker posts: the link shows the card, the @name lets Sesame see the comments. */
export const cardPost = (c: Pick<Card, 'id' | 'pick' | 'gameTitle' | 'other'>, relay: string) =>
  `${c.pick} to win. ${c.gameTitle}.\n\nComment “yes $5” to bet with me${c.other ? ', or “no $5” to bet against' : ''}. @${relay}\n\nmysesame.app/x/${c.id}`;
