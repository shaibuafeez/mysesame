// A stored agent as the screens see it, with live balances read from Solana.

import { APPS, type AgentView } from '@/lib/gd/agent';
import type { AgentRecord } from './store';
import { usdcOf, WINDOW_MS } from './swig';
import { SWIG_PROGRAM_ADDRESS } from '@swig-wallet/classic';
import { vaultUsd } from './limitsWallet';
import { explorerAddress, LIMITS_PROGRAM_ID } from './limits';
import { X, xOn } from '@/lib/x/config';

const SWIG_PROGRAM = String(SWIG_PROGRAM_ADDRESS);

const balances = new Map<string, { at: number; usd: number }>();

async function agentMoney(r: AgentRecord): Promise<number | null> {
  if (!r.swig) return null;
  const hit = balances.get(r.owner);
  if (hit && Date.now() - hit.at < 15_000) return hit.usd;
  try {
    const [vault, pocket] = await Promise.all([r.swig.kind === 'limits' ? vaultUsd(r.swig.wallet) : usdcOf(r.swig.wallet, true), usdcOf(r.swig.pocket)]);
    const usd = Math.round((vault + pocket) * 100) / 100;
    balances.set(r.owner, { at: Date.now(), usd });
    return usd;
  } catch { return hit?.usd ?? null; }
}

export const forgetBalance = (owner: string) => balances.delete(owner);

/** Money moved into the pocket in the current window, and when the window ends. */
export function usage(r: AgentRecord, now = Date.now()) {
  if (!r.windowStart || now >= r.windowStart + WINDOW_MS) return { used: 0, refillsAt: null };
  const used = r.spends.filter((s) => s.at >= r.windowStart!).reduce((a, s) => a + s.amount, 0);
  return { used: Math.round(used * 100) / 100, refillsAt: r.windowStart + WINDOW_MS };
}

/** `full` only for the owner (or their token): orders, activity and apps are private. */
export async function viewOf(r: AgentRecord, full: boolean): Promise<AgentView> {
  const { used, refillsAt } = usage(r);
  return {
    owner: r.owner,
    status: r.status,
    rules: r.rules,
    autoBet: r.autoBet,
    swig: r.swig ? { address: r.swig.address, wallet: r.swig.wallet, pocket: r.swig.pocket } : null,
    // Where the limits are enforced, for the Agent page: our program, or Swig's.
    enforcer: r.swig?.kind === 'limits'
      ? { kind: 'limits', program: LIMITS_PROGRAM_ID.toBase58(), account: r.swig.address, programUrl: explorerAddress(LIMITS_PROGRAM_ID.toBase58()), accountUrl: explorerAddress(r.swig.address) }
      : r.swig ? { kind: 'swig', program: SWIG_PROGRAM, account: r.swig.address, programUrl: explorerAddress(SWIG_PROGRAM, 'mainnet-beta'), accountUrl: explorerAddress(r.swig.address, 'mainnet-beta') } : null,
    usedToday: used,
    refillsAt,
    pocketUsd: await agentMoney(r),
    orders: full ? r.orders.slice(0, 40) : [],
    events: full ? r.events.slice(0, 30) : [],
    apps: full ? APPS.map((a) => ({ id: a.id, connectedAt: r.apps[a.id] ?? null })) : [],
    linkTail: full && r.link ? r.link.tail : null,
    badge: full && r.badge && r.badge.until > Date.now() ? { id: r.badge.id, until: r.badge.until } : null,
    ...(xOn() ? { x: { relay: X.relayHandle, handle: full ? r.x?.handle ?? null : null } } : {}),
    now: Date.now(),
  };
}
