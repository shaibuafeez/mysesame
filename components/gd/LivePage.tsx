'use client';

// Live: every game being played now, each a card with its score and its odds one tap from a bet,
// and the people streaming on top. A card opens the game (its broadcast first, when it has one);
// "Watch together" opens its room. When nothing is on, the games starting next. The full-screen
// room itself is unchanged (Room.tsx).

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { isOver, useCrowd, useNow } from '@/lib/gd/client';
import type { Game, Score } from '@/lib/gd/types';
import { useGD } from './GD';
import { LiveNow, useLiveList } from './Live';
import Character from './Character';
import { SkTiles } from './Loading';
import { leadOf, Logo, Photo, photoFor, Row, shortName, sideName, sideOdds, sides, statusOf } from './parts';

const SPORTS = ['Soccer', 'Basketball', 'Football', 'Hockey', 'Tennis', 'MMA', 'Baseball', 'Cricket', 'Esports'];
const Cam = () => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><rect x="3" y="6.5" width="13" height="11" rx="3" /><path d="M16 10.5l5-3v9l-5-3" /></svg>;
const Play = () => <svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor" aria-hidden><path d="M7 4.5v15l13-7.5z" /></svg>;
const Together = () => <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><circle cx="9" cy="8.5" r="3.2" /><path d="M3.5 19.5a5.5 5.5 0 0111 0" /><circle cx="16.5" cy="9.5" r="2.6" /><path d="M16 14.2a4.6 4.6 0 014.8 5.3" /></svg>;

function LiveCard({ g, s, now, faces, streaming }: { g: Game; s?: Score; now: number; faces: string[]; streaming: number }) {
  const st = statusOf(g, s, now);
  const [l, r] = leadOf(s);
  const ss = sides(g);
  const href = `/gameday/${encodeURIComponent(g.id)}`;
  return (
    <article className="gd-lvc">
      <Link href={`${href}${g.stream ? '?watch=1' : ''}`} className="gd-lvc-hit" aria-label={`${g.left.name} v ${g.right.name}`} />
      <div className="gd-lvc-art" aria-hidden>
        <Photo g={g} p={photoFor(g)} />
        <div className="chips">
          <span className="gd-gchip">{g.leagueName}</span>
          {g.stream && <span className="gd-gchip"><Play />Watch</span>}
          <span className="gd-gchip r">{st.live && <span className="gd-dot" />}{st.text}</span>
        </div>
      </div>
      <div className="gd-lvc-body">
        <div className={`team${r ? ' trail' : ''}`}><Logo t={g.left} size={28} /><b>{sideName(g.left, g.sport)}</b><span className="sc d">{s?.left ?? ''}</span></div>
        <div className={`team${l ? ' trail' : ''}`}><Logo t={g.right} size={28} /><b>{sideName(g.right, g.sport)}</b><span className="sc d">{s?.right ?? ''}</span></div>
        <div className={`px n${ss.length}`}>
          {ss.map((x) => x.pct == null
            ? <span key={x.m.id} className="b off"><small>{x.draw ? 'Draw' : shortName(x.name)}</small><b className="d">-</b></span>
            : <Link key={x.m.id} href={`${href}?m=${encodeURIComponent(x.m.id)}&side=yes`} className="b"><small>{x.draw ? 'Draw' : shortName(x.name)}</small><b className="d">{sideOdds(x)}</b></Link>)}
        </div>
        <div className="foot">
          {faces.length > 0 && <span className={`faces${streaming ? ' live' : ''}`}>{faces.slice(0, 3).map((o) => <Character key={o} owner={o} size={24} />)}</span>}
          <span className="who">{streaming ? `${streaming} streaming` : faces.length ? `${faces.length} betting` : ''}</span>
          <Link href={`/gameday/room/${encodeURIComponent(g.id)}`} className="room"><Together />Watch together</Link>
        </div>
      </div>
    </article>
  );
}

export default function LivePage() {
  const { board } = useGD();
  const rooms = useLiveList();
  const { data: crowd } = useCrowd();
  const now = useNow(30_000);
  const [sport, setSport] = useState('All');

  const scores = useMemo(() => board?.scores ?? {}, [board]);
  const live = useMemo(() => {
    const on = (board?.games ?? []).filter((g) => g.live && g.winner.length >= 2 && !isOver(scores[g.id]));
    const hosts = (id: string) => (rooms ?? []).filter((x) => x.game?.id === id).length;
    // People streaming first, then sports before esports (Sesame is for the game you are watching),
    // then the busiest.
    return on.sort((a, b) => hosts(b.id) - hosts(a.id) || Number(a.sport === 'Esports') - Number(b.sport === 'Esports') || b.volumeUsd - a.volumeUsd);
  }, [board, scores, rooms]);
  const next = useMemo(() => (board?.games ?? []).filter((g) => !g.live && g.beginAt && g.beginAt * 1000 > now).sort((a, b) => (a.beginAt ?? 0) - (b.beginAt ?? 0)).slice(0, 6), [board, now]);
  const bettors = useMemo(() => {
    const m = new Map<string, string[]>();
    for (const t of crowd?.trades ?? []) {
      if (!t.isBuy) continue;
      const a = m.get(t.eventId) ?? [];
      if (!a.includes(t.owner)) a.push(t.owner);
      m.set(t.eventId, a);
    }
    return m;
  }, [crowd]);

  const sportsHere = SPORTS.filter((x) => live.some((g) => g.sport === x));
  const shown = sport === 'All' ? live : live.filter((g) => g.sport === sport);

  return (
    <main className="gd-main gd-lvp">
      <header className="gd-lvp-head">
        <div>
          <h1 className="d">Live</h1>
          {board && <p className="n">{live.length ? <><span className="gd-dot" />{live.length} {live.length === 1 ? 'game' : 'games'} on now</> : 'Nothing on this minute'}</p>}
        </div>
        <Link href="/gameday/live/go" className="gd-pill ink gd-lvp-go"><Cam />Go live</Link>
      </header>

      <LiveNow />

      {!board ? <SkTiles n={3} /> : live.length ? (
        <section className="gd-sec" aria-label="Games on now">
          {sportsHere.length > 1 && (
            <div className="gd-seg" role="group" aria-label="Sport">
              {['All', ...sportsHere].map((x) => (
                <button key={x} type="button" aria-pressed={sport === x} onClick={() => setSport(x)}>{x}{x !== 'All' && <em>{live.filter((g) => g.sport === x).length}</em>}</button>
              ))}
            </div>
          )}
          <div className="gd-lvp-grid">
            {shown.map((g) => {
              const hosts = (rooms ?? []).filter((x) => x.game?.id === g.id).map((x) => x.key);
              return <LiveCard key={g.id} g={g} s={scores[g.id]} now={now} faces={hosts.length ? hosts : bettors.get(g.id) ?? []} streaming={hosts.length} />;
            })}
          </div>
        </section>
      ) : null}

      {board && next.length > 0 && live.length < 3 && (
        <section className="gd-sec" aria-labelledby="lvp-next">
          <div className="gd-sh"><div><h2 id="lvp-next">Starting soon</h2></div></div>
          <div className="gd-card gd-list">{next.map((g) => <Row key={g.id} g={g} s={scores[g.id]} now={now} />)}</div>
        </section>
      )}
    </main>
  );
}
