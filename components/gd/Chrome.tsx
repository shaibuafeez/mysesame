'use client';

// The frame around every game-day screen: the header (brand, venue, eligibility, limits, wallet),
// the floating tab bar on a phone, the limits sheet, and the toast that surfaces a new alert.

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { AccountMenu, AddMoneyHost } from './Account';
import { SearchButton } from './Search';
import { SesameLogo } from './Mark';
import { CATS, CatBar } from './Cats';
import { ThemeToggle } from './Theme';
import { countryName, DEFAULT_LIMITS, eligibilityBlock, money, type Limits, useLocalHour } from '@/lib/gd/client';
import { useGD } from './GD';

/** Shown only when something stops betting (blocked region, paused exchange, unknown location).
 *  When betting is open there is nothing to say, so the header stays quiet. */
function Eligible() {
  const { elig, retryElig } = useGD();
  if (elig.state === 'ok' || elig.state === 'checking') return null;
  const text = elig.state === 'blocked' ? `Watch only · ${countryName(elig.country)}` : elig.state === 'paused' ? 'Betting paused' : 'Region unknown';
  return (
    <button type="button" className={`gd-pill glass xs gd-elig off`} title={eligibilityBlock(elig) ?? undefined} aria-label={text} onClick={retryElig}>
      <i className="dot" /><span>{text}</span>
    </button>
  );
}

const I = { width: 20, height: 20, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true };
const TradeI = () => <svg {...I}><path d="M3.5 16.5l5-5 4 4 8-8" /><path d="M15 7.5h5.5V13" /></svg>;
const AgentI = () => <svg {...I}><rect x="4" y="4" width="16" height="16" rx="5" /><path d="M10 10v4M14 10v4" /></svg>;

/** Trade (Phoenix perps) and the agent. Both sit in the main row now; this list is kept for other menus. */
export const EXTRA = [
  { href: '/gameday/trade', label: 'Trade', icon: <TradeI /> },
  { href: '/gameday/agent', label: 'Agent', icon: <AgentI /> },
];
const onExtra = (path: string) => path.startsWith('/gameday/trade') || path.startsWith('/gameday/agent');

/** People opens on its feed: every bet landing now, which is never an empty page. */
const usePeopleHref = () => '/gameday/people';

export function Header() {
  const path = usePathname();
  const peopleHref = usePeopleHref();
  return (
    <header className="gd-h">
      <div className="gd-h-in">
        <Link href="/gameday" className="gd-brand" aria-label="Sesame, the board">
          <SesameLogo size={32} />
        </Link>
        <nav className="gd-seg gd-nav" aria-label="Sections">
          <Link href="/gameday" aria-current={path === '/gameday' ? 'page' : undefined}>Board</Link>
          <Link href="/gameday/live" aria-current={path === '/gameday/live' || path.startsWith('/gameday/room') ? 'page' : undefined}>Live</Link>
          <Link href="/gameday/book" aria-current={path === '/gameday/book' ? 'page' : undefined}>My bets</Link>
          <Link href={peopleHref} aria-current={path === '/gameday/people' || path === '/gameday/leaders' ? 'page' : undefined}>Feed</Link>
          <Link href="/gameday/agent" aria-current={path.startsWith('/gameday/agent') ? 'page' : undefined}>Agent</Link>
          <Link href="/gameday/trade" aria-current={path.startsWith('/gameday/trade') ? 'page' : undefined}>Trade</Link>
        </nav>
        <div className="gd-h-r">
          <SearchButton />
          <ThemeToggle />
          <Eligible />
          <AccountMenu />
          <AddMoneyHost />
        </div>
      </div>
      <CatBar />
    </header>
  );
}

