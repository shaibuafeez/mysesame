'use client';

// The board. Your night in one line, the game you hold as a photograph with your stake on a sheet
// over it, a win waiting to be claimed, then what is live and what starts next, each on a photo of
// its sport. Below: what happened tonight (information, never advice) and your limits.

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { useSolWallet } from '@/components/sol/Wallet';
import { txUrl } from '@/lib/sol/config';
import { SignInButton } from '@/components/gd/Account';
import { cashOutUsd, claim, isOpen, isStale, kickoff, money, odds, positionState, sideLabel, signed, useLocalHour, useNow } from '@/lib/gd/client';
import type { Board, Game, Position, Score } from '@/lib/gd/types';
import { useGD } from './GD';
import ForYouSection from './ForYou';
import ForYouFeed from './ForYouFeed';
import { Ticker } from './Crowd';
import { BetsRail } from './Social';
import { SkHero, SkRows, SkTiles, Updating } from './Loading';
import { AgentStrip } from './Agent';
import { FollowingRow } from './People';
import { LiveNow } from './Live';
import { countdown, kindOf, LaterTile, leadOf, LiveTile, Logo, makePicker, Odds, Photo, type Pic, Row, sideName, Star, statusOf, SidePills } from './parts';
import { SesameMark } from './Mark';
import Character from './Character';
import { AppleMark } from './payIcons';
import { TryDemo } from './Demo';
import Welcome from './Welcome';
import { GameCard, NightHero, useGoalMarks, useNightBets } from './Night';
import { startDemo, useDemo } from '@/lib/gd/demo';
import { clock } from '@/lib/gd/time';

const heroLogo = (t: Game['left']) => (kindOf(t.logo) === 'flag' ? 62 : 88);

const WORDS = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine'];
const SPORTS = ['Soccer', 'Basketball', 'Football', 'Hockey', 'Tennis', 'MMA', 'Baseball', 'Cricket', 'Esports'];

function SportIcon({ s }: { s: string }) {
  const p = { width: 15, height: 15, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true };
  if (s === 'All') return <svg {...p} fill="currentColor" stroke="none"><circle cx="7" cy="7" r="3" /><circle cx="17" cy="7" r="3" /><circle cx="7" cy="17" r="3" /><circle cx="17" cy="17" r="3" /></svg>;
  if (s === 'Soccer') return <svg {...p}><circle cx="12" cy="12" r="9" /><path d="M12 8l3.2 2.3-1.2 3.7h-4l-1.2-3.7z" /><path d="M12 8V3.5M15.2 10.3l4.3-1.4M14 14l2.6 3.6M10 14l-2.6 3.6M8.8 10.3L4.5 8.9" /></svg>;
  if (s === 'Tennis') return <svg {...p}><circle cx="12" cy="12" r="9" /><path d="M5.6 5.6c3.2 3.2 3.2 9.6 0 12.8M18.4 5.6c-3.2 3.2-3.2 9.6 0 12.8" /></svg>;
  if (s === 'Basketball') return <svg {...p}><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3v18M6 5.2c2.4 2.2 3.6 4.4 3.6 6.8s-1.2 4.6-3.6 6.8M18 5.2c-2.4 2.2-3.6 4.4-3.6 6.8s1.2 4.6 3.6 6.8" /></svg>;
  if (s === 'Football') return <svg {...p}><ellipse cx="12" cy="12" rx="9.5" ry="6" transform="rotate(-35 12 12)" /><path d="M9.5 14.5l5-5M10.5 11.5l2 2M12.5 9.5l2 2" /></svg>;
  if (s === 'Esports') return <svg {...p}><path d="M7.5 8h9a4.5 4.5 0 014.4 5.4l-.7 3.3a2 2 0 01-3.5.9L15 15.5H9l-1.7 2.1a2 2 0 01-3.5-.9l-.7-3.3A4.5 4.5 0 017.5 8z" /><path d="M8 10.5v3M6.5 12h3" /><circle cx="15.5" cy="11.2" r=".6" fill="currentColor" /><circle cx="17" cy="12.8" r=".6" fill="currentColor" /></svg>;
  if (s === 'Hockey') return <svg {...p}><path d="M5 3l6 13h7a2 2 0 010 4h-8.5L3 5" /><ellipse cx="16" cy="13" rx="3" ry="1.2" /></svg>;
  return <svg {...p}><circle cx="12" cy="12" r="9" /><path d="M8.5 4.2c2 5 2 10.6 0 15.6M15.5 4.2c-2 5-2 10.6 0 15.6" /></svg>;
}

