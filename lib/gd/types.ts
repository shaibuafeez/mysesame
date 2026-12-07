// Shapes shared by the game-day server routes and the browser. Money is in US dollars here (the
// venue speaks micro-USD; the adapter converts once). Prices are dollars per contract, 0 to 1, and a
// contract pays $1 if its side is right.

export interface Team {
  name: string; abbr: string | null; logo: string | null; color: string | null;
  /** Show no icon at all for this side: a player with no real flag (and the other side of that game). */
  bare?: boolean;
  /** The home side, when the venue says which it is (live scores come as home and away). */
  home?: boolean;
}

export interface Price {
  /** What one YES contract costs to buy now, or null when nobody is offering. */
  buyYes: number | null;
  sellYes: number | null;
  buyNo: number | null;
  sellNo: number | null;
}

export interface Mkt {
  id: string;
  eventId: string;
  title: string;
  /** Jupiter's sportsMarketType: moneyline, spreads, totals, both_teams_to_score, ... */
  type: string | null;
  line: number | null;
  status: string;
  result: string | null;
  closeTime: number | null;
  resolveAt: number | null;
  team: Team | null;
  price: Price;
  /** Label for buying YES, and for buying NO when the market offers it (null = one-sided). */
  yesLabel: string;
  noLabel: string | null;
  rules: string;
  combo: string | null;
}

export interface Game {
  id: string;
  league: string;
  leagueName: string;
  sport: string;
  title: string;
  /** The two sides as the venue lists them, left then right. */
  left: Team;
  right: Team;
  beginAt: number | null;
  live: boolean;
  active: boolean;
  closeTime: string | null;
  volumeUsd: number;
  image: string | null;
  /** Who wins: one market per side, plus a draw where the sport has one. */
  winner: Mkt[];
  marketCount: number;
  closeCondition: string;
  /** Polymarket's slug for the game, used to find its broadcast. */
  slug?: string | null;
  /** The broadcast the market settles from, when it is a stream we can show (esports). */
  stream?: Stream | null;
}

/** A live broadcast: the channel Polymarket names as an esports match's resolution source. */
export interface Stream { kind: 'twitch' | 'kick' | 'youtube'; channel: string; url: string }

export interface Score {
  eventId: string;
  home: string | null;
  away: string | null;
  /** Points for the left and right side of the Game, already oriented; null when the raw score is not "a-b". */
  left: string | null;
  right: string | null;
  raw: string | null;
  period: string | null;
  elapsed: string | null;
  status: string | null;
  live: boolean;
  ended: boolean;
  updatedAt: string | null;
  finishedAt: string | null;
}

export interface Position {
  pubkey: string;
  marketId: string;
  eventId: string | null;
  isYes: boolean;
  contracts: number;
  costUsd: number;
  valueUsd: number | null;
  avgPrice: number | null;
  markPrice: number | null;
  sellPrice: number | null;
  pnlUsd: number | null;
  feesUsd: number;
  payoutUsd: number;
  claimable: boolean;
  claimed: boolean;
  claimedUsd: number;
  openedAt: number;
  settlementDate: number | null;
  marketTitle: string;
  marketStatus: string | null;
  marketResult: string | null;
  eventTitle: string | null;
  category: string | null;
  closeTime: number | null;
}

export interface Quote {
  transaction: string;
  context: unknown;
  orderPubkey: string | null;
  positionPubkey: string | null;
  contracts: number | null;
  costUsd: number | null;
  feeUsd: number | null;
  payoutUsd: number | null;
  maxPrice: number | null;
  minPrice: number | null;
  slippageBps: number | null;
  simulation: { ok: boolean; error: string | null; units: number | null } | null;
  builtAt: number;
}

export interface Board { games: Game[]; scores: Record<string, Score>; now: number }

/** Other markets on one game the person holds or follows: the main line of each kind, never the
 *  market they already hold, never the winner market (the board already shows its odds). */
