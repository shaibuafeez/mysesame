// Bet from X, wired to the real things: the relay account's sign-in, X's API, the agent store.
import 'server-only';
import { oddsWord, usd } from '@/lib/gd/agent';
import { ruleText } from '@/lib/gd/rule';
import { tickAgent } from '@/lib/agent/engine';
import { findGame } from '@/lib/agent/mcp';
import { eventView } from '@/lib/gd/venue';
import { newCardId, slipLink, type Card, type Slip } from './card';
import { playOf, savePlay } from './play';
import { getAgent, logEvent, newId, seal, unseal, updateAgent } from '@/lib/agent/store';
import { viewOf } from '@/lib/agent/view';
import { mentions, post, refresh, reply, type Mention } from './api';
import { cardIdIn } from './card';
import { xOn } from './config';
import { kvClaim, kvGet, kvSet } from './kv';
import { handleMention, type Deps, type Outcome } from './relay';

export interface Relay { id: string; handle: string; refresh: string /* sealed */; sinceId: string | null; access?: string /* sealed */; accessUntil?: number }

const open = async (sealed: string) => Buffer.from(await unseal(sealed)).toString('utf8');

/** An access token for the relay account. X gives a new refresh token each time one is used and
 *  the old one stops working, so the access token is kept and reused until it is nearly over, and
 *  the new refresh token is saved before anything else happens. */
async function relayAccess(): Promise<{ relay: Relay; access: string } | null> {
  const relay = await kvGet<Relay>('x:relay');
  if (!relay) return null;
  if (relay.access && relay.accessUntil && relay.accessUntil - Date.now() > 5 * 60_000) return { relay, access: await open(relay.access) };
  const t = await refresh(await open(relay.refresh));
  if (t.refresh_token) relay.refresh = await seal(Buffer.from(t.refresh_token, 'utf8'));
  relay.access = await seal(Buffer.from(t.access_token, 'utf8'));
  relay.accessUntil = Date.now() + (t.expires_in ?? 7200) * 1000;
  await kvSet('x:relay', relay);
  return { relay, access: t.access_token };
}

const deps = (access: string): Deps => ({
  now: () => Date.now(),
  claim: (id) => kvClaim(`x:post:${id}`, { at: Date.now() }),
  ownerOf: async (authorId) => (await kvGet<{ owner: string }>(`x:user:${authorId}`))?.owner ?? null,
  view: async (owner) => viewOf(await getAgent(owner), true),
  findGame,
  bump: async (owner) => {
    const key = `x:rate:${owner}:${Math.floor(Date.now() / 3_600_000)}`;
    const n = ((await kvGet<{ n: number }>(key))?.n ?? 0) + 1;
    await kvSet(key, { n });
    return n;
  },
  place: async (owner, order) => {
    await updateAgent(owner, (r) => {
      r.orders.unshift({ ...order, id: newId(), createdAt: Date.now(), status: 'waiting', via: 'x' });
      r.orders = r.orders.slice(0, 100);
      logEvent(r, 'order', order.when ? `From X: ${ruleText(order, order.pick)}` : `From X: ${usd(order.amount)} on ${order.pick} at ${oddsWord(order.below)} or better`);
    });
    void tickAgent(owner, true).catch(() => {});
  },
  reply: async (id, text) => { await reply(access, id, text); },
  card: (id) => kvGet<Card>(`x:card:${id}`),
  bindCard: async (id, tweetId, conversationId) => {
    const c = await kvGet<Card>(`x:card:${id}`);
    if (!c) return;
    await kvSet(`x:card:${id}`, { ...c, tweetId, conversationId });
    await kvSet(`x:thread:${conversationId}`, { id });
  },
  cardOfThread: async (conversationId) => {
    const t = await kvGet<{ id: string }>(`x:thread:${conversationId}`);
    return t ? kvGet<Card>(`x:card:${t.id}`) : null;
  },
  gameById: async (gameId) => (await eventView(gameId).catch(() => null))?.game ?? null,
  slip: async (owner, order, daily) => {
    const slip: Slip = { id: newCardId(), handle: (await getAgent(owner)).x?.handle ?? null, gameId: order.gameId, gameTitle: order.gameTitle, pick: order.pick, amount: order.amount, odds: oddsWord(order.below), behind: !!order.when, daily, createdAt: Date.now() };
    await kvSet(`x:slip:${slip.id}`, slip);
    return slipLink(slip.id);
  },
  rootPost: async (conversationId) => {
    // Looked up once per thread, whatever the answer, so a busy thread costs one read.
    if (!(await kvClaim(`x:root:${conversationId}`, { at: Date.now() }))) return null;
    return post(access, conversationId);
  },
  play: playOf,
  savePlay: async (authorId, w) => { await savePlay(authorId, w); },
  playSlip: async (m, bet, left) => {
    const slip: Slip = { id: newCardId(), handle: m.handle ?? null, gameId: bet.gameId, gameTitle: bet.gameTitle, pick: bet.pick, amount: bet.amount, odds: oddsWord(bet.price), behind: false, daily: 0, createdAt: Date.now(), practice: true, left };
    await kvSet(`x:slip:${slip.id}`, slip);
    return slipLink(slip.id);
  },
  countCard: async (id, side) => { const c = await kvGet<Card>(`x:card:${id}`); if (c) await kvSet(`x:card:${id}`, { ...c, [side]: (c[side] ?? 0) + 1 }); },
});

/** Reads the relay account's new mentions and handles each one. Safe to run every minute. */
export async function pollOnce(): Promise<{ on: boolean; read: number; outcomes: Partial<Record<Outcome, number>> }> {
  if (!xOn()) return { on: false, read: 0, outcomes: {} };
  // One reader at a time: a second run in the same minute steps aside.
  const lock = await kvGet<{ at: number }>('x:lock');
  if (lock && Date.now() - lock.at < 45_000) return { on: true, read: 0, outcomes: {} };
  await kvSet('x:lock', { at: Date.now() });
  const got = await relayAccess();
  if (!got) return { on: false, read: 0, outcomes: {} };
  const { relay, access } = got;
  const list: Mention[] = await mentions(access, relay.id, relay.sinceId);
  const outcomes: Partial<Record<Outcome, number>> = {};
  const d = deps(access);
  for (const m of list) {
    if (m.authorId === relay.id && !cardIdIn(m.text, m.urls)) continue;  // its own replies, but not a card it posted
    try { const o = await handleMention(m, d); outcomes[o] = (outcomes[o] ?? 0) + 1; }
    catch (e) { console.error('[x] post', m.id, e instanceof Error ? e.message : e); }
  }
  if (list.length) { relay.sinceId = list[list.length - 1].id; const cur = await kvGet<Relay>('x:relay'); if (cur) await kvSet('x:relay', { ...cur, sinceId: relay.sinceId }); }
  return { on: true, read: list.length, outcomes };
}
