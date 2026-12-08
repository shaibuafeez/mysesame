// The venue router (./venue): World first, Jupiter only for esports, and every money path back to the
// venue that built it. Both venues are stand-ins here; nothing touches the network.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NO_TRADE } from './geo';
import { VenueError } from './venueError';
import { venueOf } from './venueId';
import type { Board, Book, CashOut, Game, Position, Quote } from './types';

vi.mock('server-only', () => ({}));

const quote = (context: unknown, over: Partial<Quote> = {}): Quote => ({
  transaction: 'tx', context, orderPubkey: null, positionPubkey: null, contracts: 10, costUsd: 5, feeUsd: 0, payoutUsd: 10,
  maxPrice: null, minPrice: null, slippageBps: null, simulation: { ok: true, error: null, units: 1 }, builtAt: 0, ...over,
});
const game = (id: string, sport = 'Soccer'): Game => ({
  id, league: 'x', leagueName: 'X', sport, title: `${id} A vs B`, left: { name: 'A', abbr: null, logo: null, color: null }, right: { name: 'B', abbr: null, logo: null, color: null },
  beginAt: null, live: true, active: true, closeTime: null, volumeUsd: 1, image: null, winner: [], marketCount: 2, closeCondition: '',
});
const position = (pubkey: string, eventId: string, over: Partial<Position> = {}): Position => ({
  pubkey, marketId: `${eventId}-m`, eventId, isYes: true, contracts: 10, costUsd: 5, valueUsd: 6, avgPrice: 0.5, markPrice: 0.6, sellPrice: 0.6,
  pnlUsd: 1, feesUsd: 0, payoutUsd: 10, claimable: false, claimed: false, claimedUsd: 0, openedAt: 0, settlementDate: null,
  marketTitle: 'A', marketStatus: 'open', marketResult: null, eventTitle: 'A vs B', category: 'esports', closeTime: null, ...over,
});
const book = (owner: string, positions: Position[], games: Game[]): Book => ({ owner, positions, games, scores: {}, now: 1, others: [] });

const world = {
  board: vi.fn(async (): Promise<Board> => ({ games: [game('WXEPL-1')], scores: {}, now: 1 })),
  eventView: vi.fn(), forYou: vi.fn(), search: vi.fn(async () => []), depth: vi.fn(), crowd: vi.fn(),
  book: vi.fn(async (owner: string) => book(owner, [position('W1', 'WXEPL-1', { category: 'sports' })], [game('WXEPL-1')])),
  quoteBuy: vi.fn(async () => quote({ venue: 'world' })),
  quoteSell: vi.fn(async (_o: string, pk: string): Promise<Quote> => { if (pk === 'W1') return quote({ venue: 'world' }); throw new VenueError('That bet is not open any more.', 'no_position', 404); }),
  buildClaim: vi.fn(async () => { throw new VenueError('Wins are paid to your balance automatically.', 'auto_paid', 400); }),
  execute: vi.fn(async () => ({ signature: 'world-sig' })),
  cashOutAll: vi.fn(async (): Promise<CashOut> => ({ legs: [{ kind: 'sell', positionPubkey: 'W1', label: 'A', eventTitle: null, valueUsd: 4, quote: quote({ venue: 'world' }) }], skipped: [] })),
};
const jup = {
  esportsBoard: vi.fn(async (): Promise<Board> => ({ games: [game('POLY-1', 'Esports')], scores: { 'POLY-1': { eventId: 'POLY-1' } as never }, now: 1 })),
  eventView: vi.fn(), esportsForYou: vi.fn(), esportsSearch: vi.fn(async () => []), depth: vi.fn(), crowd: vi.fn(),
  positionsOf: vi.fn(async (): Promise<Position[]> => [position('J1', 'POLY-1'), position('J2', 'POLY-2', { claimable: true, marketResult: 'yes', marketStatus: 'closed' })]),
  sideBook: vi.fn(async (owner: string): Promise<Book | null> => book(owner, [position('J1', 'POLY-1')], [game('POLY-1', 'Esports')])),
  quoteBuy: vi.fn(async () => quote({ jupiterContext: 1 }, { orderPubkey: 'ORDER' })),
  quoteSell: vi.fn(async () => quote({ jupiterContext: 2 })),
  buildClaim: vi.fn(async () => ({ transaction: 'claim-tx', payoutUsd: 10 })),
  execute: vi.fn(async () => ({ signature: 'jupiter-sig' })),
  orderStatus: vi.fn(async () => ({ status: 'filled', event: null })),
  cashOutAll: vi.fn(async (): Promise<CashOut> => ({
    legs: [
      { kind: 'sell', positionPubkey: 'J1', label: 'A', eventTitle: null, valueUsd: 9, quote: quote({ jupiterContext: 3 }) },
      { kind: 'claim', positionPubkey: 'J2', label: 'A', eventTitle: null, valueUsd: 10, quote: quote(null) },
    ],
    skipped: [],
  })),
  noteTrade: vi.fn(),
};
vi.mock('./worldVenue', () => world);
vi.mock('./jupiter', () => jup);

