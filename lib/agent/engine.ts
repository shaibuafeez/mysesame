// The agent at work: for each agent that is on, look at its waiting bets and place the ones whose
// price has come down to the line. Placing a bet is two steps:
//   1. the agent's Swig role moves the stake from the person's Swig wallet into its pocket
//      (Solana refuses if that would pass the daily allowance or go anywhere else);
//   2. the pocket places an ordinary World bet and signs it (World's Lander co-signs).
// Rules Sesame follows before step 1: per-bet size, sports (checked when the order was made), and
// stopping for the day after N losses.

import { Keypair, VersionedTransaction } from '@solana/web3.js';
import { oddsWord, usd } from '@/lib/gd/agent';
import { book, eventView, execute, quoteBuy } from '@/lib/gd/venue';
import { allAgents, getAgent, logEvent, unseal, updateAgent } from './store';
import { topUpPocket, WINDOW_MS } from './swig';
import { topUpPocket as spendFromVault } from './limitsWallet';
import { limitsRefusal } from './limits';
import { forgetBalance, usage } from './view';

const lastRun = new Map<string, number>();
const running = new Set<string>();

/** Swig's refusals, in words (custom program errors seen in spikes/swig/allowance.mjs). */
function refusal(e: unknown): string | null {
  const ours = limitsRefusal(e);
  if (ours) return ours === 'over the daily budget' ? 'over the daily limit' : ours;
  const m = String(e instanceof Error ? e.message : e) + ' ' + JSON.stringify((e as { logs?: unknown })?.logs ?? '');
  if (/0xbd8/i.test(m)) return 'over the daily limit';
  if (/0xbbe/i.test(m)) return 'not to its pocket';
  return null;
}

/** Agent bets opened in the last day that lost (same test as the book's "lost"). openedAt is in
 *  seconds from Jupiter; tolerate milliseconds. */
async function lossesToday(pocket: string): Promise<number> {
  try {
    const b = await book(pocket);
    const since = Date.now() - WINDOW_MS;
    const ms = (t: number) => (t < 1e12 ? t * 1000 : t);
    return b.positions.filter((p) => !p.claimable && !p.claimed && !!p.marketResult && p.marketResult !== 'won' && ms(p.openedAt) >= since).length;
  } catch { return 0; }
}

/** One agent's waiting bets. Safe to call often: runs at most every 10 s per agent. */
export async function tickAgent(owner: string, force = false): Promise<void> {
  if (running.has(owner)) return;
  if (!force && Date.now() - (lastRun.get(owner) ?? 0) < 10_000) return;
  lastRun.set(owner, Date.now());
  running.add(owner);
  try {
    const r0 = await getAgent(owner);
    if (!r0 || r0.status !== 'on' || !r0.swig || !r0.keys) return;
    const waiting = r0.orders.filter((o) => o.status === 'waiting');
    if (!waiting.length) return;

    for (const o of waiting) {
      let price: number | null = null;
      let open = true;
      try {
        const ev = await eventView(o.gameId);
        const m = ev.markets.find((x) => x.id === o.marketId) ?? ev.game.winner.find((x) => x.id === o.marketId);
        open = !!m && m.status === 'open' && !ev.score?.ended;
        price = m?.price.buyYes ?? null;
      } catch { continue; }

      if (!open) {
        await updateAgent(owner, (r) => {
          const x = r.orders.find((y) => y.id === o.id);
          if (x?.status === 'waiting') { x.status = 'expired'; logEvent(r, 'cancelled', `Expired: ${x.pick} never reached ${oddsWord(x.below)}`); }
        });
        continue;
      }
      if (price == null || price > o.below) continue;

      const cur = await getAgent(owner);
      const { used } = usage(cur);
      if (used + o.amount > cur.rules.daily) {
        await wait(owner, o.id, `${usd(o.amount)} on ${o.pick} waits: today's ${usd(cur.rules.daily)} is used`);
        continue;
      }
      if ((await lossesToday(cur.swig!.pocket)) >= cur.rules.stopAfter) {
        await block(owner, o.id, `${usd(o.amount)} on ${o.pick} skipped: stopped after ${cur.rules.stopAfter} losses today`);
        continue;
      }

      const agentKey = await unseal(cur.keys!.agent);
      const pocketKey = Keypair.fromSecretKey(await unseal(cur.keys!.pocket));
      let moved: string;
      try {
        moved = cur.swig!.kind === 'limits'
          ? await spendFromVault(owner, cur.swig!.pocket, agentKey, o.amount)
          : await topUpPocket(cur.swig!.address, cur.swig!.pocket, agentKey, o.amount);
      } catch (e) {
        const why = refusal(e);
        if (why === 'over the daily limit') await wait(owner, o.id, `${usd(o.amount)} on ${o.pick} blocked by Solana`);
        else await block(owner, o.id, why ? `${usd(o.amount)} on ${o.pick} blocked by Solana` : `${usd(o.amount)} on ${o.pick} could not move money`);
        if (!why) console.error('[agent] top-up failed', owner, e);
        continue;
      }
      await updateAgent(owner, (r) => {
        const now = Date.now();
        if (!r.windowStart || now >= r.windowStart + WINDOW_MS) r.windowStart = now;
        r.spends.push({ at: now, amount: o.amount, signature: moved });
        r.spends = r.spends.filter((s) => now - s.at < 3 * WINDOW_MS);
      });

      try {
        const q = await quoteBuy(pocketKey.publicKey.toBase58(), o.marketId, true, o.amount);
        const tx = VersionedTransaction.deserialize(Buffer.from(q.transaction, 'base64'));
        tx.sign([pocketKey]);
        const { signature } = await execute(Buffer.from(tx.serialize()).toString('base64'), q.context);
        const paid = q.costUsd && q.contracts ? q.costUsd / q.contracts : price;
        await updateAgent(owner, (r) => {
          const x = r.orders.find((y) => y.id === o.id);
          if (x) { x.status = 'placed'; x.placedAt = Date.now(); x.price = paid; x.signature = signature; }
          logEvent(r, 'placed', `${usd(o.amount)} on ${o.pick} at ${oddsWord(paid)}`, signature);
        });
      } catch (e) {
        // The stake is in the pocket; it stays there for the next bet or goes back on Withdraw.
        await block(owner, o.id, `${usd(o.amount)} on ${o.pick} not placed: ${String(e instanceof Error ? e.message : e).slice(0, 80)}`);
      }
      forgetBalance(owner);
    }
  } finally {
    running.delete(owner);
  }
}

/** Keeps the bet waiting (the limit refills), telling the person once. */
async function wait(owner: string, orderId: string, text: string) {
  await updateAgent(owner, (r) => {
    const x = r.orders.find((y) => y.id === orderId);
    if (!x || x.status !== 'waiting' || x.note === text) return;
    x.note = text;
    logEvent(r, 'blocked', text);
  });
}

async function block(owner: string, orderId: string, text: string) {
  await updateAgent(owner, (r) => {
    const x = r.orders.find((y) => y.id === orderId);
    if (x && x.status === 'waiting') { x.status = 'blocked'; x.note = text; }
    logEvent(r, 'blocked', text);
  });
}

/** Every agent that is on (for a schedule). */
export async function tickAll(): Promise<number> {
  const on = (await allAgents()).filter((r) => r.status === 'on' && r.orders.some((o) => o.status === 'waiting'));
  for (const r of on) await tickAgent(r.owner, true);
  return on.length;
}
