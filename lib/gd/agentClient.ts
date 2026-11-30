'use client';

// The website's side of the agent: the access token (kept on this device after one wallet
// signature), the live view, and the actions. Setup goes through the person's own wallet: the
// server builds the Swig transaction, the wallet signs it, the site sends it and the server checks
// it landed on Solana before turning the agent on.

import { createContext, createElement, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { useSolWallet } from '@/components/sol/Wallet';
import { signInText, type AgentOrder, type AgentView } from './agent';

const KEY = (owner: string) => `sesame.agent.${owner}`;
const read = (owner: string) => { try { return localStorage.getItem(KEY(owner)); } catch { return null; } };
const write = (owner: string, t: string | null) => { try { if (t) localStorage.setItem(KEY(owner), t); else localStorage.removeItem(KEY(owner)); } catch { /* private mode */ } };

const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u));
const fromB64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

export class AgentError extends Error {}

async function call<T>(path: string, token: string | null, body?: unknown): Promise<T> {
  const r = await fetch(path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: 'no-store',
  });
  const j = await r.json().catch(() => null);
  if (!r.ok) throw new AgentError(j?.error ?? 'Something went wrong.');
  return j as T;
}

const walletMessage = (e: unknown) => {
  const m = String(e instanceof Error ? e.message : e);
  return /reject|cancel|denied|declined|closed/i.test(m) ? 'Cancelled.' : m;
};

function useAgentState() {
  const { address, signMessage, signTransaction } = useSolWallet();
  const [token, setToken] = useState<string | null>(null);
  const [view, setView] = useState<AgentView | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const live = useRef<string | null>(null);
  // A different wallet: drop the old view and pick up that wallet's token (reset during render).
  const [shown, setShown] = useState<string | null>(null);
  if ((address ?? null) !== shown) {
    setShown(address ?? null);
    setToken(address ? read(address) : null);
    setView(null);
  }
  useEffect(() => { live.current = address ?? null; }, [address]);

  const load = useCallback(async () => {
    if (!address) return;
    try {
      const v = await call<AgentView>(`/api/gd/agent?owner=${address}`, token);
      if (live.current === address) { setView(v); setErr(null); }
    } catch (e) {
      if (e instanceof AgentError && /sign in/i.test(e.message)) { write(address, null); setToken(null); }
      setErr(e instanceof Error ? e.message : String(e));
    }
  }, [address, token]);

  useEffect(() => {
    if (!address) return;
    const first = setTimeout(() => void load(), 0);
    const t = setInterval(() => { if (document.visibilityState === 'visible') void load(); }, 8_000);
    return () => { clearTimeout(first); clearInterval(t); };
  }, [address, load]);

  /** One wallet signature proves this is your wallet; the token stays on this device. */
  const signIn = useCallback(async () => {
    if (!address) throw new AgentError('Sign in first.');
    const message = signInText(address, new Date().toISOString());
    let sig: Uint8Array;
    try { sig = await signMessage(new TextEncoder().encode(message)); } catch (e) { throw new AgentError(walletMessage(e)); }
    const { token: t } = await call<{ token: string }>('/api/gd/agent/session', null, { owner: address, message, signature: b64(sig) });
    write(address, t);
    setToken(t);
    return t;
  }, [address, signMessage]);

  const act = useCallback(async <T = AgentView>(action: string, body: unknown = {}): Promise<T> => {
    const t = token ?? await signIn();
    const out = await call<T>(`/api/gd/agent/${action}`, t, body);
    const v = (out as { view?: AgentView })?.view ?? (out && typeof out === 'object' && 'status' in (out as object) ? (out as unknown as AgentView) : null);
    if (v) setView(v);
    return out;
  }, [token, signIn]);

  /** Price the setup without signing anything: the server builds it and simulates it. */
  const quoteSetup = useCallback(async (rules: AgentView['rules']): Promise<Prepared> => {
    const s = await act<{ transaction: string; costSol: number; fundUsd: number }>('setup', { rules });
    return { ...s, at: Date.now() };
  }, [act]);

  /** The wallet signs a transaction the server built; the site sends it. Returns its signature. */
  const signSend = useCallback(async (transaction: string) => {
    let signed: Uint8Array;
    try { signed = await signTransaction(fromB64(transaction)); } catch (e) { throw new AgentError(walletMessage(e)); }
    const { signature } = await call<{ signature: string }>('/api/gd/send', null, { signedTransaction: b64(signed) });
    return signature;
  }, [signTransaction]);

  /** Have the wallet sign the setup (re-built if it went stale), send it, and wait for Solana. */
  const turnOn = useCallback(async (rules: AgentView['rules'], prepared?: Prepared | null) => {
    const s = prepared && Date.now() - prepared.at < 45_000 ? prepared : await quoteSetup(rules);
    const signature = await signSend(s.transaction);
    return act<AgentView>('confirm', { signature });
  }, [act, quoteSetup, signSend]);

  /** More money for the agent, from the person's balance into its Swig wallet. */
  const fund = useCallback(async (usd: number) => {
    const { transaction } = await act<{ transaction: string }>('fund', { usd });
    return act<AgentView>('applied', { kind: 'fund', signature: await signSend(transaction), usd });
  }, [act, signSend]);

  /** All the agent's money back: the pocket at once, the Swig wallet with one signature. */
  const withdraw = useCallback(async () => {
    const w = await act<{ swept: { usd: number } | null; transaction: string | null; vaultUsd: number }>('withdraw', {});
    if (w.transaction) await act<AgentView>('applied', { kind: 'withdraw', signature: await signSend(w.transaction) });
    else await load();
    return (w.swept?.usd ?? 0) + w.vaultUsd;
  }, [act, signSend, load]);

  /** A new daily allowance, changed on Solana with one signature. */
  const changeDaily = useCallback(async (daily: number) => {
    const { transaction } = await act<{ transaction: string }>('daily', { daily });
    return act<AgentView>('applied', { kind: 'daily', signature: await signSend(transaction) });
  }, [act, signSend]);

  const ask = useCallback((gameId: string, text: string) => act<{ reply: string; order: AgentOrder | null; view: AgentView }>('ask', { gameId, text }), [act]);

  return { address, token, view, err, reload: load, signIn, act, turnOn, quoteSetup, ask, fund, withdraw, changeDaily };
}

export interface Prepared { transaction: string; costSol: number; fundUsd: number; at: number }
export type AgentApi = ReturnType<typeof useAgentState>;

const Ctx = createContext<AgentApi | null>(null);

/** One agent connection for every game-day screen (the board strip, a match, the book, the agent). */
export function AgentProvider({ children }: { children: ReactNode }) {
  return createElement(Ctx.Provider, { value: useAgentState() }, children);
}

/** Development previews only: render the agent screens against a fixed value. */
export function AgentValueProvider({ value, children }: { value: AgentApi; children: ReactNode }) {
  return createElement(Ctx.Provider, { value }, children);
}

export function useAgent(): AgentApi {
  const c = useContext(Ctx);
  if (!c) throw new Error('useAgent outside AgentProvider');
  return c;
}
