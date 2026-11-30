'use client';

// Find any game. ⌘K (or /) from anywhere on game day opens a palette: type a team, a player or a
// league, and Jupiter's event search answers in a few hundred milliseconds, live games first. Arrow
// keys move, Enter opens the game. With nothing typed it shows what is live right now.

import { useRouter } from 'next/navigation';
import { useLockScroll } from '@/lib/gd/lockScroll';
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { kickoff, searchGames, useNow } from '@/lib/gd/client';
import type { Game, SearchHit } from '@/lib/gd/types';
import { useGD } from './GD';
import { Logo, sides } from './parts';

const OPEN_EVENT = 'gd:search';
export const openSearch = () => window.dispatchEvent(new Event(OPEN_EVENT));

// A game's "League: A vs B" prefix goes; the colon must be followed by a space, so a time such as
// "11:45PM" is never cut. A market's title is the question itself and stays whole.
const clean = (h: SearchHit) => h.kind === 'question' ? h.title
  : h.title.replace(/^[^:]{2,40}:\s+/, '').replace(/\s*\(BO\d+\)(\s+-\s+.*)?$/i, '').replace(/\s*\([^)]*\)\s*$/, '').replace(/\s+vs\.?\s+/i, ' v ').replace(/\s+(FC|SC|AFC|CF)\b/g, '');

function asHit(g: Game): SearchHit {
  return { game: g, id: g.id, title: g.title, league: g.leagueName, sport: g.sport, beginAt: g.beginAt, live: g.live, image: g.image, volumeUsd: g.volumeUsd };
}

export function SearchButton() {
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      const typing = !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
      if ((e.key === 'k' && (e.metaKey || e.ctrlKey)) || (e.key === '/' && !typing)) { e.preventDefault(); openSearch(); }
    };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, []);
  return (
    <button type="button" className="gd-pill glass xs gd-search-btn" onClick={openSearch} aria-label="Search games" aria-keyshortcuts="Meta+K /">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden><circle cx="11" cy="11" r="6.5" /><path d="M16 16l4.5 4.5" /></svg>
      <span>Search</span><kbd>⌘K</kbd>
    </button>
  );
}

const catName = (c: string) => c.charAt(0).toUpperCase() + c.slice(1);

export function SearchHost() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const on = () => setOpen(true);
    window.addEventListener(OPEN_EVENT, on);
    return () => window.removeEventListener(OPEN_EVENT, on);
  }, []);
  if (!open || typeof document === 'undefined') return null;
  return createPortal(<Palette onClose={() => setOpen(false)} />, document.body);
}

