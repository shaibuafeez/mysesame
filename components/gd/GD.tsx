'use client';

// Shared game-day state for the header, the board and a match: whose book is on screen (the
// connected wallet, or a public wallet being watched read-only), the board, eligibility, the
// person's own limits, follows, and information-only alerts.

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useSolWallet } from '@/components/sol/Wallet';
import {
  openGames, spentToday, useAlerts, useBoard, useBook, useEligibility, useFollows, useLimits,
  type Alert, type Eligibility, type Limits,
} from '@/lib/gd/client';
import type { Board, Book } from '@/lib/gd/types';

interface Ctx {
  board: Board | null; boardErr: string | null;
  book: Book | null; bookErr: string | null; reloadBook: () => void;
  /** Whose positions are shown. */
  owner: string | null;
  /** True when that is the signed-in account's own book, so trading is possible. */
  own: boolean;
  watching: string | null;
  watch: (a: string | null) => void;
  elig: Eligibility; retryElig: () => void;
  limits: Limits; setLimits: (l: Limits) => void; spent: number; record: (usd: number) => void; inGames: Set<string>;
  follows: Set<string>; toggleFollow: (id: string) => void;
  alerts: Alert[]; clearAlerts: () => void;
  limitsOpen: boolean; setLimitsOpen: (b: boolean) => void;
}

const GDCtx = createContext<Ctx | null>(null);
export function useGD(): Ctx { const c = useContext(GDCtx); if (!c) throw new Error('useGD outside GameDay'); return c; }

const isAddr = (a: string | null) => !!a && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(a);

export function GameDay({ children }: { children: ReactNode }) {
  const { address } = useSolWallet();
  const params = useSearchParams();
  const router = useRouter();
  const path = usePathname();
  // A watched book lives in the URL (?watch=), so it can be shared, and any link away from it (which
  // drops the parameter) brings the person back to their own book. It works signed in or out.
  const qWatch = params.get('watch');
  const watching = isAddr(qWatch) ? qWatch : null;
  const watch = useCallback((a: string | null) => {
    const q = new URLSearchParams(params.toString());
    if (a) q.set('watch', a); else q.delete('watch');
    router.replace(`${path}${q.size ? `?${q}` : ''}`, { scroll: false });
  }, [params, path, router]);

  const owner = watching ?? address;
  const own = !!address && !watching;
  const { data: board, err: boardErr } = useBoard();
  const { data: book, err: bookErr, reload: reloadBook } = useBook(owner);
  const { e: elig, retry: retryElig } = useEligibility();
  const { limits, setLimits, ledger, record } = useLimits(address ?? null);
  const [follows, toggleFollow] = useFollows();
  const positions = useMemo(() => (book?.owner === owner ? book.positions : []), [book, owner]);
  const spent = spentToday(ledger, own ? positions : []);
  const inGames = useMemo(() => openGames(own ? positions : []), [own, positions]);

  const games = useMemo(() => {
    const m = new Map((board?.games ?? []).map((g) => [g.id, g]));
    for (const g of book?.games ?? []) m.set(g.id, g);
    return [...m.values()];
  }, [board, book]);
  const scores = useMemo(() => ({ ...(board?.scores ?? {}), ...(book?.scores ?? {}) }), [board, book]);
  const watched = useMemo(() => new Set([...follows, ...positions.map((p) => p.eventId ?? '')]), [follows, positions]);
  const { alerts, clear: clearAlerts } = useAlerts(games, scores, positions, watched, owner, book?.owner === owner);
  const [limitsOpen, setLimitsOpen] = useState(false);

  const value: Ctx = {
    board, boardErr, book: book?.owner === owner ? book : null, bookErr, reloadBook: () => { void reloadBook(); },
    owner, own, watching, watch,
    elig, retryElig, limits, setLimits, spent, record, inGames,
    follows, toggleFollow, alerts, clearAlerts, limitsOpen, setLimitsOpen,
  };
  return <GDCtx.Provider value={value}>{children}</GDCtx.Provider>;
}
