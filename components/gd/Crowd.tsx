'use client';

// The crowd. Every fill on a sports game across Jupiter Predict, as it lands: who (a face drawn
// from their address), how much, on which side, at what price. On the board it is a live tape with
// the games drawing the most money; on a game it is that game's own tape and where its money went.
// Tap any face for that bettor's public record and open bets. Information only: nothing here ranks
// a side or says what to do.

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { compact, odds, money, signedCompact, since, useCrowd, useNow, usePnl, useRecord } from '@/lib/gd/client';
import type { Game, Trade } from '@/lib/gd/types';
import { useSolWallet } from '@/components/sol/Wallet';
import { Sheet } from './Account';
import { shortName } from './parts';
import Character from './Character';
import { PnlChart } from './Record';
import { BetCard, FollowButton } from './People';
import { usePeopleFeed } from '@/lib/gd/peopleClient';
import { Updating } from './Loading';
import { nameOf, tailHref } from '@/lib/gd/people';
import { PerpsRow } from './Social';
import { HumanBadge } from './Human';
import { VerifyHuman } from './WorldVerify';

const PROFILE_EVENT = 'gd:profile';
/** Opens the profile sheet for any wallet, from anywhere on game day. */
export const openProfile = (owner: string) => window.dispatchEvent(new CustomEvent(PROFILE_EVENT, { detail: owner }));

const gameTitle = (t: string) => t.replace(/^[^:]{2,40}:\s+/, '').replace(/\s*\([^)]*\).*$/, '').replace(/\s+-\s+.*$/, '').replace(/\s+vs\.?\s+/i, ' v ');

/** Rows that arrived after the first read get a moment of emphasis as they slide in. */
function useFresh(trades: Trade[]): Set<string> {
  const seen = useRef<Set<string> | null>(null);
  const [fresh, setFresh] = useState<Set<string>>(new Set());
  useEffect(() => {
    if (!trades.length) return;
    if (!seen.current) { seen.current = new Set(trades.map((t) => t.id)); return; }
    const add = trades.filter((t) => !seen.current!.has(t.id)).map((t) => t.id);
    if (!add.length) return;
    for (const id of add) seen.current.add(id);
    setFresh(new Set(add));
    const t = setTimeout(() => setFresh(new Set()), 2400);
    return () => clearTimeout(t);
  }, [trades]);
  return fresh;
}

function TradeRow({ t, now, fresh, showGame }: { t: Trade; now: number; fresh: boolean; showGame: boolean }) {
  return (
    <div className={`gd-tr${fresh ? ' new' : ''}${t.isBuy ? '' : ' sell'}`}>
      <button type="button" className="gd-tr-who" onClick={() => openProfile(t.owner)} aria-label={`Open the record of ${nameOf(t.owner)}`}>
        <Character owner={t.owner} size={36} />
      </button>
      <Link href={`/gameday/${encodeURIComponent(t.eventId)}`} className="gd-tr-what">
        <span className="l1">{t.isBuy
          ? <><b className="d">{money(t.amountUsd)}</b> on <b>{shortName(t.pick)}</b>{t.price != null && <em> at {odds(t.price)}</em>}</>
          : <>Cashed out <b className="d">{money(t.amountUsd)}</b> of <b>{shortName(t.pick)}</b></>}</span>
        {showGame && <span className="l2">{gameTitle(t.eventTitle)}</span>}
      </Link>
      {t.isBuy && t.price != null && t.price > 0 && t.price < 1 ? (
        <span className="gd-tr-acts">
          <Link href={tailHref({ eventId: t.eventId, marketId: t.marketId, isYes: t.isYes, owner: t.owner, price: t.price, sports: true })} className="same">Same bet</Link>
          <Link href={`/gameday/${encodeURIComponent(t.eventId)}?m=${encodeURIComponent(t.marketId)}&side=${t.isYes ? 'no' : 'yes'}`} className="against">Bet against</Link>
        </span>
      ) : <span className="gd-tr-when">{since(t.at, now)}</span>}
    </div>
  );
}

/** A slim live strip of the latest bets, scrolling under the board's date. Pauses on hover and
 *  focus; holds still for reduced motion. Each bet opens its game. */
