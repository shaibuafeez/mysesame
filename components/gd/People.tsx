'use client';

// People: follow bettors, see their bets as they land, and copy one in a tap ("Same bet" opens the
// ticket on the same side; you still confirm). Follows live on this device. Bets come from
// Jupiter's public wallet history, so anyone can be followed without signing up for anything.

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { odds, useCrowd, useLeaders, useNow } from '@/lib/gd/client';
import { useGD } from './GD';
import { Logo, shortName } from './parts';
import { agoShort, move, tailHref, usd0, nameOf } from '@/lib/gd/people';
import { usePeople, usePeopleFeed } from '@/lib/gd/peopleClient';
import type { FeedBet } from '@/lib/gd/types';
import Character from './Character';
import { HumanBadge } from './Human';
import { openProfile } from './Crowd';
import { LiveNow } from './Live';
import { BetsFeed, PerpsRow } from './Social';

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
      <Link href="/gameday/people" aria-current={current === 'following' ? 'page' : undefined}>Feed</Link>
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

/** The feed: every bet landing now as posts, with who to follow and open trades beside it. */
export function PeopleScreen() {
  return (
    <main className="gd-main gd-pp-main gd-fd-page">
      <div className="gd-pp-top">
        <h1 className="gd-pp-h1">Feed</h1>
        <Link href="/gameday/live/go" className="gd-pp-golive"><CamIcon />Go live</Link>
      </div>
      <PeopleTabs current="following" />
      <div className="gd-fd-cols">
        <div className="main">
          <LiveNow />
          <BetsFeed />
        </div>
        <aside className="side">
          <WhoToFollow />
          <PerpsRow />
        </aside>
      </div>
    </main>
  );
}

const CamIcon = () => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><rect x="3" y="6.5" width="13" height="11" rx="3" /><path d="M16 10.5l5-3v9l-5-3" /></svg>;

/** Who to follow: a plain list, the way every feed does it. A face, a name, one line on how their
 *  week went, their latest bet, and Follow. Only people who got at least one bet right this week:
 *  those in profit first, then by right calls. Real wallets and real numbers from public history. */
function WhoToFollow() {
  const { data } = useLeaders('weekly', 'pnl');
  const { data: crowd } = useCrowd();
  const { board } = useGD();
  const { isFollowing } = usePeople();
  const top = (data?.leaders ?? []).filter((l) => l.correct > 0 || l.pnlUsd > 0)
    .sort((a, b) => Number(b.pnlUsd > 0) - Number(a.pnlUsd > 0) || (b.pnlUsd > 0 ? b.pnlUsd - a.pnlUsd : b.correct - a.correct)).slice(0, 6);
  const shown = top.filter((l) => !isFollowing(l.owner));
  if (data && !shown.length) return null;
  const last = (owner: string) => (crowd?.trades ?? []).find((t) => t.owner === owner && t.isBuy && t.price != null && t.price > 0 && t.price < 1);
  return (
    <section className="gd-pp-section" aria-labelledby="pp-who-h">
      <div className="gd-pp-rowh2"><h2 id="pp-who-h" className="gd-pp-h2">Who to follow</h2><Link href="/gameday/leaders" className="gd-pp-more">See Top</Link></div>
      <div className="gd-card gd-pp-wl">
        {!data ? [0, 1, 2].map((i) => <span key={i} className="gd-sk" style={{ height: 52, margin: '10px 16px', borderRadius: 14 }} />) : shown.map((l) => {
          const n = l.correct + l.wrong;
          const t = last(l.owner);
          const g = t ? board?.games.find((x) => x.id === t.eventId) : undefined;
          const team = g && t && t.isYes ? (t.marketTitle === g.left.name ? g.left : t.marketTitle === g.right.name ? g.right : null) : null;
          return (
            <div key={l.owner} className="row">
              <button type="button" className="who" onClick={() => openProfile(l.owner)} aria-label={`Open the record of ${nameOf(l.owner)}`}>
                <Character owner={l.owner} size={48} />
                <span className="tx">
                  <b>{nameOf(l.owner)}<HumanBadge owner={l.owner} size={12} /></b>
                  <span>{l.pnlUsd > 0 && <em className="up">+{usd0(l.pnlUsd)} this week</em>}{l.pnlUsd > 0 && n > 0 && ' · '}{n > 0 && `${l.correct} of ${n} right`}</span>
                  {t && <span className="bet">{team && <span className="cr"><Logo t={team} size={18} /></span>}{t.isYes ? `Backed ${shortName(t.pick)}` : `Bet against ${shortName(t.marketTitle)}`} at {odds(t.price)}</span>}
                </span>
              </button>
              <FollowButton owner={l.owner} small />
            </div>
          );
        })}
      </div>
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
