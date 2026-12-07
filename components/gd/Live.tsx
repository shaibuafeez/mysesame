'use client';

// Live: who is streaming right now, and the game panel a stream sits beside. The studio and the
// watch screen are in GoLive.tsx; rooms run on the live worker (infra/live-worker).

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { isOver, odds, useEventView, useNow } from '@/lib/gd/client';
import { nameOf } from '@/lib/gd/people';
import { elapsed, fetchLiveList, liveConfigured, type LiveListed } from '@/lib/live/room';
import type { Mkt } from '@/lib/gd/types';
import Character from './Character';
import { HumanBadge } from './Human';
import { sides } from './parts';

export const Bars = ({ c = 'var(--ink)' }: { c?: string }) => (
  <svg width="11" height="11" viewBox="0 0 12 12" aria-hidden><rect x="0" y="5" width="2.4" height="7" rx="1.2" fill={c} /><rect x="4.8" y="1" width="2.4" height="11" rx="1.2" fill={c} /><rect x="9.6" y="6.5" width="2.4" height="5.5" rx="1.2" fill={c} /></svg>
);
/** "League: A vs. B" → "A v B". */
export const tidy = (t: string) => t.replace(/^[^:]{2,60}:\s+/, '').replace(/\s+vs\.?\s+/i, ' v ');

export const Eye = () => <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></svg>;
export const Heart = () => <svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor" aria-hidden><path d="M12 21s-7.5-4.6-9.5-9.2C1.2 8.6 3.3 5 6.8 5c2 0 3.4 1.1 4.2 2.3h2C13.8 6.1 15.2 5 17.2 5c3.5 0 5.6 3.6 4.3 6.8C19.5 16.4 12 21 12 21z" /></svg>;

// ── who is live ─────────────────────────────────────────────────────────────────────────────────

export function useLiveList(everyMs = 20_000) {
  const [rooms, setRooms] = useState<LiveListed[] | null>(null);
  useEffect(() => {
    if (!liveConfigured) return;
    let dead = false;
    const load = () => fetchLiveList().then((r) => { if (!dead) setRooms(r); });
    const first = setTimeout(load, 0);
    const t = setInterval(() => { if (!document.hidden) void load(); }, everyMs);
    return () => { dead = true; clearTimeout(first); clearInterval(t); };
  }, [everyMs]);
  return rooms;
}

/** "Live now": people streaming right now, on the board and in People. */
export function LiveNow() {
  const rooms = useLiveList();
  const now = useNow(30_000);
  if (!rooms?.length) return null;
  return (
    <section className="gd-lv-row" aria-labelledby="lv-row-h">
      <h2 id="lv-row-h" className="gd-lv-rowh"><Bars />Live now</h2>
      <div className="gd-lv-strip">
        {rooms.map((r) => (
          <Link key={r.key} href={`/gameday/live/${r.key}`} className="gd-lv-card">
            <span className="face"><Character owner={r.key} size={56} ring /><i className="pill"><Bars c="#fff" />LIVE</i></span>
            <span className="t">
              <b>{nameOf(r.key)}<HumanBadge owner={r.key} size={13} /></b>
              <small>{tidy(r.game?.title ?? r.title ?? 'Live')}</small>
              <small className="meta"><Eye />{r.watching} · {elapsed(now - r.startedAt)}</small>
            </span>
          </Link>
        ))}
      </div>
    </section>
  );
}

// ── the room ────────────────────────────────────────────────────────────────────────────────────

export function GamePanel({ gameId, onPick }: { gameId: string; onPick: (m: Mkt, isYes: boolean) => void }) {
  const { data: v } = useEventView(gameId);
  if (!v) return <span className="gd-sk" style={{ height: 120, borderRadius: 20 }} />;
  const ss = sides(v.game);
  return (
    <div className="gd-lv-game">
      <Link href={`/gameday/${encodeURIComponent(gameId)}`} className="title">{tidy(v.game.title)}{v.score?.left != null && <b className="d">{v.score.left}:{v.score.right}</b>}</Link>
      <div className="px">
        {ss.map((x) => (
          <button key={x.m.id} type="button" disabled={x.m.status !== 'open' || x.m.price.buyYes == null || isOver(v.score)} onClick={() => onPick(x.m, true)}>
            <small>{x.name}</small><b className="d">{odds(x.m.price.buyYes)}</b>
          </button>
        ))}
      </div>
    </div>
  );
}
