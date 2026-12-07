// The agent in the app. Turning it on needs a wallet signature, which the app does not have yet, so
// the app connects to an agent that was set up on the website, through its private link (the same
// link an AI app uses): opened as sesame://agent?t=<token>, or pasted. The token is kept on this
// phone. With it the app can see the agent, pause it, edit its own rules and ask it for bets; it can
// never raise the daily limit or move money (those need the wallet, on chain).
//
// In development, the link "preview" shows fixed sample data marked Preview, for checking screens
// without a live agent. It does not exist outside __DEV__.

import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { parseAsk, type AgentOrder, type AgentView } from '../../lib/gd/agent';
import type { Game } from '../../lib/gd/types';
import { API } from './api';

const KEY = 'sesame.agent.token';
const SEEN = 'sesame.agent.seenBlock';
export const PREVIEW = 'preview';

/** The token inside whatever was pasted: the raw sk_… token or a link ending /api/mcp/<token>. */
export function tokenFrom(text: string): string | null {
  const s = text.trim();
  const m = /(sk_[A-Za-z0-9_-]{16,})/.exec(s);
  if (m) return m[1];
  if (__DEV__ && s.toLowerCase() === PREVIEW) return PREVIEW;
  return null;
}

async function call<T>(path: string, token: string, body?: unknown): Promise<T> {
  const r = await fetch(`${API}${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json', authorization: `Bearer ${token}` },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const j = await r.json().catch(() => null);
  if (!r.ok) throw new Error(j?.error || `Request failed (${r.status}).`);
  return j as T;
}

function sample(): AgentView {
  const now = Date.now();
  return {
    owner: 'Preview', status: 'on', rules: { daily: 20, perBet: 5, games: ['football', 'basketball'], stopAfter: 2 }, autoBet: false,
    swig: null, usedToday: 5, refillsAt: now + 14 * 3600_000, pocketUsd: 15,
    orders: [{ id: 'p1', createdAt: now - 600_000, gameId: 'preview', gameTitle: 'Barcelona vs. Sevilla', marketId: 'preview', pick: 'Barcelona', below: 0.4, amount: 5, status: 'waiting', via: 'sesame' }],
    events: [
      { id: 'pe2', at: now - 20 * 3600_000, kind: 'blocked', text: '$5 on Inter blocked by Solana' },
      { id: 'pe1', at: now - 40 * 60_000, kind: 'placed', text: '$5 on Barcelona at 2.63' },
      { id: 'pe0', at: now - 5 * 3600_000, kind: 'on', text: 'Turned on with $20 a day' },
    ],
    apps: [{ id: 'claude', connectedAt: now - 3600_000 }, { id: 'chatgpt', connectedAt: null }, { id: 'grok', connectedAt: null }],
    linkTail: 'a7k3', now,
  };
}

interface Api {
  /** False until the saved token has been read. */
  ready: boolean;
  token: string | null;
  preview: boolean;
  view: AgentView | null;
  err: string | null;
  link: (text: string) => Promise<boolean>;
  unlink: () => Promise<void>;
  act: <T = AgentView>(action: string, body?: unknown) => Promise<T>;
  ask: (game: Game, text: string) => Promise<{ reply: string; order: AgentOrder | null }>;
  seenBlock: string | null;
  markSeen: (id: string) => void;
}

const Ctx = createContext<Api | null>(null);

export function useAgent(): Api {
  const c = useContext(Ctx);
  if (!c) throw new Error('useAgent outside AgentProvider');
  return c;
}

export const isSet = (v: AgentView | null): v is AgentView => v?.status === 'on' || v?.status === 'paused';

export function AgentProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [view, setView] = useState<AgentView | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [seenBlock, setSeen] = useState<string | null>(null);
  const live = useRef<string | null>(null);
  live.current = token;
  const preview = __DEV__ && token === PREVIEW;

  useEffect(() => {
    void Promise.all([AsyncStorage.getItem(KEY), AsyncStorage.getItem(SEEN)]).then(([t, s]) => {
      setToken(t && (t !== PREVIEW || __DEV__) ? t : null);
      setSeen(s);
      setReady(true);
    });
  }, []);

  const load = useCallback(async () => {
    const t = live.current;
    if (!t) return;
    if (__DEV__ && t === PREVIEW) { setView((v) => (v && v.owner === 'Preview' ? { ...v, now: Date.now() } : sample())); return; }
    try {
      const v = await call<AgentView>('/api/gd/agent', t);
      if (live.current === t) { setView(v); setErr(null); }
    } catch (e) { if (live.current === t) setErr(e instanceof Error ? e.message : String(e)); }
  }, []);

  useEffect(() => {
    if (!token) { setView(null); return; }
    void load();
    let timer = setInterval(() => void load(), 8_000);
    const sub = AppState.addEventListener('change', (s) => {
      clearInterval(timer);
      if (s === 'active') { void load(); timer = setInterval(() => void load(), 8_000); }
    });
    return () => { clearInterval(timer); sub.remove(); };
  }, [token, load]);

  const link = useCallback(async (text: string) => {
    const t = tokenFrom(text);
    if (!t) return false;
    if (!(__DEV__ && t === PREVIEW)) {
      // Check the link works before keeping it.
      try { await call<AgentView>('/api/gd/agent', t); } catch { return false; }
    }
    await AsyncStorage.setItem(KEY, t);
    setView(null);
    setToken(t);
    return true;
  }, []);

  const unlink = useCallback(async () => {
    await AsyncStorage.removeItem(KEY);
    setToken(null); setView(null);
  }, []);

  const markSeen = useCallback((id: string) => { setSeen(id); void AsyncStorage.setItem(SEEN, id); }, []);

  /** Preview: the same actions, applied to the sample. */
  const local = useCallback((action: string, body: Record<string, unknown>): AgentView => {
    const v = view ?? sample();
    const next: AgentView = { ...v, now: Date.now() };
    if (action === 'power') next.status = body.on ? 'on' : 'paused';
    if (action === 'cancel') next.orders = v.orders.map((o) => (o.id === body.orderId ? { ...o, status: 'cancelled' } : o));
    if (action === 'rules' && body.rules) next.rules = body.rules as AgentView['rules'];
    setView(next);
    return next;
  }, [view]);

  const act = useCallback(async <T = AgentView,>(action: string, body: unknown = {}): Promise<T> => {
    const t = live.current;
    if (!t) throw new Error('Link your agent first.');
    if (__DEV__ && t === PREVIEW) {
      if (action === 'link') return { token: 'sk_preview_link_not_real_a7k3' } as T;
      return local(action, body as Record<string, unknown>) as T;
    }
    const out = await call<T>(`/api/gd/agent/${action}`, t, body);
    const v = (out as { view?: AgentView })?.view ?? (out && typeof out === 'object' && 'status' in (out as object) && 'rules' in (out as object) ? (out as unknown as AgentView) : null);
    if (v) setView(v);
    return out;
  }, [local]);

  const ask = useCallback(async (game: Game, text: string) => {
    const t = live.current;
    if (!t) throw new Error('Link your agent first.');
    if (__DEV__ && t === PREVIEW) {
      const v = view ?? sample();
      const r = parseAsk(text, game, v);
      if (!r.ok) return { reply: r.reply, order: null };
      const order: AgentOrder = { ...r.order, id: `p${Date.now()}`, createdAt: Date.now(), status: 'waiting', via: 'sesame' };
      setView({ ...v, orders: [order, ...v.orders] });
      return { reply: r.reply, order };
    }
    const out = await call<{ reply: string; order: AgentOrder | null; view: AgentView }>('/api/gd/agent/ask', t, { gameId: game.id, text });
    setView(out.view);
    return { reply: out.reply, order: out.order };
  }, [view]);

  const value = useMemo<Api>(() => ({ ready, token, preview, view, err, link, unlink, act, ask, seenBlock, markSeen }),
    [ready, token, preview, view, err, link, unlink, act, ask, seenBlock, markSeen]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