export interface ForYouGame { game: Game; score: Score | null; lines: Line[]; marketCount: number; reason: 'held' | 'followed' }
/** One line a fan can take either side of. Spreads and totals list each side as its own market
 *  (Steelers +5.5 and Eagles −5.5 share a base id), so `b` is the other side when there is one;
 *  a two-sided market such as "both teams to score" has `b` null and its own YES and NO. */
export interface Line { a: Mkt; b: Mkt | null }
/** "On your games": markets on the games a fan already holds or follows, and their teams' next games. */
export interface ForYou { games: ForYouGame[]; next: Game[]; now: number }
/** `others` are open bets outside sports games: questions in politics, crypto and the rest. */
export interface Book { owner: string; positions: Position[]; games: Game[]; scores: Record<string, Score>; now: number; others?: Position[] }
export interface EventView { game: Game; markets: Mkt[]; score: Score | null; now: number }

/** One bet by someone you follow: their fills on one side of one market, grouped. `at` is ms. */
export interface FeedBet {
  id: string; owner: string; at: number;
  eventId: string; marketId: string; isYes: boolean;
  /** A game (sports or esports) rather than a question (politics, crypto…). */
  sports: boolean;
  /** The side in a fan's words ("Arsenal"), and the game or question. */
  pick: string; game: string;
  costUsd: number; price: number;
  /** What the same side costs now, when known. */
  now: number | null;
  open: boolean;
}
export interface PeopleFeed { items: FeedBet[]; now: number }
/** Someone's open perps position on Phoenix, as anyone can read it from the chain. */
export interface PerpPost { owner: string; sym: string; side: 'long' | 'short'; leverage: number; entry: number; mark: number; marginUsd: number; valueUsd: number; pnlUsd: number }
export interface PerpsOf { items: PerpPost[]; now: number }

// ── the crowd, records, leaders, depth, search ───────────────────────────────────────────────────

/** One fill from Jupiter's public trade feed. `pick` is what the bettor backed, in a fan's words. */
export interface Trade {
  id: string; owner: string; eventId: string; marketId: string;
  pick: string; isYes: boolean; isBuy: boolean;
  amountUsd: number; price: number | null; at: number;
  marketTitle: string; eventTitle: string;
}
/** Fills on sports games. `since` is when this server started listening (the feed itself only
 *  returns the last twenty fills across every market, so older fills are what we kept). */
export interface Crowd { trades: Trade[]; since: number; now: number }

export interface Profile {
  owner: string; realizedPnlUsd: number; volumeUsd: number;
  predictions: number; correct: number; wrong: number; trades: number;
  activeContracts: number; positionsValueUsd: number;
}

export type ActivityKind = 'placed' | 'filled' | 'sold' | 'refunded' | 'lost' | 'collected';
export interface Activity {
  id: string; kind: ActivityKind; at: number; signature: string | null;
  marketId: string; eventId: string | null; positionPubkey: string | null;
  isYes: boolean; contracts: number; price: number | null;
  costUsd: number; feeUsd: number; proceedsUsd: number; payoutUsd: number; pnlUsd: number | null;
  marketTitle: string; eventTitle: string; category: string | null;
}
export interface PnlPoint { at: number; usd: number }
/** A wallet's record: Jupiter's profile and its recent activity. */
export interface WalletRecord { owner: string; profile: Profile | null; activity: Activity[]; total: number; hasMore: boolean; now: number }
/** Realized P&L over time, from Jupiter's series or rebuilt from the latest `covered` history entries. */
export interface PnlSeries { owner: string; pnl: PnlPoint[]; source: 'jupiter' | 'history'; covered: number; total: number; now: number }

export type LeaderPeriod = 'weekly' | 'monthly' | 'all_time';
export type LeaderMetric = 'pnl' | 'volume' | 'win_rate';
export interface Leader { rank: number; owner: string; pnlUsd: number; volumeUsd: number; predictions: number; correct: number; wrong: number; winRate: number | null }
/** `scope` 'board': not the venue's own leaderboard, but the people betting on the board's games,
 *  ranked by their activity in the window. */