function Palette({ onClose }: { onClose: () => void }) {
  const { board } = useGD();
  const router = useRouter();
  const now = useNow(30_000);
  const [q, setQ] = useState('');
  // Results belong to the query they answered; a shorter query shows what is live instead.
  const [res, setRes] = useState<{ term: string; hits: SearchHit[] | null; err: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [sel, setSel] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);

  useEffect(() => {
    input.current?.focus();
  }, []);
  useLockScroll(true, null);

  // Debounced: one search a quarter-second after typing stops; a newer query wins.
  const term = q.trim();
  useEffect(() => {
    if (term.length < 2) return;
    let dead = false;
    const t = setTimeout(async () => {
      setBusy(true);
      try { const r = await searchGames(term); if (!dead) { setRes({ term, hits: r, err: '' }); setSel(0); } }
      catch (e) { if (!dead) setRes({ term, hits: null, err: e instanceof Error ? e.message : 'Search failed.' }); }
      finally { if (!dead) setBusy(false); }
    }, 250);
    return () => { dead = true; clearTimeout(t); };
  }, [term]);
  const current = term.length >= 2 && res?.term === term ? res : null;
  const hits = current?.hits ?? null;
  const err = current?.err ?? '';

  const live = useMemo(() => (board?.games ?? []).filter((g) => g.live).sort((a, b) => b.volumeUsd - a.volumeUsd).slice(0, 6).map(asHit), [board]);
  const shown = hits ?? live;
  const go = useCallback((h: SearchHit) => { onClose(); router.push(h.kind === 'question' ? `/gameday/q/${encodeURIComponent(h.id)}` : `/gameday/${encodeURIComponent(h.id)}`); }, [onClose, router]);

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') { e.preventDefault(); onClose(); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); setSel((s) => Math.min(shown.length - 1, s + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setSel((s) => Math.max(0, s - 1)); }
    else if (e.key === 'Enter' && shown[sel]) { e.preventDefault(); go(shown[sel]); }
  };
  useEffect(() => { list.current?.querySelector<HTMLElement>(`[data-i="${sel}"]`)?.scrollIntoView({ block: 'nearest' }); }, [sel]);

  return (
    <div className="gd-portal gd-pal-wrap" onKeyDown={onKey}>
      <div className="gd-modal-bg" onPointerDown={onClose} />
      <div className="gd-pal" role="dialog" aria-modal="true" aria-label="Search games">
        <div className="gd-pal-in">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden><circle cx="11" cy="11" r="6.5" /><path d="M16 16l4.5 4.5" /></svg>
          <input ref={input} value={q} onChange={(e) => setQ(e.target.value)} placeholder="A team, a league or a question" aria-label="Search games and questions"
            role="combobox" aria-expanded="true" aria-controls="gd-pal-list" aria-activedescendant={shown[sel] ? `gd-pal-${sel}` : undefined} />
          {busy ? <span className="gd-spin" aria-label="Searching" /> : <kbd onClick={onClose}>esc</kbd>}
        </div>
        <div className="gd-pal-list" id="gd-pal-list" role="listbox" ref={list}>
          {!hits && <div className="k">Live now</div>}
          {err ? <p className="gd-note" style={{ padding: '6px 20px 14px' }}>Search is busy. Try again in a moment.</p>
            : hits && !hits.length ? <p className="gd-empty" style={{ padding: '4px 20px 18px' }}>Nothing open matches &ldquo;{q.trim()}&rdquo;. Try a team, a league or a topic.</p>
              : shown.map((h, i) => {
                const g = h.game;
                const ss = g ? sides(g).filter((x) => !x.draw) : [];
                // Results come games first, then markets: each group gets its own heading.
                const group = h.kind === 'question' ? 'Markets' : 'Games';
                const head = hits && (i === 0 || (shown[i - 1].kind === 'question' ? 'Markets' : 'Games') !== group) ? group : null;
                return (
                  <Fragment key={h.id}>
                  {head && <div className="k" role="presentation">{head}</div>}
                  <button id={`gd-pal-${i}`} data-i={i} type="button" role="option" aria-selected={i === sel} className="gd-pal-row" onMouseEnter={() => setSel(i)} onClick={() => go(h)}>
                    {g ? <span className="lg"><Logo t={g.left} size={30} /><Logo t={g.right} size={30} /></span>
                      : h.image ? <img className="lgimg" src={h.image} alt="" loading="lazy" /> : <span className="lgimg" />}
                    <span className="t">
                      <b>{clean(h)}</b>
                      <span>{h.kind === 'question' ? catName(h.league) : <>{h.live ? <><span className="gd-dot" />Live</> : kickoff(h.beginAt, now)}{h.league ? ` · ${h.league}` : ''}</>}</span>
                    </span>
                    {ss.length === 2 && ss[0].pct != null && ss[1].pct != null && <span className="odds d">{ss[0].pct}<i>–</i>{ss[1].pct}</span>}
                    <svg className="chev" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden><path d="M9 6l6 6-6 6" /></svg>
                  </button>
                  </Fragment>
                );
              })}
        </div>
        <div className="gd-pal-foot"><span><kbd>↑</kbd><kbd>↓</kbd> move</span><span><kbd>↵</kbd> open</span></div>
      </div>
    </div>
  );
}