/** A phone's floating glass tab bar. Tonight and Live are places on the board. */
export function TabBar() {
  const path = usePathname();
  const peopleHref = usePeopleHref();
  const [hash, setHash] = useState('');
  useEffect(() => {
    const on = () => setHash(window.location.hash);
    on(); window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  const board = path === '/gameday';
  const h = useLocalHour() ?? 12;
  const first = h >= 17 || h < 4 ? 'Tonight' : 'Today';
  // Liquid Glass: the bar compacts while you scroll down into content and returns as soon as you
  // scroll up or come back near the top.
  const [compact, setCompact] = useState(false);
  useEffect(() => {
    let last = window.scrollY;
    const on = () => {
      const y = window.scrollY, dy = y - last;
      last = y;
      if (y < 60) setCompact(false);
      else if (dy > 6) setCompact(true);
      else if (dy < -6) setCompact(false);
    };
    window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, []);
  // The Live button's badge: how many of the games you hold are being played right now.
  const { book } = useGD();
  const held = new Set((book?.positions ?? []).filter((p) => p.eventId && !p.claimed && p.contracts > 0 && !p.marketResult).map((p) => p.eventId!));
  const liveN = (book?.games ?? []).filter((g) => g.live && held.has(g.id)).length;
  const onLive = path === '/gameday/live' || path.startsWith('/gameday/room');
  // The app film's bar: a glass capsule where only the current place shows its name, and Live on its own.
  return (
    <nav className={`gd-tabs nb-tabs${compact ? ' compact' : ''}`} aria-label="Sesame">
      <div className="cap">
        <Link href="/gameday#top" aria-label={first} aria-current={board && (hash === '' || hash === '#top') ? 'page' : undefined} onClick={() => setHash('#top')}>
          <svg {...I}><rect x="3.5" y="3.5" width="7" height="7" rx="2" /><rect x="13.5" y="3.5" width="7" height="7" rx="2" /><rect x="3.5" y="13.5" width="7" height="7" rx="2" /><rect x="13.5" y="13.5" width="7" height="7" rx="2" /></svg><span className="lb">{first}</span>
        </Link>
        <Link href="/gameday/book" aria-label="My bets" aria-current={path === '/gameday/book' ? 'page' : undefined}>
          <svg {...I}><path d="M5 4.5h11a3 3 0 013 3v12H8a3 3 0 01-3-3z" /><path d="M5 16.5a3 3 0 013-3h11M9 8.5h6" /></svg><span className="lb">My bets</span>
        </Link>
        <Link href={peopleHref} aria-label="Feed" aria-current={path === '/gameday/people' || path === '/gameday/leaders' ? 'page' : undefined}>
          <svg {...I}><circle cx="9" cy="8.5" r="3.5" /><path d="M2.5 20a6.5 6.5 0 0113 0" /><path d="M16 5.2a3.5 3.5 0 010 6.6M18 14.2a6.5 6.5 0 013.5 5.8" /></svg><span className="lb">Feed</span>
        </Link>
        <Link href="/gameday/agent" aria-label="Agent" aria-current={path.startsWith('/gameday/agent') ? 'page' : undefined}><AgentI /><span className="lb">Agent</span></Link>
        <Link href="/gameday/trade" aria-label="Trade" aria-current={path.startsWith('/gameday/trade') ? 'page' : undefined}><TradeI /><span className="lb">Trade</span></Link>
      </div>
      <Link href="/gameday/live" className="rb" aria-label={liveN ? `Live, ${liveN} of your games on now` : 'Live'} aria-current={onLive ? 'page' : undefined}>
        <svg {...I}><circle cx="12" cy="12" r="2.5" /><path d="M7.8 7.8a6 6 0 000 8.4M16.2 7.8a6 6 0 010 8.4M5 5a10 10 0 000 14M19 5a10 10 0 010 14" /></svg>
        {liveN > 0 && <i>{liveN}</i>}
      </Link>
    </nav>
  );
}

function Field({ label, hint, value, money: isMoney = true, onChange }: { label: string; hint: string; value: number; money?: boolean; onChange: (n: number) => void }) {
  const id = `lim-${label.replace(/\W/g, '')}`;
  return (
    <div className="gd-field">
      <label htmlFor={id}>{label}</label>
      <div className="gd-amt">
        {isMoney && <span>$</span>}
        <input id={id} inputMode="numeric" value={Number.isFinite(value) ? String(value) : ''} onChange={(e) => onChange(Number(e.target.value.replace(/[^\d]/g, '')))} />
      </div>
      <small>{hint}</small>
    </div>
  );
}

export function LimitsSheet() {
  const { limitsOpen, setLimitsOpen, limits, setLimits, spent } = useGD();
  const [d, setD] = useState<Limits>(limits);
  // The account menu opens this sheet from outside the game-day context tree's props.
  useEffect(() => {
    const on = () => setLimitsOpen(true);
    window.addEventListener('gd:limits', on);
    return () => window.removeEventListener('gd:limits', on);
  }, [setLimitsOpen]);
  useEffect(() => { if (limitsOpen) setD(limits); }, [limitsOpen, limits]);
  useEffect(() => {
    if (!limitsOpen) return;
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setLimitsOpen(false); };
    document.addEventListener('keydown', esc);
    return () => document.removeEventListener('keydown', esc);
  }, [limitsOpen, setLimitsOpen]);
  if (!limitsOpen) return null;
  const valid = d.perOrder >= 5 && d.perDay >= d.perOrder && d.maxGames >= 1;
  return (
    <div className="gd-scrim" onClick={() => setLimitsOpen(false)}>
      <div className="gd-dialog" role="dialog" aria-modal="true" aria-labelledby="lim-h" onClick={(e) => e.stopPropagation()}>
        <div>
          <h2 id="lim-h">Your limits</h2>
          <p>Your own caps, checked before every bet. A bet over a limit is stopped before you can confirm it. Saved on this device; {money(spent)} used today.</p>
        </div>
        <Field label="Per bet" hint="The most one bet can be. The smallest bet is $5." value={d.perOrder} onChange={(n) => setD({ ...d, perOrder: n })} />
        <Field label="Per day" hint="New bets placed since midnight, across every game." value={d.perDay} onChange={(n) => setD({ ...d, perDay: n })} />
        <Field label="Games at once" hint="How many different games you can have bets on." value={d.maxGames} money={false} onChange={(n) => setD({ ...d, maxGames: n })} />
        {!valid && <p className="gd-note err">Per bet must be at least $5, per day at least the per-bet amount, and games at least 1.</p>}
        <div className="gd-dialog-go">
          <button type="button" className="gd-pill glass" onClick={() => setD(DEFAULT_LIMITS)}>Defaults</button>
          <button type="button" className="gd-pill ink" disabled={!valid} onClick={() => { setLimits(d); setLimitsOpen(false); }}>Save limits</button>
        </div>
      </div>
    </div>
  );
}

export function AlertToast() {
  const { alerts } = useGD();
  const [show, setShow] = useState<string | null>(null);
  const top = alerts[0];
  useEffect(() => {
    if (!top || Date.now() - top.at > 15_000) return;
    setShow(top.text);
    const t = setTimeout(() => setShow(null), 6000);
    return () => clearTimeout(t);
  }, [top]);
  if (!show) return null;
  return <div className="gd-toast" role="status"><span className="gd-dot" />{show}</div>;
}

const FOOT_COLS: { h: string; links: { label: string; href?: string; limits?: boolean }[] }[] = [
  { h: 'Sesame', links: [{ label: 'Board', href: '/gameday' }, { label: 'Live now', href: '/gameday#live' }, { label: 'My bets', href: '/gameday/book' }, { label: 'Trade', href: '/gameday/trade' }, { label: 'Agent', href: '/gameday/agent' }, { label: 'Feed', href: '/gameday/people' }] },
  // Every category World offers, the same list as the bar under the header.
  { h: 'Markets', links: CATS.map((c) => ({ label: c.label, href: c.href })) },
  { h: 'Company', links: [{ label: 'Terms', href: '/gameday/terms' }, { label: 'Privacy', href: '/gameday/privacy' }, { label: 'Your limits', limits: true }] },
];

/** The foot of every page: the brand, the way around, who runs it and the house rules. Full-screen
 *  views (the Live feed, a game's room, the camera when going live) end with their own copy (`over`),
 *  so the footer is always the last thing you scroll to. */
export function Footer({ over }: { over?: boolean } = {}) {
  return (
    <footer className={`gd-ft${over ? ' over' : ''}`}>
      <div className="gd-ft-in">
        <div className="gd-ft-top">
          <div className="brand">
            <SesameLogo size={28} />
            <p>Live sports, real odds, every bet settled on Solana.</p>
          </div>
          <nav className="cols" aria-label="Site">
            {FOOT_COLS.map((c) => (
              <div key={c.h} className={`col c-${c.h.toLowerCase()}`}>
                <h2>{c.h}</h2>
                <ul>
                  {c.links.map((l) => (
                    <li key={l.label}>
                      {l.limits
                        ? <button type="button" onClick={() => window.dispatchEvent(new Event('gd:limits'))}>{l.label}</button>
                        : <Link href={l.href!}>{l.label}</Link>}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </nav>
        </div>
        <div className="gd-ft-bot">
          <span>© 2026 Quill Labs</span>
          <span className="via">Markets by World, Jupiter and Phoenix</span>
        </div>
        <p className="gd-ft-legal">18+ only. Not available in the US, South Korea and a few other countries. Bet only what you can afford to lose.</p>
      </div>
    </footer>
  );
}