/** The middle of a hero card: a centred a:b for most sports, two rows of sets for tennis. */
function HeroScore({ g, s, now, cap }: { g: Game; s?: Score; now: number; cap: string }) {
  const st = statusOf(g, s, now);
  const [l, r] = leadOf(s);
  const sets = !!s?.left && /\s/.test(s.left);
  if (sets) {
    return (
      <div className="gd-sets gd-white">
        <div className={r ? 'trail' : ''}><Logo t={g.left} size={heroLogo(g.left) * 0.7} big /><span className="nm">{sideName(g.left, g.sport)}</span><span className="sc">{s!.left}</span></div>
        <div className={l ? 'trail' : ''}><Logo t={g.right} size={heroLogo(g.right) * 0.7} big /><span className="nm">{sideName(g.right, g.sport)}</span><span className="sc">{s!.right}</span></div>
      </div>
    );
  }
  return (
    <div className="gd-vs gd-white">
      <div className="side"><Logo t={g.left} size={heroLogo(g.left)} big /><span className="nm" style={r ? { opacity: .7 } : undefined}>{sideName(g.left, g.sport)}</span></div>
      <div className="mid">
        {s?.left != null
          ? <><span className="big">{s.left}<span style={{ opacity: .5, margin: '0 .12em' }}>:</span>{s.right}</span><span className="cap">{cap}</span></>
          : <><span className="cap">{st.live ? 'live' : 'starts'}</span><span className="big">{st.live ? st.text : kickoff(g.beginAt, now).replace('Tomorrow ', '')}</span></>}
      </div>
      <div className="side r"><span className="nm" style={l ? { opacity: .7 } : undefined}>{sideName(g.right, g.sport)}</span><Logo t={g.right} size={heroLogo(g.right)} big /></div>
    </div>
  );
}

// ── your games ──────────────────────────────────────────────────────────────────────────────────

/** The game you hold, as a photograph, with your stake on a white sheet over it. */
function HeroGame({ g, s, ps, now, p }: { g: Game; s?: Score; ps: Position[]; now: number; p: Pic }) {
  const { follows, toggleFollow, own, watching } = useGD();
  const open = ps.filter((p) => positionState(p).tone === 'live');
  const lead = [...open].sort((a, b) => b.costUsd - a.costUsd)[0] ?? ps[0];
  const cost = open.reduce((a, p) => a + p.costUsd, 0);
  const worth = open.reduce((a, p) => a + (p.valueUsd ?? 0), 0);
  const pays = open.reduce((a, p) => a + p.payoutUsd, 0);
  const pnl = open.reduce((a, p) => a + (p.pnlUsd ?? 0), 0);
  const st = statusOf(g, s, now);
  const cd = st.live ? '' : countdown(g.beginAt, now);
  const [l, r] = leadOf(s);
  const pct = lead?.markPrice != null ? Math.round(lead.markPrice * 100) : null;
  const sideColor = (lead?.isYes && lead.marketTitle === g.right.name ? g.right.color : g.left.color) || 'var(--ink)';
  return (
    <article className={`gd-photo main gd-lift${p?.light ? ' gd-dk' : ''}`}>
      <Photo g={g} p={p} />
      <div className="gd-top" style={{ top: 22, left: 22, right: 22 }}>
        <span className="gd-gchip">{g.leagueName}</span>
        <span className="gd-gchip">{st.live && <span className="gd-dot" />}{st.text}{cd && <i>{cd}</i>}</span>
        <span className="r"><Star on={follows.has(g.id)} onClick={() => toggleFollow(g.id)} label={g.title} /></span>
      </div>
      <HeroScore g={g} s={s} now={now} cap={st.text} />
      {lead && (
        <div className="gd-sheet gd-stake">
          <div className="line">
            <b>{lead.isYes ? `${sideLabel(lead)}${/^draw$/i.test(lead.marketTitle) ? '' : ' to win'}` : sideLabel(lead)}</b>
            <span className="meta">{lead.avgPrice ? `Odds ${odds(lead.avgPrice)}` : ''}{lead.avgPrice && open.length > 1 ? ' · ' : ''}{open.length > 1 ? `${open.length - 1} more bet${open.length > 2 ? 's' : ''} on this game` : ''}</span>
            {pct != null && <span className="pct"><b>{pct}%</b><span>the market&rsquo;s chance</span></span>}
          </div>
          {pct != null && <div className="gd-bar lg"><span style={{ width: `${pct}%`, background: sideColor }} /><span style={{ flex: 1, background: 'var(--track)' }} /></div>}
          <div className="gd-figs">
            <div><div className="k" style={{ marginBottom: 4 }}>{open.length > 1 ? 'Staked in all' : 'Staked'}</div><div className="v">{money(cost)}</div></div>
            <div><div className="k" style={{ marginBottom: 4 }}>Worth now</div><div className="v">{money(worth)}<small className={pnl > 0.004 ? 'up' : pnl < -0.004 ? 'dn' : ''}>{signed(pnl)}</small></div></div>
            <div><div className="k" style={{ marginBottom: 4 }}>Payout if right</div><div className="v">{money(pays)}</div></div>
            <div className="act">
              {own && cashOutUsd(lead) != null && positionState(lead).tone === 'live' && (
                <Link href={`/gameday/${g.id}?sell=${lead.pubkey}`} className="gd-pill glass">Cash out {money(cashOutUsd(lead))}</Link>
              )}
              <Link href={`/gameday/${g.id}`} className="gd-pill ink round" aria-label="Open the game">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden><path d="M9 6l6 6-6 6" /></svg>
              </Link>
            </div>
          </div>
        </div>
      )}
    </article>
  );
}

