'use client';

// "For you": games ranked for this fan (lib/gd/rank.ts, shaped like X's open For You pipeline).
// Rows by reason (your teams, your people, because you bet, busy right now), each game with the one
// line that put it there and a "Not interested". Pick your teams in a sheet. Nothing is suggested
// once today's limit is used: the feed steps aside instead of nudging.

import { useEffect, useMemo, useState } from 'react';
import { rank, pickableTeams, type Rec, type RowKey } from '@/lib/gd/rank';
import { useNotInterested, useTeams } from '@/lib/gd/teams';
import { usePeople, usePeopleFeed } from '@/lib/gd/peopleClient';
import { nameOf } from '@/lib/gd/people';
import { useLockScroll } from '@/lib/gd/lockScroll';
import type { Game, Score } from '@/lib/gd/types';
import { useGD } from './GD';
import { Logo, Row } from './parts';

const ROWS: { key: RowKey; title: string }[] = [
  { key: 'teams', title: 'Your teams' },
  { key: 'people', title: 'Your people' },
  { key: 'because', title: 'Because you bet' },
  { key: 'busy', title: 'Busy right now' },
];

const X = () => <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" aria-hidden><path d="M6 6l12 12M18 6L6 18" /></svg>;
const Check = () => <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>;

type Pickable = ReturnType<typeof pickableTeams>[number];

function TeamChip({ t, on, onToggle }: { t: Pickable; on: boolean; onToggle: () => void }) {
  return (
    <button type="button" className="gd-tm" aria-pressed={on} onClick={onToggle}>
      <Logo t={{ name: t.name, abbr: t.abbr, logo: t.logo, color: t.color }} size={26} />
      <span className="nm">{t.name}</span>
      {on && <span className="ck"><Check /></span>}
    </button>
  );
}

/** The team picker: today's teams, busiest first, with a search. */
function TeamSheet({ teams, onClose }: { teams: Pickable[]; onClose: () => void }) {
  const { set, toggle } = useTeams();
  const [q, setQ] = useState('');
  useLockScroll(true, null);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', esc);
    return () => document.removeEventListener('keydown', esc);
  }, [onClose]);
  const shown = (q.trim() ? teams.filter((t) => `${t.name} ${t.league} ${t.sport}`.toLowerCase().includes(q.trim().toLowerCase())) : teams).slice(0, 60);
  const mine = teams.filter((t) => set.has(t.key));
  return (
    <div className="gd-tr-scrim" onClick={onClose}>
      <section className="gd-card gd-tm-sheet" role="dialog" aria-modal="true" aria-label="Your teams" onClick={(e) => e.stopPropagation()}>
        <span className="gd-handle" aria-hidden />
        <div className="gd-tk-head" style={{ alignItems: 'center' }}>
          <h3>Your teams</h3>
          <button type="button" className="gd-x" aria-label="Close" onClick={onClose}>×</button>
        </div>
        <input className="gd-tm-q" type="search" placeholder="Search teams" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search teams" />
        <div className="gd-tm-scroll">
          {mine.length > 0 && !q && <div className="gd-tm-grid">{mine.map((t) => <TeamChip key={t.key} t={t} on onToggle={() => toggle(t.key)} />)}</div>}
          <div className="gd-tm-grid">{shown.filter((t) => q || !set.has(t.key)).map((t) => <TeamChip key={t.key} t={t} on={set.has(t.key)} onToggle={() => toggle(t.key)} />)}</div>
        </div>
        <button type="button" className="gd-pill ink" style={{ width: '100%', height: 50 }} onClick={onClose}>Done</button>
      </section>
    </div>
  );
}

function RecRow({ r, scores, now, onNope }: { r: Rec; scores: Record<string, Score | undefined>; now: number; onNope: () => void }) {
  return (
    <div className="gd-rec">
      <Row g={r.game} s={scores[r.game.id]} now={now} />
      <div className="why">
        {/* On a busy row the row's title is the reason; elsewhere say which team or person. */}
        <span>{r.row === 'busy' ? '' : r.reason}</span>
        <button type="button" onClick={onNope} aria-label={`Not interested in ${r.game.title}`} title="Not interested"><X /></button>
      </div>
    </div>
  );
}

