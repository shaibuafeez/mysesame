'use client';

// Which wallets are verified humans, for the badge. Every badge on a screen asks at once; the asks
// are gathered for a moment and sent as one request, and answers are kept for five minutes.

import { useEffect, useState } from 'react';

const known = new Map<string, { at: number; v: boolean }>();
const waiting = new Set<string>();
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setTimeout> | null = null;

function flush() {
  timer = null;
  const ask = [...waiting];
  waiting.clear();
  if (!ask.length) return;
  for (let i = 0; i < ask.length; i += 150) {
    const batch = ask.slice(i, i + 150);
    void fetch(`/api/gd/humans?owners=${batch.join(',')}`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : { humans: [] }))
      .catch(() => ({ humans: [] }))
      .then((j: { humans?: string[] }) => {
        const yes = new Set(j.humans ?? []);
        for (const o of batch) known.set(o, { at: Date.now(), v: yes.has(o) });
        listeners.forEach((l) => l());
      });
  }
}

function want(owner: string) {
  const k = known.get(owner);
  if (k && Date.now() - k.at < 300_000) return;
  waiting.add(owner);
  timer ??= setTimeout(flush, 60);
}

/** Marks a wallet verified right away (after it verifies on this device). */
export function markHuman(owner: string) { known.set(owner, { at: Date.now(), v: true }); listeners.forEach((l) => l()); }

/** True once `owner` is known to be a verified human. */
export function useIsHuman(owner: string | null | undefined): boolean {
  const [, bump] = useState(0);
  useEffect(() => {
    if (!owner) return;
    const on = () => bump((n) => n + 1);
    listeners.add(on);
    want(owner);
    return () => { listeners.delete(on); };
  }, [owner]);
  return !!owner && !!known.get(owner)?.v;
}