/** A position that came good: the final score, the payout, and the claim. */
function ClaimCard({ g, s, p, pic }: { g: Game; s?: Score; p: Position; pic: Pic }) {
  const { own, reloadBook } = useGD();
  const { address, signTransaction } = useSolWallet();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ t: string; sig?: string; err?: boolean } | null>(null);
  const [l, r] = leadOf(s);
  const ph = pic;
  const go = async () => {
    if (!address) return;
    setBusy(true); setMsg(null);
    try { const sig = await claim(address, p, signTransaction); setMsg({ t: 'Collected to your balance.', sig }); setTimeout(reloadBook, 2000); }
    catch (e) { setMsg({ t: e instanceof Error ? e.message : String(e), err: true }); } finally { setBusy(false); }
  };
  return (
    <article className={`gd-photo gd-claim gd-lift${ph?.light ? ' gd-dk' : ''}`}>
      <div className="pic"><Photo g={g} p={pic} /></div>
      <div className="gd-top" style={{ top: 22, left: 22, right: 22 }}>
        <span className="gd-gchip">{g.leagueName}</span>
        <span className="gd-gchip">Final</span>
      </div>
      <div className="who gd-white">
        <div style={r ? { opacity: .72 } : undefined}><Logo t={g.left} size={22} /><span style={{ fontWeight: 600 }}>{g.left.name}</span><span className="sc">{s?.left ?? ''}</span></div>
        <div style={l ? { opacity: .72 } : undefined}><Logo t={g.right} size={22} /><span style={{ fontWeight: 700 }}>{g.right.name}</span><span className="sc">{s?.right ?? ''}</span></div>
      </div>
      <div className="gd-sheet" style={{ left: 14, right: 14, bottom: 14, padding: 22, gap: 14 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <span className="gd-check"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M5 12.5l4.5 4.5L19 7.5" /></svg></span>
          <b style={{ fontSize: 15 }}>{own ? 'You called it' : 'Called it'}</b>
          <span style={{ fontSize: 13, color: 'var(--ink3)' }}>{sideLabel(p)}{p.avgPrice ? `, at odds ${odds(p.avgPrice)}` : ''}</span>
        </div>
        <div className="amt d">{money(p.payoutUsd)}</div>
        {own ? <button type="button" className="gd-pill ink" style={{ width: '100%', height: 52 }} disabled={busy} onClick={() => void go()}>{busy ? 'Collecting…' : `Collect ${money(p.payoutUsd)}`}</button>
          : <span style={{ fontSize: 13, color: 'var(--ink3)' }}>Ready to collect. Only the person who placed this bet can collect it.</span>}
        {msg && <span style={{ fontSize: 13, fontWeight: 600, color: msg.err ? 'var(--dn)' : 'var(--up)' }}>{msg.t} {msg.sig && <a href={txUrl(msg.sig)} target="_blank" rel="noreferrer" style={{ textDecoration: 'underline' }}>Receipt</a>}</span>}
      </div>
    </article>
  );
}

/** For a first visit: what Sesame is, in one line, and a way straight into a live game. Dismissed
 *  for good with a cookie (read by the server, so it never flashes in or out). */
/** Before any wallet: the biggest live game, as an invitation. */
function Featured({ g, s, now, p }: { g: Game; s?: Score; now: number; p: Pic }) {
  const st = statusOf(g, s, now);
  const [l, r] = leadOf(s);
  return (
    <article data-vt className={`gd-photo main gd-lift${p?.light ? ' gd-dk' : ''}`}>
      <Link href={`/gameday/${g.id}`} className="gd-stretch" aria-label={`${g.left.name} v ${g.right.name}`} />
      <Photo g={g} p={p} />
      <div className="gd-top" style={{ top: 22, left: 22, right: 22 }}>
        <span className="gd-gchip">{st.live ? 'Biggest game on now' : 'Biggest game next'}</span>
        <span className="gd-gchip">{st.live && <span className="gd-dot" />}{st.text}</span>
      </div>
      <HeroScore g={g} s={s} now={now} cap={g.leagueName} />
      <div className="gd-sheet gd-stake gd-pass">
        <SidePills g={g} />
        <Odds g={g} big labels={false} />
      </div>
    </article>
  );
}

/** Three of Sesame's characters for the live-bets row (fixed seeds, so the faces stay put). */
const FACES = ['sesame-fan-1', 'sesame-fan-2', 'sesame-fan-3'];
const GoogleG = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" aria-hidden>
    <path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5a5.6 5.6 0 0 1-2.4 3.6v3h3.9c2.3-2.1 3.5-5.2 3.5-8.8z" />
    <path fill="#34A853" d="M12 24c3.2 0 6-1.1 8-2.9l-3.9-3c-1.1.7-2.5 1.2-4.1 1.2-3.1 0-5.8-2.1-6.7-5H1.3v3.1A12 12 0 0 0 12 24z" />
    <path fill="#FBBC05" d="M5.3 14.3a7.2 7.2 0 0 1 0-4.6V6.6H1.3a12 12 0 0 0 0 10.8z" />
    <path fill="#EA4335" d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4A12 12 0 0 0 1.3 6.6l4 3.1c.9-2.8 3.6-4.9 6.7-4.9z" />
  </svg>
);
const MailMark = () => <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden><rect x="3" y="5.5" width="18" height="13" rx="2.5" /><path d="M3.5 7l8.5 6 8.5-6" /></svg>;