export function Ticker() {
  const { data } = useCrowd();
  const items = useMemo(() => {
    const seen = new Set<string>();
    return (data?.trades ?? []).filter((t) => t.isBuy && !seen.has(t.id) && !!seen.add(t.id)).slice(0, 14);
  }, [data]);
  // The tape scrolls only when it is wider than its space; then a second, hidden copy makes the loop
  // seamless. A short tape sits still, so no bet ever shows twice side by side.
  const view = useRef<HTMLDivElement>(null);
  const first = useRef<HTMLDivElement>(null);
  const [loop, setLoop] = useState(false);
  useEffect(() => {
    const v = view.current, r = first.current;
    if (!v || !r) return;
    const ro = new ResizeObserver(() => setLoop(r.scrollWidth > v.clientWidth + 4));
    ro.observe(v); ro.observe(r);
    return () => ro.disconnect();
  }, [items.length]);
  if (items.length < 3) return null;
  const row = (k: string) => items.map((t) => (
    <Link key={`${k}${t.id}`} href={`/gameday/${encodeURIComponent(t.eventId)}`} className="gd-tick-i" tabIndex={k === 'b' ? -1 : undefined}>
      <Character owner={t.owner} size={22} /><b className="d">{compact(t.amountUsd)}</b> on <b>{shortName(t.pick)}</b>{t.price != null && <em>{odds(t.price)}</em>}
    </Link>
  ));
  return (
    <div className="gd-tick" aria-label="Bets landing now">
      <span className="gd-tick-l"><span className="gd-dot" />Live bets</span>
      <div className="gd-tick-v" ref={view}>
        <div className="gd-tick-t" style={loop ? { animationDuration: `${items.length * 4.5}s` } : { animation: 'none' }}>
          <div className="gd-tick-row" ref={first}>{row('a')}</div>
          {loop && <div className="gd-tick-row" aria-hidden>{row('b')}</div>}
        </div>
      </div>
    </div>
  );
}

/** The board's live tape: every sports fill on Jupiter Predict, and the games drawing the money. */
/** Live bets: every bet on a game as it lands. Tap a face for that bettor's record (and to follow). */
export function CrowdFeed() {
  const { data } = useCrowd();
  const now = useNow(5000);
  const trades = useMemo(() => data?.trades ?? [], [data]);
  const fresh = useFresh(trades);
  const [all, setAll] = useState(false);
  if (data && !trades.length) return null;
  return (
    <section className="gd-sec" id="crowd" aria-labelledby="crowd-h">
      <div className="gd-sh"><div><h2 id="crowd-h">Live bets</h2></div></div>
      <div className="gd-card gd-tape" aria-live="polite" aria-relevant="additions">
        {!data ? <div style={{ padding: '18px 22px', display: 'grid', gap: 12 }}>{[0, 1, 2, 3].map((i) => <span key={i} className="gd-sk" style={{ height: 44 }} />)}</div> : (
          <>
            {(all ? trades : trades.slice(0, 8)).map((t) => <TradeRow key={t.id} t={t} now={now} fresh={fresh.has(t.id)} showGame />)}
            {trades.length > 8 && <div className="gd-list-foot"><span /><button type="button" className="gd-pill glass sm" onClick={() => setAll((a) => !a)}>{all ? 'Show fewer' : `All ${trades.length}`}</button></div>}
          </>
        )}
      </div>
    </section>
  );
}

/** One game's tape, and how the money on it split between the sides. */
export function GameCrowd({ g }: { g: Game }) {
  const { data } = useCrowd(g.id);
  const now = useNow(5000);
  const trades = useMemo(() => data?.trades ?? [], [data]);
  const fresh = useFresh(trades);
  const split = useMemo(() => {
    const m = new Map<string, { pick: string; usd: number; n: number }>();
    for (const t of trades) if (t.isBuy) { const x = m.get(t.pick) ?? { pick: t.pick, usd: 0, n: 0 }; x.usd += t.amountUsd; x.n++; m.set(t.pick, x); }
    return [...m.values()].sort((a, b) => b.usd - a.usd);
  }, [trades]);
  const total = split.reduce((a, x) => a + x.usd, 0);
  const SH = ['var(--ink)', 'var(--ink3)', 'var(--ink5)', 'var(--track2)'];
  return (
    <section className="gd-sec" aria-labelledby="gc-h">
      <div className="gd-sh"><div><span className="sub"><span className="gd-dot" />Bets landing on this game</span><h2 id="gc-h">The crowd</h2></div></div>
      <div className="gd-card gd-tape">
        {total > 0 && (
          <div className="gd-money">
            <div className="gd-split-bar" role="img" aria-label={split.map((x) => `${x.pick} ${Math.round((x.usd / total) * 100)}%`).join(', ')}>
              {split.slice(0, 4).map((x, i) => <span key={x.pick} style={{ width: `${(x.usd / total) * 100}%`, background: SH[i] }} />)}
            </div>
            <div className="gd-money-lb">
              {split.slice(0, 4).map((x, i) => (
                <span key={x.pick}><i style={{ background: SH[i] }} /><b>{shortName(x.pick)}</b> {compact(x.usd)} <em>{Math.round((x.usd / total) * 100)}%</em></span>
              ))}
            </div>
            <small>Where the money went, from {trades.filter((t) => t.isBuy).length} bet{trades.filter((t) => t.isBuy).length === 1 ? '' : 's'} seen here.</small>
          </div>
        )}
        {!data ? <div style={{ padding: '14px 22px', display: 'grid', gap: 12 }}>{[0, 1].map((i) => <span key={i} className="gd-sk" style={{ height: 44 }} />)}</div>
          : !trades.length ? <p className="gd-empty" style={{ padding: '18px 22px 22px' }}>No bets on this game yet since we started listening. New ones appear here within seconds.</p>
            : trades.slice(0, 12).map((t) => <TradeRow key={t.id} t={t} now={now} fresh={fresh.has(t.id)} showGame={false} />)}
      </div>
    </section>
  );
}

