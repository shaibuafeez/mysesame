'use client';

// Who you follow (kept on this device) and their newest bets.

import { useCallback, useEffect, useState } from 'react';
import { usePoll } from './client';
import type { PeopleFeed, PerpsOf } from './types';

const KEY = 'sesame.people';
const EVENT = 'sesame:people';

function load(): string[] {
  try { const v = JSON.parse(localStorage.getItem(KEY) ?? '[]'); return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []; } catch { return []; }
}

/** The wallets you follow, shared across tabs and components. */
export function usePeople() {
  const [list, setList] = useState<string[]>([]);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const sync = () => { setList(load()); setReady(true); };
    const first = setTimeout(sync, 0);
    window.addEventListener('storage', sync);
    window.addEventListener(EVENT, sync);
    return () => { clearTimeout(first); window.removeEventListener('storage', sync); window.removeEventListener(EVENT, sync); };
  }, []);
  const toggle = useCallback((owner: string) => {
    const cur = load();
    const next = cur.includes(owner) ? cur.filter((x) => x !== owner) : [owner, ...cur].slice(0, 20);
    try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* private mode */ }
    window.dispatchEvent(new Event(EVENT));
  }, []);
  return { follows: list, ready, isFollowing: (o: string) => list.includes(o), toggle };
}

/** The newest bets of these wallets, refreshed every 30 s. */
export function usePeopleFeed(owners: string[]) {
  const key = [...new Set(owners)].sort().join(',');
  return usePoll<PeopleFeed>(key ? `/api/gd/people?owners=${key}` : null, 30_000);
}

/** The open Phoenix positions of these wallets (public), refreshed every 20 s. */
export function usePerpsOf(owners: string[]) {
  const key = [...new Set(owners)].sort().slice(0, 16).join(',');
  return usePoll<PerpsOf>(key ? `/api/gd/perpsof?owners=${key}` : null, 20_000);
}