async function router(env: Record<string, string> = {}) {
  vi.resetModules();
  for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v);
  return import('./venue');
}

beforeEach(() => { vi.clearAllMocks(); });
afterEach(() => { vi.unstubAllEnvs(); vi.useRealTimers(); });

describe('venueOf', () => {
  it('tells the venues apart by id shape, World by default', () => {
    expect(venueOf('WXNBA-25DEC05LALBOS')).toBe('world');
    expect(venueOf('POLY-1496344')).toBe('jupiter');
    expect(venueOf('POLY-7539468-0')).toBe('jupiter');
    expect(venueOf('POLYMARKET')).toBe('world');
    expect(venueOf(null)).toBe('world');
  });
});

describe('the board', () => {
  it('adds esports from Jupiter after World', async () => {
    const v = await router();
    const b = await v.board();
    expect(b.games.map((g) => g.id)).toEqual(['WXEPL-1', 'POLY-1']);
    expect(Object.keys(b.scores)).toContain('POLY-1');
  });

  it('shows World alone when Jupiter fails, and Jupiter’s last good copy after it has answered once', async () => {
    const v = await router();
    jup.esportsBoard.mockRejectedValueOnce(new Error('down'));
    expect((await v.board()).games.map((g) => g.id)).toEqual(['WXEPL-1']);
    await v.board(); // a good answer
    jup.esportsBoard.mockRejectedValueOnce(new VenueError('busy', 'busy', 429));
    expect((await v.board()).games.map((g) => g.id)).toEqual(['WXEPL-1', 'POLY-1']);
  });

  it('gives up on a slow Jupiter: 7s on a server with no copy yet', async () => {
    vi.useFakeTimers();
    const v = await router();
    jup.esportsBoard.mockReturnValueOnce(new Promise(() => {}));
    const p = v.board();
    await vi.advanceTimersByTimeAsync(7100);
    expect((await p).games.map((g) => g.id)).toEqual(['WXEPL-1']);
  });
});

