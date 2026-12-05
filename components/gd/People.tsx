'use client';

// People: follow bettors, see their bets as they land, and copy one in a tap ("Same bet" opens the
// ticket on the same side; you still confirm). Follows live on this device. Bets come from
// Jupiter's public wallet history, so anyone can be followed without signing up for anything.

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { odds, useLeaders, useNow } from '@/lib/gd/client';
import { agoShort, move, tailHref, usd0, nameOf } from '@/lib/gd/people';
import { usePeople, usePeopleFeed } from '@/lib/gd/peopleClient';
import type { FeedBet } from '@/lib/gd/types';
import Character from './Character';
import { HumanBadge } from './Human';
import { openProfile } from './Crowd';
import { LiveNow } from './Live';
import { Updating } from './Loading';

export function FollowButton({ owner, small }: { owner: string; small?: boolean }) {
  const { isFollowing, toggle } = usePeople();
  const on = isFollowing(owner);
  return (
    <button type="button" className={`gd-pp-follow${on ? ' on' : ''}${small ? ' sm' : ''}`} aria-pressed={on} onClick={(e) => { e.stopPropagation(); toggle(owner); }}>
      {on && <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>}
      {on ? 'Following' : 'Follow'}
    </button>
  );
}

export function PeopleTabs({ current }: { current: 'following' | 'top' }) {
  return (
    <nav className="gd-pp-tabs" aria-label="People">
      <Link href="/gameday/people" aria-current={current === 'following' ? 'page' : undefined}>Following</Link>
      <Link href="/gameday/leaders" aria-current={current === 'top' ? 'page' : undefined}>Top</Link>
    </nav>
  );
}

const Bars = () => (
  <svg width="11" height="11" viewBox="0 0 12 12" aria-hidden><rect x="0" y="5" width="2.4" height="7" rx="1.2" fill="var(--ink)" /><rect x="4.8" y="1" width="2.4" height="11" rx="1.2" fill="var(--ink)" /><rect x="9.6" y="6.5" width="2.4" height="5.5" rx="1.2" fill="var(--ink)" /></svg>
);

function Price({ b }: { b: FeedBet }) {
  const d = move(b);
  return (
    <span className="px">
      odds {odds(b.price)}{b.now != null && b.open && <>, <b className={d > 0 ? 'up' : d < 0 ? 'dn' : ''}>now {odds(b.now)}</b></>}
    </span>
  );
}

export function BetCard({ b, now, compact }: { b: FeedBet; now: number; compact?: boolean }) {
  return (
    <article className={`gd-pp-bet${compact ? ' compact' : ''}`}>
      <div className="top">
        <button type="button" className="face" aria-label={`Open ${nameOf(b.owner)}`} onClick={() => openProfile(b.owner)}><Character owner={b.owner} size={compact ? 28 : 36} /></button>
        <span className="who">{nameOf(b.owner)}<HumanBadge owner={b.owner} size={12} /></span>
        <span className="ago">{agoShort(b.at, now)}</span>
      </div>
      <div className="mid">
        <div className="what">
          <b>{usd0(b.costUsd)} on {b.pick}</b>
          <span className="sub">{b.open && b.sports && <Bars />}<Price b={b} /></span>
          {!compact && <span className="game">{b.game}</span>}
        </div>
        {b.open
          ? <Link href={tailHref(b)} className="gd-pp-same">Same bet</Link>
          : <span className="gd-pp-done">Settled</span>}
      </div>
    </article>
  );
}

/** The Following tab: their newest bets, or people to follow. */
export function PeopleScreen() {
  const { follows } = usePeople();
  const { data, err } = usePeopleFeed(follows);
  const now = useNow(30_000);
  return (
    <main className="gd-main gd-pp-main">
      <div className="gd-pp-top">
        <div>
          <h1 className="gd-pp-h1">People</h1>
          <p className="gd-lede">Follow bettors to see their bets as they land. Same bet places their pick for you at today&rsquo;s price.</p>
        </div>
        <span className="gd-pp-go">
          <Link href="/gameday/live/go" className="gd-pp-golive">Go live</Link>
          <small>Stream a game with your bets on screen</small>
        </span>
      </div>
      <PeopleTabs current="following" />
      <LiveNow />
      <div className="gd-pp-cols">
        <div>
          {!follows.length ? <NoOneYet /> : err && !data ? <Updating /> : !data ? (
            <div className="gd-pp-feed">{[0, 1, 2].map((i) => <span key={i} className="gd-sk" style={{ height: 118, borderRadius: 20 }} />)}</div>
          ) : !data.items.length ? <p className="gd-empty">No bets from them lately.</p> : (
            <div className="gd-pp-feed">{data.items.map((b) => <BetCard key={b.id} b={b} now={now} />)}</div>
          )}
        </div>
        <TopSide />
      </div>
    </main>
  );
}

