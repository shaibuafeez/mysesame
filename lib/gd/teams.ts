'use client';

// The teams a fan follows, and the games they said "Not interested" to. Both kept on this device,
// shared across tabs and components (the same way as the people you follow).

import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Team } from './types';

const TEAMS = 'sesame.teams';
const NOPE = 'sesame.notint';
const EVENT = 'sesame:teams';

/** A team across games: its sport and its name, as the venue spells it. */
export const teamKey = (t: Pick<Team, 'name'>, sport: string) => `${sport}:${t.name.trim().toLowerCase()}`;

function load(key: string): string[] {
  try { const v = JSON.parse(localStorage.getItem(key) ?? '[]'); return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []; } catch { return []; }
}
function save(key: string, v: string[]) {
  try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* private window */ }
  window.dispatchEvent(new Event(EVENT));
}

function useList(key: string, cap: number) {
  const [list, setList] = useState<string[]>([]);
  useEffect(() => {
    const sync = () => setList(load(key));
    const first = setTimeout(sync, 0);
    window.addEventListener('storage', sync);
    window.addEventListener(EVENT, sync);
    return () => { clearTimeout(first); window.removeEventListener('storage', sync); window.removeEventListener(EVENT, sync); };
  }, [key]);
  const toggle = useCallback((id: string) => {
    const cur = load(key);
    save(key, cur.includes(id) ? cur.filter((x) => x !== id) : [id, ...cur].slice(0, cap));
  }, [key, cap]);
  const set = useMemo(() => new Set(list), [list]);
  return { list, set, toggle };
}

/** Teams you follow (keys from `teamKey`). */
export const useTeams = () => useList(TEAMS, 40);
/** Games you dismissed from For you. */
export const useNotInterested = () => useList(NOPE, 200);