export interface Leaders { period: LeaderPeriod; metric: LeaderMetric; leaders: Leader[]; periodStart: string | null; periodEnd: string | null; minPredictions: number; now: number; scope?: 'venue' | 'board' }

/** One price level a buyer can take: `price` in dollars per share, `size` in shares. Best first. */
export interface Level { price: number; size: number }
export interface Depth { marketId: string; yes: Level[]; no: Level[]; at: number }

export interface SearchHit { game: Game | null; id: string; title: string; league: string; sport: string; beginAt: number | null; live: boolean; image: string | null; volumeUsd: number; kind?: 'game' | 'question' }

export interface Suggested { games: Game[]; source: 'jupiter' | 'leagues' | 'none'; leagues: string[]; now: number }

/** One transaction of "sell everything": a sale (submitted through Jupiter) or a win to collect
 *  (sent straight to Solana). */
export interface CashOutLeg { kind: 'sell' | 'claim'; positionPubkey: string; label: string; eventTitle: string | null; valueUsd: number | null; quote: Quote }
/** Bets that could not be built this second, with Jupiter's reason (most often: no buyers yet). */
export interface CashOutSkip { positionPubkey: string; label: string; eventTitle: string | null; why: string }
export interface CashOut { legs: CashOutLeg[]; skipped: CashOutSkip[] }

// ── beyond sports: questions in every Jupiter category ──────────────────────────────────────────

export type TopicCat = 'politics' | 'crypto' | 'economics' | 'culture' | 'tech' | 'finance' | 'weather';
/** One answer to a question, as a price: 30¢ to buy YES is the market's 30% chance. */
export interface Outcome { marketId: string; label: string; chance: number | null; buyYes: number | null; buyNo: number | null; image?: string | null }
/** A question with one or more answers ("What price will Bitcoin hit in 2026?" → one per level). */
export interface Topic {
  id: string; category: string; sub: string | null; title: string; image: string | null;
  volumeUsd: number; closeTime: string | null; live: boolean;
  /** The likeliest open answers, up to four. A yes/no question has one, labelled Yes. */
  outcomes: Outcome[]; openCount: number;
  /** The answers are dates ("by December 31", "March 31, 2027"): outcomes run soonest first. */
  dated?: boolean;
  /** One market only: a plain yes or no question (its one outcome is labelled Yes). */
  yesNo?: boolean;
}
export interface Topics { category: TopicCat; topics: Topic[]; now: number }
export interface TopicView { topic: Topic; markets: Mkt[]; now: number; /** An answer's own picture by market id (a face, a logo). */ art?: Record<string, string> }

/** How each side's chance moved through a game: [ms, price] points, from Polymarket's history. */
export interface ChanceSide { marketId: string; name: string; draw: boolean; points: [number, number][] }
export interface Chance { eventId: string; kickoff: number | null; sides: ChanceSide[]; now: number }

// ── up or down rounds ───────────────────────────────────────────────────────────────────────────
/** World's short crypto rounds: will the price at the end be at least the price at the start. */
export type RoundPeriod = '5m' | '15m' | '1h';
/** The round open for bets now. Times are unix seconds; `m` is its yes (up) / no (down) market. */
export interface Round {
  id: string; period: RoundPeriod; openTime: number; closeTime: number; toBeat: number | null; m: Mkt; volumeUsd: number; traders: number;
  /** Added to Phoenix's live price to put it on this round's scale (see rounds() in worldVenue). */
  offset?: number | null;
}
/** A finished round: its line, where it ended, and which side won. */
export interface PastRound { id: string; openTime: number; closeTime: number; toBeat: number | null; close: number | null; up: boolean | null }
/** `chart` is Phoenix's BTC price by the minute, [ms, usd], finished minutes only. */
export interface Rounds { asset: 'BTC'; live: Partial<Record<RoundPeriod, Round>>; past: Partial<Record<RoundPeriod, PastRound[]>>; chart: [number, number][]; now: number }
/** Any World event's markets, open or settled, with a short title (for practice bets outside games). */
export interface EventMarkets { id: string; title: string; markets: Mkt[]; now: number }