/** Beside the feed on wide screens: this week's best, one tap to follow. */
function TopSide() {
  const { data } = useLeaders('weekly', 'pnl');
  const top = (data?.leaders ?? []).slice(0, 5);
  return (
    <aside className="gd-pp-side" aria-label="Top this week">
      <h2>Top this week</h2>
      <div className="gd-pp-list">
        {top.map((l) => (
          <div key={l.owner} className="row">
            <button type="button" className="face" aria-label={`Open ${nameOf(l.owner)}`} onClick={() => openProfile(l.owner)}><Character owner={l.owner} size={36} /></button>
            <span className="t"><b>{nameOf(l.owner)}<HumanBadge owner={l.owner} size={13} /></b><small className={l.pnlUsd >= 0 ? 'up' : 'dn'}>{l.pnlUsd >= 0 ? '+' : '−'}{usd0(Math.abs(l.pnlUsd))} this week</small></span>
            <FollowButton owner={l.owner} small />
          </div>
        ))}
        {!top.length && [0, 1, 2].map((i) => <span key={i} className="gd-sk" style={{ height: 60 }} />)}
      </div>
      <Link href="/gameday/leaders" className="gd-pp-more">See Top</Link>
    </aside>
  );
}

/** Following nobody yet: the faces of this week's best, pointing at the list beside it. */
function NoOneYet() {
  const { data } = useLeaders('weekly', 'pnl');
  const top = (data?.leaders ?? []).slice(0, 3);
  return (
    <section className="gd-pp-empty">
      <div className="faces" aria-hidden>{top.map((l) => <Character key={l.owner} owner={l.owner} size={56} ring />)}</div>
      <b>No one yet</b>
      <p className="gd-lede" style={{ textAlign: 'center', margin: 0 }}>Follow someone from Top this week, and their bets show up here as they land.</p>
    </section>
  );
}

/** On the board: the newest open bets from people you follow. */
export function FollowingRow() {
  const { follows } = usePeople();
  const { data } = usePeopleFeed(follows);
  const now = useNow(30_000);
  const open = useMemo(() => (data?.items ?? []).filter((b) => b.open).slice(0, 8), [data]);
  if (!follows.length || !open.length) return null;
  return (
    <section className="gd-pp-row" aria-labelledby="pp-row-h">
      <Link href="/gameday/people" className="gd-pp-rowh"><h2 id="pp-row-h">Following</h2><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M9 6l6 6-6 6" /></svg></Link>
      <div className="gd-pp-strip">{open.map((b) => <BetCard key={b.id} b={b} now={now} compact />)}</div>
    </section>
  );
}

/** A toast when someone you follow places a new bet while Sesame is open. */
export function FollowToast() {
  const { follows } = usePeople();
  const { data } = usePeopleFeed(follows);
  const seen = useRef<Set<string> | null>(null);
  const [show, setShow] = useState<FeedBet | null>(null);
  useEffect(() => {
    if (!data) return;
    if (seen.current === null) { seen.current = new Set(data.items.map((b) => b.id)); return; }
    const fresh = data.items.find((b) => b.open && !seen.current!.has(b.id) && Date.now() - b.at < 15 * 60_000);
    data.items.forEach((b) => seen.current!.add(b.id));
    if (!fresh) return;
    setShow(fresh);
    const t = setTimeout(() => setShow(null), 7000);
    return () => clearTimeout(t);
  }, [data]);
  if (!show) return null;
  return (
    <div className="gd-ag-toast gd-pp-toast" role="status">
      <Character owner={show.owner} size={30} />
      <span>{nameOf(show.owner)} bet {usd0(show.costUsd)} on {show.pick}</span>
      <Link href={tailHref(show)} className="go">Same bet</Link>
    </div>
  );
}