/** Anyone's public record, from a face in the crowd or a row on the leaderboard. */
export function ProfileHost() {
  const [owner, setOwner] = useState<string | null>(null);
  useEffect(() => {
    const on = (e: Event) => setOwner((e as CustomEvent<string>).detail);
    window.addEventListener(PROFILE_EVENT, on);
    return () => window.removeEventListener(PROFILE_EVENT, on);
  }, []);
  if (!owner) return null;
  return <ProfileSheet owner={owner} onClose={() => setOwner(null)} />;
}

function ProfileSheet({ owner, onClose }: { owner: string; onClose: () => void }) {
  const { data, err } = useRecord(owner);
  const { data: line } = usePnl(owner);
  const { data: feed } = usePeopleFeed([owner]);
  const openBets = (feed?.items ?? []).filter((b) => b.open).slice(0, 3);
  const { address } = useSolWallet();
  const clock = useNow(30_000);
  const router = useRouter();
  const [copied, setCopied] = useState(false);
  const p = data?.profile;
  const settledN = p ? p.correct + p.wrong : 0;
  const rate = p && settledN > 0 ? Math.round((p.correct / settledN) * 100) : null;
  const you = address === owner;
  return (
    <Sheet label={`Record of ${nameOf(owner)}`} onClose={onClose}>
      <div className="gd-prof-h">
        <Character owner={owner} size={72} ring />
        <div>
          <b className="d">{you ? 'You' : nameOf(owner)}</b>
          <HumanBadge owner={owner} label />
          {you && <VerifyHuman />}
          <button type="button" className="gd-linkish" onClick={() => { void navigator.clipboard?.writeText(owner); setCopied(true); setTimeout(() => setCopied(false), 1500); }}>{copied ? 'Copied' : 'Copy address'}</button>
        </div>
        {!you && <FollowButton owner={owner} />}
      </div>
      {err && !data ? <Updating /> : !data ? <span className="gd-sk" style={{ height: 160 }} /> : (
        <>
          <div className="gd-prof-stats">
            <div><small>Record</small><b className="d">{p ? `${p.correct}-${p.wrong}` : '-'}</b></div>
            <div><small>Right</small><b className="d">{rate != null ? `${rate}%` : '-'}</b></div>
            <div><small>Profit</small><b className={`d ${p && p.realizedPnlUsd > 0 ? 'up' : p && p.realizedPnlUsd < 0 ? 'dn' : ''}`}>{p ? signedCompact(p.realizedPnlUsd) : '-'}</b></div>
            <div><small>Volume</small><b className="d">{p ? compact(p.volumeUsd) : '-'}</b></div>
          </div>
          {line && line.pnl.length > 2 ? <PnlChart points={line.pnl} height={120} quiet caption={`from their history, ${new Date(line.pnl[0].at * 1000).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} on`} /> : !line ? <span className="gd-sk" style={{ height: 150 }} /> : null}
          {!you && openBets.length > 0 && <div className="gd-pp-feed">{openBets.map((b) => <BetCard key={b.id} b={b} now={clock} compact />)}</div>}
          {!you && <PerpsRow owners={[owner]} title="Open trades" />}
          <button type="button" className="gd-pill ink" onClick={() => { onClose(); if (you) router.push('/gameday/book'); else router.push(`/gameday/book?watch=${owner}`); }}>
            {you ? 'See your bets' : 'See their open bets'}
          </button>
        </>
      )}
    </Sheet>
  );
}
