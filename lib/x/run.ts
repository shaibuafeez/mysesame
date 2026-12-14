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
import { mentions, post, refresh, reply, upload, XError, type Mention } from './api';
import { cardIdIn } from './card';
import { SITE, xOn } from './config';
import { kvClaim, kvGet, kvSet } from './kv';
import { handleMention, type Deps, type Outcome } from './relay';

export interface Relay { id: string; handle: string; refresh: string /* sealed */; sinceId: string | null; access?: string /* sealed */; accessUntil?: number }

const open = async (sealed: string) => Buffer.from(await unseal(sealed)).toString('utf8');

/** An access token for the relay account. X gives a new refresh token each time one is used and
 *  the old one stops working, so the access token is kept and reused until it is nearly over, and
 *  the new refresh token is saved before anything else happens. */
async function relayAccess(fresh = false): Promise<{ relay: Relay; access: string } | null> {
  const relay = await kvGet<Relay>('x:relay');
  if (!relay) return null;
  if (!fresh && relay.access && relay.accessUntil && relay.accessUntil - Date.now() > 5 * 60_000) return { relay, access: await open(relay.access) };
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
  // A reply that ends in a slip link goes out with the slip's picture attached, the person's own
  // card, and without the link. If the picture cannot be made or X will not take it, the words and
  // the link go out as before, so a reply is never lost to a picture.
  reply: async (id, text) => {
    const m = /\n\nmysesame\.app\/x\/s\/([A-Za-z0-9]{6})$/.exec(text);
    if (m) {
      try {
        const r = await fetch(`${SITE}/x/s/${m[1]}/opengraph-image`, { signal: AbortSignal.timeout(15_000) });
        if (!r.ok) throw new Error(`the picture answered ${r.status}`);
        const mediaId = await upload(access, Buffer.from(await r.arrayBuffer()));
        await reply(access, id, text.slice(0, m.index), mediaId);
        return;
      } catch (e) { console.error('[x] reply picture failed, sending the link instead:', e instanceof Error ? e.message : e); }
    }
    await reply(access, id, text);
  },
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
    // Looked up at most once every five minutes per thread, so a busy thread costs one read and a
    // lookup that failed gets another go.
    if (!(await kvClaim(`x:root:${conversationId}:${Math.floor(Date.now() / 300_000)}`, { at: Date.now() }))) return null;
    const root = await post(access, conversationId);
    console.log(`[x] thread ${conversationId}: ${root ? `first post by ${root.authorId}, card ${cardIdIn(root.text, root.urls) ?? 'link not found'}, ${root.urls?.length ?? 0} link(s), text "${root.text.slice(0, 90).replace(/\s+/g, ' ')}"` : 'first post could not be read'}`);
    return root;
  },
  lastCard: async (owner) => { const l = await kvGet<{ id: string }>(`x:lastcard:${owner}`); return l ? kvGet<Card>(`x:card:${l.id}`) : null; },
  play: playOf,
  savePlay: async (authorId, w) => { await savePlay(authorId, w); },
  playSlip: async (m, bet, left) => {
    const slip: Slip = { id: newCardId(), handle: m.handle ?? null, gameId: bet.gameId, gameTitle: bet.gameTitle, pick: bet.pick, amount: bet.amount, odds: oddsWord(bet.price), behind: false, daily: 0, createdAt: Date.now(), practice: true, left, avatar: m.avatar?.replace(/_normal(\.\w+)$/, '_200x200$1') ?? null };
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
  // X can cancel a token early (for one, when the same account signs in to the app again). A refusal
  // gets one fresh token and one more try; if that fails too, the relay account has to sign in again.
  let { relay, access } = got;
  let list: Mention[];
  try { list = await mentions(access, relay.id, relay.sinceId); }
  catch (e) {
    if (!(e instanceof XError) || e.status !== 401) throw e;
    const again = await relayAccess(true).catch(() => null);
    if (!again) { console.error('[x] the relay account must sign in again: X refused its token and would not renew it'); return { on: false, read: 0, outcomes: {} }; }
    ({ relay, access } = again);
    list = await mentions(access, relay.id, relay.sinceId);
  }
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