function ConnectCard({ g, pic }: { g?: Game; pic: Pic }) {
  const { watch } = useGD();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const seeLive = async () => {
    setBusy(true); setMsg('');
    try {
      const r = await fetch('/api/gd/livebook', { cache: 'no-store' }).then((x) => x.json());
      if (r?.owner) watch(r.owner); else setMsg('No live bets to show right now. Try again in a minute.');
    } catch { setMsg('No live bets to show right now. Try again in a minute.'); } finally { setBusy(false); }
  };
  return (
    <article className="gd-photo connect" style={{ background: '#2A1714' }}>
      {g && pic ? <Photo g={g} p={pic} /> : <div className="gd-connect-brand" aria-hidden><SesameMark size={150} /></div>}
      <div className="gd-top" style={{ top: 22, left: 22, right: 22 }}><span className="gd-gchip">Your games</span></div>
      <div className="gd-sheet" style={{ left: 14, right: 14, bottom: 14, padding: 22, gap: 14 }}>
        <b className="d" style={{ fontSize: 26, letterSpacing: '-.03em', lineHeight: 1.1 }}>See every bet next to its live score.</b>
        <SignInButton className="gd-cc-in">
          <span className="marks" aria-hidden><AppleMark size={16} /><GoogleG /><MailMark /></span>
          <span>Sign in to bet</span>
        </SignInButton>
        <TryDemo />
        <button type="button" className="gd-cc-live" disabled={busy} onClick={() => void seeLive()}>
          <span className="faces" aria-hidden>{FACES.map((f) => <Character key={f} owner={f} size={28} />)}</span>
          <span className="t">{busy ? 'Finding live bets…' : 'See someone\u2019s live bets'}</span>
          <span className="gd-dot" aria-hidden />
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden><path d="M9 6l6 6-6 6" /></svg>
        </button>
        {msg && <span style={{ fontSize: 12.5, color: 'var(--ink3)' }}>{msg}</span>}
        <span className="gd-geo">Not available in the US, South Korea and a few other countries.</span>
      </div>
    </article>
  );
}

// ── lower sections ──────────────────────────────────────────────────────────────────────────────

function Tonight({ next, now }: { next: Game | null; now: number }) {
  const { alerts, clearAlerts } = useGD();
  if (!alerts.length && !next) return null;
  return (
    <section className="gd-sec gd-card">
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <h3>Alerts</h3>
        {alerts.length > 0 && <button type="button" className="gd-pill glass xs" style={{ marginLeft: 'auto' }} onClick={clearAlerts}>Clear</button>}
      </div>
      <div className="gd-tl">
        {alerts.slice(0, 6).map((a) => (
          <Link key={a.id} href={a.gameId ? `/gameday/${a.gameId}` : '/gameday'}>
            <span className={`gd-node ${a.kind}`}>
              {a.kind === 'claim' ? <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
                : a.kind === 'final' ? 'FT' : a.kind === 'period' ? 'II' : a.kind === 'score' ? '+1' : '!'}
            </span>
            <span>{a.text}</span>
            <span className="t">{clock(a.at)}</span>
          </Link>
        ))}
        {next && (
          <Link href={`/gameday/${next.id}`}>
            <span className="gd-node"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" style={{ stroke: 'var(--ink3)' }} strokeWidth="2.4" strokeLinecap="round" aria-hidden><circle cx="12" cy="12" r="8" /><path d="M12 8v4l2.5 2" /></svg></span>
            <span style={{ color: 'var(--ink2)' }}>{sideName(next.left, next.sport)} v {sideName(next.right, next.sport)} starts at {kickoff(next.beginAt, now)}.</span>
            <span className="t">next</span>
          </Link>
        )}
      </div>
    </section>
  );
}

// ── the board ───────────────────────────────────────────────────────────────────────────────────

/** The board. With `only` (the Esports tab), one sport's board: its live matches, what is next, and
 *  your bets on it, without the rest of the home page. */
/** A new visitor's first look: what Sesame is and why it is on Solana, with practice mode (live
 *  games, pretend money, no sign-in) one tap away. Starting it scrolls to the live games. The line
 *  above the headline counts the games live this minute, from the same board the page draws. */