export default function ForYouFeed({ now }: { now: number }) {
  const { board, book, own, limits, spent } = useGD();
  const teams = useTeams();
  const nope = useNotInterested();
  const people = usePeople();
  const { data: feed } = usePeopleFeed(people.follows);
  const { follows: starred } = useGD();
  const [picking, setPicking] = useState(false);

  const games = useMemo(() => board?.games ?? [], [board]);
  const scores = useMemo(() => ({ ...(board?.scores ?? {}), ...(book?.scores ?? {}) }) as Record<string, Score | undefined>, [board, book]);
  const pickable = useMemo(() => pickableTeams(games, now), [games, now]);

  const recs = useMemo(() => {
    if (!games.length) return null;
    // 1. what we know: bet history by league and sport, open bets, people's recent bets
    const byId = new Map<string, Game>([...games, ...(book?.games ?? [])].map((g) => [g.id, g]));
    const leagueBets = new Map<string, number>(), sportBets = new Map<string, number>();
    const held = new Set<string>();
    for (const p of book?.positions ?? []) {
      const g = p.eventId ? byId.get(p.eventId) : undefined;
      if (!g) continue;
      leagueBets.set(g.league, (leagueBets.get(g.league) ?? 0) + 1);
      sportBets.set(g.sport, (sportBets.get(g.sport) ?? 0) + 1);
      if (!p.claimed && !p.claimable && !p.marketResult) held.add(g.id);
    }
    const peopleBets = new Map<string, { names: string[]; count: number }>();
    for (const b of feed?.items ?? []) {
      if (!b.sports || !b.open) continue;
      const cur = peopleBets.get(b.eventId) ?? { names: [], count: 0 };
      if (!cur.names.includes(nameOf(b.owner))) { cur.names.push(nameOf(b.owner)); cur.count++; }
      peopleBets.set(b.eventId, cur);
    }
    const teamNames = new Map(pickable.map((t) => [t.key, t.name]));
    return rank(games, scores, { teams: teams.set, starred, held, dismissed: nope.set, leagueBets, sportBets, peopleBets, teamNames }, now);
  }, [games, scores, book, feed, teams.set, starred, nope.set, pickable, now]);

  // Responsible play: once today's limit is used, the feed stops suggesting.
  if (own && spent >= limits.perDay) return null;
  if (!recs) return null;
  const hasTeams = teams.list.length > 0;
  const rows = ROWS.map((r) => ({ ...r, items: recs[r.key] })).filter((r) => r.items.length);
  // Newcomers see what is busy; once they have teams or history, busy only fills an empty feed.
  const shownRows = rows.filter((r) => r.key !== 'busy' || rows.length === 1);
  if (!shownRows.length && hasTeams) return null;

  return (
    <section className="gd-sec" aria-labelledby="fyf-h">
      <div className="gd-sh">
        <div><h2 id="fyf-h">For you</h2></div>
        <button type="button" className="gd-pill glass sm r" onClick={() => setPicking(true)}>{hasTeams ? 'Your teams' : 'Pick your teams'}</button>
      </div>
      {!hasTeams && pickable.length > 0 && (
        <div className="gd-card gd-tm-strip" aria-label="Pick your teams">
          {pickable.slice(0, 10).map((t) => <TeamChip key={t.key} t={t} on={false} onToggle={() => teams.toggle(t.key)} />)}
        </div>
      )}
      {shownRows.map((r) => (
        <div key={r.key} className="gd-card gd-list">
          <div className="gd-fy-next"><span className="k">{r.title}</span></div>
          {r.items.map((x) => <RecRow key={x.game.id} r={x} scores={scores} now={now} onNope={() => nope.toggle(x.game.id)} />)}
        </div>
      ))}
      {picking && <TeamSheet teams={pickable} onClose={() => setPicking(false)} />}
    </section>
  );
}