describe('money goes back to the venue that built it', () => {
  it('builds World bets on World, untagged', async () => {
    const v = await router();
    const q = await v.quoteBuy('OWNER', 'WXEPL-1-A', true, 5);
    expect(world.quoteBuy).toHaveBeenCalledOnce();
    expect(q.context).toEqual({ venue: 'world' });
    await v.execute('signed', q.context);
    expect(world.execute).toHaveBeenCalledWith('signed', { venue: 'world' });
    expect(jup.execute).not.toHaveBeenCalled();
  });

  it('builds esports bets on Jupiter, tags them, and sends them back to Jupiter with Jupiter’s own context', async () => {
    const v = await router();
    const q = await v.quoteBuy('OWNER', 'POLY-7539468-0', true, 5);
    expect(jup.quoteBuy).toHaveBeenCalledWith('OWNER', 'POLY-7539468-0', true, 5);
    expect(jup.noteTrade).toHaveBeenCalledWith('OWNER');
    expect(q.context).toEqual({ venue: 'jupiter', jupiter: { jupiterContext: 1 } });
    expect(q.orderPubkey).toBe('ORDER');
    await v.execute('signed', q.context);
    expect(jup.execute).toHaveBeenCalledWith('signed', { jupiterContext: 1 });
    expect(world.execute).not.toHaveBeenCalled();
  });

  it('sells a World bet on World without asking Jupiter', async () => {
    const v = await router();
    await v.quoteSell('OWNER', 'W1');
    expect(jup.positionsOf).not.toHaveBeenCalled();
  });

  it('sells a bet World does not have on Jupiter when the wallet holds it there', async () => {
    const v = await router();
    const q = await v.quoteSell('OWNER', 'J1');
    expect(jup.quoteSell).toHaveBeenCalledWith('OWNER', 'J1');
    expect(q.context).toEqual({ venue: 'jupiter', jupiter: { jupiterContext: 2 } });
  });

  it('says the bet is gone when neither venue holds it', async () => {
    const v = await router();
    await expect(v.quoteSell('OWNER', 'NOPE')).rejects.toMatchObject({ code: 'no_position' });
    expect(jup.quoteSell).not.toHaveBeenCalled();
  });

  it('does not try Jupiter when World fails for any other reason', async () => {
    const v = await router();
    world.quoteSell.mockRejectedValueOnce(new VenueError('World could not be reached.', 'unreachable'));
    await expect(v.quoteSell('OWNER', 'J1')).rejects.toMatchObject({ code: 'unreachable' });
    expect(jup.positionsOf).not.toHaveBeenCalled();
  });

  it('collects a Jupiter win on Jupiter, and leaves World wins to World’s automatic payout', async () => {
    const v = await router();
    expect(await v.buildClaim('OWNER', 'J2')).toEqual({ transaction: 'claim-tx', payoutUsd: 10 });
    await expect(v.buildClaim('OWNER', 'W1')).rejects.toMatchObject({ code: 'auto_paid' });
  });

  it('cashes out both venues in one list, best first, with Jupiter sales tagged and claims sent as they are', async () => {
    const v = await router();
    const c = await v.cashOutAll('OWNER');
    expect(c.legs.map((l) => l.positionPubkey)).toEqual(['J2', 'J1', 'W1']);
    expect(c.legs.find((l) => l.positionPubkey === 'J1')!.quote.context).toEqual({ venue: 'jupiter', jupiter: { jupiterContext: 3 } });
    expect(c.legs.find((l) => l.positionPubkey === 'J2')!.quote.context).toBeNull();
  });

  it('lists Jupiter bets as skipped, not lost, when Jupiter cannot build them', async () => {
    const v = await router();
    jup.cashOutAll.mockRejectedValueOnce(new VenueError('busy', 'busy', 429));
    const c = await v.cashOutAll('OWNER');
    expect(c.legs.map((l) => l.positionPubkey)).toEqual(['W1']);
    expect(c.skipped.map((s) => s.positionPubkey).sort()).toEqual(['J1', 'J2']);
  });

  it('skips Jupiter entirely for a wallet with nothing there', async () => {
    const v = await router();
    jup.positionsOf.mockResolvedValueOnce([]);
    await v.cashOutAll('OWNER');
    expect(jup.cashOutAll).not.toHaveBeenCalled();
  });
});

describe('one book', () => {
  it('puts the wallet’s Jupiter bets beside its World bets', async () => {
    const v = await router();
    const b = await v.book('OWNER');
    expect(b.positions.map((p) => p.pubkey)).toEqual(['W1', 'J1']);
    expect(b.games.map((g) => g.id)).toEqual(['WXEPL-1', 'POLY-1']);
  });
});

describe('SESAME_ESPORTS=off', () => {
  it('hides esports and refuses new esports bets, but keeps open ones in the book and cashable', async () => {
    const v = await router({ SESAME_ESPORTS: 'off' });
    expect((await v.board()).games.map((g) => g.id)).toEqual(['WXEPL-1']);
    await expect(v.quoteBuy('OWNER', 'POLY-7539468-0', true, 5)).rejects.toMatchObject({ code: 'paused' });
    expect((await v.book('OWNER')).positions.map((p) => p.pubkey)).toContain('J1');
    expect((await v.quoteSell('OWNER', 'J1')).context).toMatchObject({ venue: 'jupiter' });
  });
});

describe('geo', () => {
  it('blocks esports betting everywhere Jupiter does: World’s list already covers Jupiter’s own', () => {
    for (const c of ['US', 'KR', 'IR', 'SY', 'CU', 'KP']) expect(NO_TRADE.has(c)).toBe(true);
  });
});