function Hello({ phone = false, live = null, sports = [] }: { phone?: boolean; live?: number | null; sports?: string[] }) {
  const go = () => {
    startDemo();
    setTimeout(() => document.getElementById(phone ? 'nb-live-h' : 'live-h')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
  };
  // Until the board arrives the pill's place is kept (empty), so the headline does not jump when it lands.
  const kick = live === null ? <p className="kick wait" aria-hidden /> : live > 0 && (
    <p className="kick">
      <span className="gd-dot" aria-hidden />
      <b className="d">{live}</b> game{live === 1 ? '' : 's'} live now
      {!phone && sports.length > 0 && <span className="sp">{sports.length > 4 ? `${sports.slice(0, 3).join(', ')} and ${sports.length - 3} more` : sports.join(', ')}</span>}
    </p>
  );
  const head = (
    <h1>
      <span className="l1">Watch live. Bet live.</span>{' '}
      <span className="l2">Every bet settled on Solana.</span>
    </h1>
  );
  return phone ? (
    <section className="nb-hello gd-hl" aria-label="Sesame">
      {kick}
      {head}
      <div className="b">
        <button type="button" className="nb-cta" onClick={go}>Try practice mode</button>
        <SignInButton label="Sign in" className="nb-cta2" />
        <small>$100 of practice money. No sign-in needed.</small>
      </div>
    </section>
  ) : (
    <section className="gd-hello gd-hl nb-dk" aria-label="Sesame">
      {kick}
      {head}
      <div className="b">
        <button type="button" className="gd-pill ink" onClick={go}>Try practice mode</button>
        <SignInButton label="Sign in" className="glass" />
        <small>$100 of practice money. No sign-in needed.</small>
      </div>
    </section>
  );
}

export default function BoardScreen({ initial, only }: { initial?: Board | null; only?: string }) {
  const gd = useGD();
  const { book, owner, own, watching, watch } = gd;
  // The server's copy until the live poll's first answer arrives.
  const board = gd.board ?? initial ?? null;
  const boardErr = board ? null : gd.boardErr;
  const now = useNow(30_000);
  const [sport, setSport] = useState('All');
  const [allLive, setAllLive] = useState(false);
  const [allLater, setAllLater] = useState(false);
  const scores = useMemo(() => ({ ...(board?.scores ?? {}), ...(book?.scores ?? {}) }), [board, book]);
  const positions = book?.positions ?? [];
  const games = useMemo(() => (board?.games ?? []).filter((g) => !only || g.sport === only), [board, only]);

  const byGame = useMemo(() => {
    const m = new Map<string, Position[]>();
    for (const p of positions) if (p.eventId) { if (!m.has(p.eventId)) m.set(p.eventId, []); m.get(p.eventId)!.push(p); }
    return m;
  }, [positions]);
  const bookGames = (book?.games ?? []).filter((g) => !only || g.sport === only);
  const openGames = bookGames.filter((g) => (byGame.get(g.id) ?? []).some((p) => positionState(p).tone === 'live'))
    .sort((a, b) => Number(!!b.live) - Number(!!a.live) || (a.beginAt ?? 0) - (b.beginAt ?? 0));
  const claimable = positions.filter((p) => p.claimable && !p.claimed).sort((a, b) => b.payoutUsd - a.payoutUsd);
  const claimGame = claimable[0] ? bookGames.find((g) => g.id === claimable[0].eventId) : undefined;
  const openPs = positions.filter((p) => isOpen(p) && positionState(p).tone === 'live');
  const riding = openPs.reduce((a, p) => a + p.costUsd, 0);
  const worth = openPs.reduce((a, p) => a + (p.valueUsd ?? 0), 0);
  const pnl = openPs.reduce((a, p) => a + (p.pnlUsd ?? 0), 0);

  // The phone board (the app film's layout): your open bets, real or practice, and the goals seen on them.
  const night = useNightBets(positions, board?.games ?? []);
  const nightIds = useMemo(() => [...new Set(night.map((b) => b.eventId))], [night]);
  const seen = useGoalMarks(scores, nightIds);
  const theirs = !!watching && !own;
  const demoOn = useDemo().on;
  const fresh = (g: Game) => { const s = scores[g.id]; return s && !s.ended && !isStale(s, now) && !/suspend/i.test(s.status || ''); };
  // A game the feed marked suspended hours ago is not live in any useful sense; it stays off the list.
  const dead = (g: Game) => { const s = scores[g.id]; return !!s?.updatedAt && /suspend/i.test(s.status || '') && now - Date.parse(s.updatedAt) > 6 * 3600_000; };
  const liveAll = games.filter((g) => g.live && !scores[g.id]?.ended && !dead(g));
  const inSport = (g: Game) => sport === 'All' || g.sport === sport;
  const live = liveAll.filter(inSport).sort((a, b) => Number(!!fresh(b)) - Number(!!fresh(a)) || b.volumeUsd - a.volumeUsd);
  // Esports run round the clock but sparsely: their tab looks two days ahead, the home page twelve hours.
  const ahead = (only ? 48 : 12) * 3600_000;
  const later = games.filter((g) => !g.live && g.beginAt && g.beginAt * 1000 > now && g.beginAt * 1000 - now < ahead).sort((a, b) => (a.beginAt ?? 0) - (b.beginAt ?? 0));
  const sportsHere = SPORTS.filter((s) => liveAll.some((g) => g.sport === s));
  // A sports game leads the board when one is on: esports volume (Polymarket) dwarfs World's, and a
  // fan opening Sesame for the game should see a game, not a Counter-Strike qualifier.
  const sportsFirst = (a: Game, b: Game) => Number(a.sport === 'Esports') - Number(b.sport === 'Esports') || b.volumeUsd - a.volumeUsd;
  // With no sports live, the biggest sports game of the next twelve hours still beats a live esports
  // match on the Sports board (a Champions League night over a Dota qualifier). The esports board
  // keeps its own order.
  const soonSports = only ? undefined : later.filter((g) => g.sport !== 'Esports').sort((a, b) => b.volumeUsd - a.volumeUsd)[0];
  const liveSports = liveAll.filter((g) => g.sport !== 'Esports');
  const featured = only
    ? [...liveAll].filter(fresh).sort(sportsFirst)[0] ?? [...liveAll].sort(sportsFirst)[0] ?? later[0]
    : [...liveSports].filter(fresh).sort(sportsFirst)[0] ?? [...liveSports].sort(sportsFirst)[0] ?? soonSports ?? [...liveAll].sort(sportsFirst)[0] ?? later[0];

  const hour = useLocalHour() ?? 12;
  const when = hour >= 17 || hour < 4 ? 'tonight' : 'today';
  const n = openGames.length;
  // A headline only when it says something: how many games you have bets on, and how much.
  const head = owner && book && n ? <>{n < 10 ? WORDS[n] : n} game{n === 1 ? '' : 's'} {when}.<br /><span>{money(riding)} riding on {n === 1 ? 'it' : 'them'}.</span></> : null;
  const nextHeld = openGames.find((g) => !g.live && g.beginAt && g.beginAt * 1000 > now) ?? null;
  const hero = openGames[0];
  const second = claimGame && claimable[0] ? 'claim' : openGames[1] ? 'game' : !owner ? 'connect' : null;
  // Photos are handed out in the order the page draws them, so no two cards share one.
  const pick = makePicker();
  const heroGame = hero ?? featured;
  const heroPic = heroGame ? pick(heroGame) : null;
  const connectGame = liveAll.find((g) => g !== heroGame && g.sport !== heroGame?.sport) ?? liveAll.find((g) => g !== heroGame);
  const secondGame = second === 'claim' ? claimGame : second === 'game' ? openGames[1] : second === 'connect' ? connectGame : undefined;
  const secondPic = secondGame ? pick(secondGame) : null;
  const otherGames = openGames.slice(second === 'game' ? 2 : 1);
  const otherPics = otherGames.map((g) => pick(g));
  // Live tiles: the busiest game of each sport first, so a morning of tennis still shows its cricket.
  const tilePool: Game[] = [];
  for (const g of live.filter(fresh)) if (!tilePool.some((x) => x.sport === g.sport)) tilePool.push(g);
  for (const g of live.filter(fresh)) if (tilePool.length < 3 && !tilePool.includes(g)) tilePool.push(g);
  const liveTiles2 = tilePool.slice(0, 3);
  const liveRest2 = live.filter((g) => !liveTiles2.includes(g));
  const livePics = liveTiles2.map((g) => pick(g));
  const laterTop: Game[] = [];
  for (const g of [...later].sort((a, b) => b.volumeUsd - a.volumeUsd)) if (laterTop.length < 3 && !laterTop.some((x) => x.sport === g.sport)) laterTop.push(g);
  for (const g of [...later].sort((a, b) => b.volumeUsd - a.volumeUsd)) if (laterTop.length < 3 && !laterTop.includes(g)) laterTop.push(g);
  laterTop.sort((a, b) => (a.beginAt ?? 0) - (b.beginAt ?? 0));
  const laterPics = laterTop.map((g) => pick(g));
  const rowPick = makePicker();
  // Three games to follow in one tap when nothing is held or followed yet: the busiest live ones.
  const starters = [...liveAll.filter(fresh).sort((a, b) => b.volumeUsd - a.volumeUsd), ...laterTop].filter((g, i, a) => a.indexOf(g) === i).slice(0, 3);

  // Phone list: games you hold first (live, then next), then the rest of what is live.
  const allGames = board?.games ?? [];
  const heldGames = nightIds.map((id) => allGames.find((g) => g.id === id) ?? bookGames.find((g) => g.id === id)).filter((g): g is Game => !!g && !scores[g.id]?.ended)
    .sort((a, b) => Number(!!b.live) - Number(!!a.live) || (a.beginAt ?? 0) - (b.beginAt ?? 0));
  // When every game you hold is live they lead "Live now"; otherwise they get their own list above it.
  const heldInLive = heldGames.every((g) => g.live);
  // With no bets of your own, the night's big game leads as a full photo (the stage) and leaves the lists.
  const stage = board && night.length === 0 ? featured ?? null : null;
  const phoneList = [...(heldInLive ? heldGames : []), ...live.filter((g) => !heldGames.includes(g) && g !== stage)];
  const phoneShown = allLive ? phoneList : phoneList.slice(0, (heldInLive ? heldGames.length : 0) + 5);
  const laterPh = later.filter((g) => !heldGames.includes(g) && g !== stage);
  // One picker for the phone board, called in the order the cards are drawn, so photos do not repeat.
  const phPick = makePicker();

  return (
    <main className="gd-main" id="top">
      {night.length === 0 && !owner && !demoOn && <Hello live={board ? liveAll.length : null} sports={sportsHere} />}
      {/* The top line only when it has something to say: an empty one left a 100px gap. */}
      {(head || (watching && !own) || (owner && openPs.length > 0)) && (
        <section className="gd-mast">
          <div>
            {head && <h1 className="d nb-dk">{head}</h1>}
          </div>
          <div className="gd-mast-r">
            {watching && !own && <span className="gd-pill glass" style={{ height: 44, font: '600 14px var(--font-body)' }}>Viewing someone&rsquo;s bets · read only <button type="button" onClick={() => watch(null)} style={{ border: 0, background: 'none', font: 'inherit', fontWeight: 700, textDecoration: 'underline', cursor: 'pointer', padding: 0 }}>Stop</button></span>}
            {owner && openPs.length > 0 && <>
              <span className="gd-pill glass nb-dk" title="Live value, updates with prices" style={{ height: 44, font: '600 14px var(--font-body)' }}>Worth now <b className="d" style={{ fontSize: 16 }}>{money(worth)}</b></span>
              <span className="gd-pill glass nb-dk" style={{ height: 44, font: '600 14px var(--font-body)' }}>{watching && !own ? 'Since they bought' : 'Since you bought'} <b className={`d ${pnl > 0.004 ? 'up' : pnl < -0.004 ? 'dn' : ''}`} style={{ fontSize: 16 }}>{signed(pnl)}</b></span>
            </>}
          </div>
        </section>
      )}

      <div className="nb-ph">
        {night.length > 0 && <NightHero bets={night} games={allGames} scores={scores} seen={seen} theirs={theirs} />}
        {night.length === 0 && !owner && !demoOn && <Hello phone live={board ? liveAll.length : null} />}
        {stage && <GameCard g={stage} s={scores[stage.id]} now={now} bets={[]} seen={seen} p={phPick(stage)} look="stage" />}
        {board && heldGames.some((g) => !g.live) && (
          <section className="nb-sec" aria-labelledby="nb-mine-h">
            <div className="nb-sh"><h2 id="nb-mine-h">{theirs ? 'Their games' : 'Your games'}</h2><span>{heldGames.length}</span></div>
            {heldGames.map((g) => <GameCard key={g.id} g={g} s={scores[g.id]} now={now} bets={night.filter((b) => b.eventId === g.id)} seen={seen} theirs={theirs} p={phPick(g)} />)}
          </section>
        )}
        {board && (phoneList.length > 0 || sportsHere.length > 1) && (
          <section className="nb-sec" aria-labelledby="nb-live-h">
            <div className="nb-sh"><h2 id="nb-live-h">Live now</h2><span>{live.length} game{live.length === 1 ? '' : 's'}</span></div>
            {sportsHere.length > 1 && (
              <div className="nb-chips" role="group" aria-label="Sport">
                {['All', ...sportsHere].map((x) => <button key={x} type="button" aria-pressed={sport === x} onClick={() => setSport(x)}>{x}</button>)}
              </div>
            )}
            {phoneShown.map((g) => <GameCard key={g.id} g={g} s={scores[g.id]} now={now} bets={night.filter((b) => b.eventId === g.id)} seen={seen} theirs={theirs} p={phPick(g)} />)}
            {phoneList.length > phoneShown.length || allLive ? <button type="button" className="nb-more" onClick={() => setAllLive((a) => !a)}>{allLive ? 'Show fewer' : `See all ${phoneList.length} live games`}</button> : null}
          </section>
        )}
        {board && laterPh.length > 0 && (
          <section className="nb-sec" aria-labelledby="nb-later-h">
            <div className="nb-sh"><h2 id="nb-later-h">{only ? 'Coming up' : when === 'tonight' ? 'Later tonight' : 'Later today'}</h2><span>{laterPh.length}</span></div>
            <div className="nb-rail">
              {(allLater ? laterPh : laterPh.slice(0, 10)).map((g) => <GameCard key={g.id} g={g} s={scores[g.id]} now={now} bets={night.filter((b) => b.eventId === g.id)} seen={seen} theirs={theirs} p={phPick(g)} look="tall" />)}
              {!allLater && laterPh.length > 10 && <button type="button" className="nb-rail-more" onClick={() => setAllLater(true)}>See all<b>{laterPh.length}</b></button>}
            </div>
          </section>
        )}
      </div>

      {!only && <>
        <Ticker />

        <AgentStrip />

        <LiveNow />

        <FollowingRow />
      </>}

      {boardErr && !board && <Updating />}

      <section className={`gd-hero nb-dk${second ? '' : ' one'}`} aria-label="Your games">
        {hero ? <HeroGame g={hero} s={scores[hero.id]} ps={byGame.get(hero.id) ?? []} now={now} p={heroPic} />
          : featured ? <Featured g={featured} s={scores[featured.id]} now={now} p={heroPic} />
            : only && board ? <p className="gd-empty">No {only.toLowerCase()} matches are on right now. New ones are added as they are scheduled.</p> : <SkHero />}
        {second === 'claim' && claimGame && <ClaimCard g={claimGame} s={scores[claimGame.id]} p={claimable[0]} pic={secondPic} />}
        {second === 'game' && openGames[1] && <HeroGame g={openGames[1]} s={scores[openGames[1].id]} ps={byGame.get(openGames[1].id) ?? []} now={now} p={secondPic} />}
        {second === 'connect' && <ConnectCard g={connectGame} pic={secondPic} />}
      </section>

      {otherGames.length > 0 && (
        <section className="gd-sec nb-dk" aria-labelledby="more-h">
          <div className="gd-sh"><div><h2 id="more-h">{watching && !own ? 'Their other games' : 'Your other games'}</h2></div></div>
          <div className="gd-tiles">
            {otherGames.map((g, i) => (g.live ? <LiveTile key={g.id} g={g} s={scores[g.id]} now={now} p={otherPics[i]} /> : <LaterTile key={g.id} g={g} now={now} p={otherPics[i]} />))}
          </div>
        </section>
      )}

      {!only && <BetsRail />}

      {!only && <>
        <ForYouSection heldGames={openGames.map((g) => g.id)} ownMarkets={positions.map((p) => p.marketId)} starters={starters} now={now} />

        <ForYouFeed now={now} />
        <Welcome games={board?.games ?? []} scores={scores} now={now} owner={owner} />
      </>}

      <section className="gd-sec nb-dk" id="live" aria-labelledby="live-h">
        <div className="gd-sh">
          <div><h2 id="live-h">Live now</h2></div>
          {sportsHere.length > 1 && (
            <div className="gd-seg r" role="group" aria-label="Sport">
              {['All', ...sportsHere].map((s) => (
                <button key={s} type="button" aria-pressed={sport === s} onClick={() => setSport(s)}>
                  <SportIcon s={s} />{s}{s !== 'All' && <em>{liveAll.filter((g) => g.sport === s).length}</em>}
                </button>
              ))}
            </div>
          )}
        </div>
        {!board ? <><SkTiles n={3} /><SkRows n={4} /></> : !live.length ? <p className="gd-empty">{only ? (later.length ? 'Nothing is live this minute. The next matches are below.' : 'Nothing is live this minute.') : sport === 'All' ? 'Nothing is live this minute. The next games are below.' : `No ${sport.toLowerCase()} is live this minute.`}</p> : (
          <>
            {liveTiles2.length > 0 && <div className="gd-tiles">{liveTiles2.map((g, i) => <LiveTile key={g.id} g={g} s={scores[g.id]} now={now} p={livePics[i]} />)}</div>}
            {liveRest2.length > 0 && (
              <div className="gd-card gd-list">
                {(allLive ? liveRest2 : liveRest2.slice(0, 5)).map((g) => <Row key={g.id} g={g} s={scores[g.id]} now={now} p={rowPick(g)} />)}
                <div className="gd-list-foot">
                  <span />
                  {liveRest2.length > 5 && <button type="button" className="gd-pill glass sm" onClick={() => setAllLive((a) => !a)}>{allLive ? 'Show fewer' : `See all ${live.length} live games`}</button>}
                </div>
              </div>
            )}
          </>
        )}
      </section>

      {later.length > 0 && (
        <section className="gd-sec nb-dk" aria-labelledby="later-h">
          <div className="gd-sh">
            <div><h2 id="later-h">{only ? 'Coming up' : when === 'tonight' ? 'Later tonight' : 'Later today'}</h2></div>
            {later.length > 3 && <button type="button" className="gd-pill glass sm r" onClick={() => setAllLater((a) => !a)}>{allLater ? 'Show fewer' : `Full schedule · ${later.length}`}</button>}
          </div>
          <div className="gd-tiles">{laterTop.map((g, i) => <LaterTile key={g.id} g={g} now={now} p={laterPics[i]} />)}</div>
          {allLater && <div className="gd-card gd-list">{later.filter((g) => !laterTop.includes(g)).map((g) => <Row key={g.id} g={g} s={scores[g.id]} now={now} p={rowPick(g)} />)}</div>}
        </section>
      )}

      {!only && <Tonight next={nextHeld} now={now} />}
    </main>
  );
}
