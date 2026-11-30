// The app's backend is the Sesame website: its /api/gd routes already talk to Jupiter Predict,
// Polymarket and Solana, and keep the keys server-side. In the simulator the Mac's localhost is
// reachable directly; a phone needs EXPO_PUBLIC_API_URL set to the deployed site.

import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import type {
  Board, Book, Depth, EventView, LeaderMetric, LeaderPeriod, Leaders, Topics, TopicView,
} from '../../lib/gd/types';

export const API = (process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:3417').replace(/\/$/, '');

export async function getJson<T>(path: string): Promise<T> {
  const r = await fetch(`${API}${path}`, { headers: { accept: 'application/json' } });
  const j = await r.json().catch(() => null);
  if (!r.ok) throw new Error(j?.error || `Request failed (${r.status}).`);
  return j as T;
}

/** Polls while the app is in front; pauses in the background so a closed app costs nothing. */
export function usePoll<T>(path: string | null, everyMs: number) {
  const [data, setData] = useState<T | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [shown, setShown] = useState(path);
  const live = useRef(path);
  live.current = path;
  if (path !== shown) { setShown(path); setData(null); setErr(null); }
  const load = useCallback(async () => {
    const p = live.current;
    if (!p) return;
    try {
      const d = await getJson<T>(p);
      if (live.current === p) { setData(d); setErr(null); }
    } catch (e) { if (live.current === p) setErr(e instanceof Error ? e.message : String(e)); }
  }, []);
  useEffect(() => {
    if (!path) return;
    void load();
    let t = setInterval(() => void load(), everyMs);
    const sub = AppState.addEventListener('change', (s) => {
      clearInterval(t);
      if (s === 'active') { void load(); t = setInterval(() => void load(), everyMs); }
    });
    return () => { clearInterval(t); sub.remove(); };
  }, [path, everyMs, load]);
  return { data, err, reload: load };
}

export const useBoard = () => usePoll<Board>('/api/gd/board', 10_000);
export const useEventView = (id: string) => usePoll<EventView>(`/api/gd/event/${encodeURIComponent(id)}`, 6_000);
export const useTopics = (cat: string) => usePoll<Topics>(`/api/gd/topics?cat=${encodeURIComponent(cat)}`, 60_000);
export const useTopic = (id: string) => usePoll<TopicView>(`/api/gd/topic/${encodeURIComponent(id)}`, 8_000);
export const useLeaders = (p: LeaderPeriod, m: LeaderMetric) => usePoll<Leaders>(`/api/gd/leaders?period=${p}&metric=${m}`, 120_000);
export const useBook = (owner: string | null) => usePoll<Book>(owner ? `/api/gd/book?owner=${owner}` : null, 10_000);
export const useDepth = (marketId: string | null) => usePoll<Depth>(marketId ? `/api/gd/depth?market=${encodeURIComponent(marketId)}` : null, 5_000);

/** A wallet from Jupiter's public feed with bets on several games right now (read only). */
export async function liveBookOwner(): Promise<string | null> {
  try { return (await getJson<{ owner: string | null }>('/api/gd/livebook')).owner ?? null; } catch { return null; }
}

/** The sport photographs live on the website. */
export const photo = (file: string) => `${API}/gameday/${file}`;
