'use client';

// The social layer, in plain sight. Every piece is real and public: fills from the venues' trade
// feeds, open perps positions read from Phoenix on chain. Nothing is seeded or simulated; a quiet
// hour shows a quiet feed.
//   BetPost    one bet someone placed, with "Same bet" (their side, your own slip and signature) and
//              "Bet against" (the other side of the same market).
//   BetsRail   the newest bets as a row of cards near the top of the board.
//   BetsFeed   the full feed, for the People tab: everyone, or the people you follow.
//   PerpPost   someone's open Phoenix position with "Same trade" (the Trade ticket, prefilled).
//   PerpsRow   the open positions of a set of people, as a row.
// A record is history, not a tip: nothing here ranks a side or says what to do.

import Link from 'next/link';
import { useMemo, useState, type CSSProperties } from 'react';
import { money, odds, since, useCrowd, useLeaders, useNow } from '@/lib/gd/client';
import { nameOf, tailHref } from '@/lib/gd/people';
import { usePeople, usePerpsOf } from '@/lib/gd/peopleClient';
import type { Game, PerpPost as Perp, Score, Trade } from '@/lib/gd/types';
import { useGD } from './GD';
import Character from './Character';
import { openProfile } from './Crowd';
import { HumanBadge } from './Human';
import { Logo, leadOf, Photo, photoFor, shortName, statusOf } from './parts';

const gameTitle = (t: string) => t.replace(/^[^:]{2,40}:\s+/, '').replace(/\s*\([^)]*\).*$/, '').replace(/\s+-\s+.*$/, '').replace(/\s+vs\.?\s+/i, ' v ');
const gameHref = (t: Trade) => `/gameday/${encodeURIComponent(t.eventId)}`;
const sameHref = (t: Trade) => tailHref({ eventId: t.eventId, marketId: t.marketId, isYes: t.isYes, owner: t.owner, price: t.price ?? 0.5, sports: true });
const againstHref = (t: Trade) => `${gameHref(t)}?m=${encodeURIComponent(t.marketId)}&side=${t.isYes ? 'no' : 'yes'}`;

/** Buys only (a cash-out is not something to copy), newest first, one per fill, each with its game
 *  from the board when the board has it (for the badge, the opponent and the price now). */
function useBets() {
  const { data } = useCrowd();
  const { board } = useGD();
  const bets = useMemo(() => {
    const seen = new Set<string>();
    return (data?.trades ?? []).filter((t) => t.isBuy && t.price != null && t.price > 0 && t.price < 1 && !seen.has(t.id) && !!seen.add(t.id));
  }, [data]);
  const games = useMemo(() => new Map((board?.games ?? []).map((g) => [g.id, g])), [board]);
  return { bets, games, loaded: !!data };
}

/** One bet someone placed. The side they backed leads, with its badge and the odds they got; under
 *  it, what the same side pays now, so a glance says whether the bet has moved their way. */
export function BetPost({ t, g, now, rail }: { t: Trade; g?: Game; now: number; rail?: boolean }) {
  const team = g && t.isYes ? (t.marketTitle === g.left.name ? g.left : t.marketTitle === g.right.name ? g.right : null) : null;
  const other = g && team ? (team === g.left ? g.right : g.left) : null;
  const live = g?.winner.find((m) => m.id === t.marketId);
  const nowPx = live ? (t.isYes ? live.price.buyYes : live.price.buyNo) : null;
  // A higher price now means the market moved their way since they bet.
  const moved = nowPx != null && t.price != null ? nowPx - t.price : 0;
  const tone = moved > 0.005 ? 'up' : moved < -0.005 ? 'dn' : '';
  const tint = team?.color && /^#[0-9a-f]{6}$/i.test(team.color) ? ({ '--tc': team.color } as CSSProperties) : undefined;
  return (
    <article className={`gd-so-bet${rail ? ' rail' : ''}${tint ? ' tint' : ''}`} style={tint}>
      <header>
        <button type="button" className="face" aria-label={`Open the record of ${nameOf(t.owner)}`} onClick={() => openProfile(t.owner)}><Character owner={t.owner} size={26} /></button>
        <span className="who">{nameOf(t.owner)}<HumanBadge owner={t.owner} size={12} /></span>
        <span className="ago">{since(t.at, now)}</span>
      </header>
      <Link href={gameHref(t)} className="pick">
        {team ? <Logo t={team} size={48} /> : <span className="mark" aria-hidden>{/^draw$/i.test(t.pick) ? '=' : shortName(t.pick).slice(0, 1)}</span>}
        <span className="nm">
          <b>{shortName(t.pick)}</b>
          <span>{other ? `v ${shortName(other.name)}` : gameTitle(t.eventTitle)} · {money(t.amountUsd)}</span>
        </span>
        <span className="od">
          <b className="d">{odds(t.price)}</b>
          {nowPx != null && tone ? <span className={tone}>now {odds(nowPx)}</span> : <span>odds</span>}
        </span>
      </Link>
      <div className="acts">
        <Link href={sameHref(t)} className="same">Same bet{nowPx != null && <em className="d">{odds(nowPx)}</em>}</Link>
        <Link href={againstHref(t)} className="against">Bet against</Link>
      </div>
    </article>
  );
}

/** The newest bets as a row of cards, near the top of the board. */
export function BetsRail() {
  const { bets, games, loaded } = useBets();
  const now = useNow(10_000);
  if (loaded && bets.length < 2) return null;
  return (
    <section className="gd-sec gd-so-rail" aria-labelledby="so-rail-h">
      <div className="gd-sh"><div><span className="sub"><span className="gd-dot" />Public bets on World&rsquo;s markets, as they land</span><h2 id="so-rail-h">People betting now</h2></div><Link href="/gameday/people" className="gd-pill glass sm r">See all</Link></div>
      <div className="gd-so-row">
        {!loaded ? [0, 1, 2, 3].map((i) => <span key={i} className="gd-sk" style={{ width: 300, height: 176, borderRadius: 24, flex: "none" }} />)
          : bets.slice(0, 12).map((t) => <BetPost key={t.id} t={t} g={games.get(t.eventId)} now={now} rail />)}
      </div>
    </section>
  );
}

// ── the feed, as posts ───────────────────────────────────────────────────────────────────────────
// Each bet reads like a post: who, when, one plain sentence, then the game itself embedded under it
// (both badges, the live score, the odds they got and what the side pays now) and what you can do.
// Two kinds of post are made from the same real fills: a person's bet (several fills on one side
// within the feed count as one post), and a "crowd" post when three or more different people backed
// the same side inside half an hour.

interface BetItem { kind: 'bet'; id: string; at: number; t: Trade; usd: number; fills: number }
interface CrowdItem { kind: 'crowd'; id: string; at: number; t: Trade; usd: number; owners: string[] }
type Item = BetItem | CrowdItem;

function toItems(bets: Trade[]): Item[] {
  const out: Item[] = [];
  const byKey = new Map<string, BetItem>();
  for (const t of bets) {
    const k = `${t.owner}:${t.marketId}:${t.isYes}`;
    const cur = byKey.get(k);
    if (cur) { cur.usd += t.amountUsd; cur.fills++; continue; }
    const it: BetItem = { kind: 'bet', id: t.id, at: t.at, t, usd: t.amountUsd, fills: 1 };
    byKey.set(k, it); out.push(it);
  }
  // Three or more people on one side within 30 minutes of the newest of them: one crowd post.
  const sides = new Map<string, Trade[]>();
  for (const t of bets) { const k = `${t.marketId}:${t.isYes}`; sides.set(k, [...(sides.get(k) ?? []), t]); }
  for (const [k, ts] of sides) {
    const near = ts.filter((t) => ts[0].at - t.at <= 1800);
    const owners = [...new Set(near.map((t) => t.owner))];
    if (owners.length >= 3) out.push({ kind: 'crowd', id: `crowd:${k}`, at: ts[0].at + 0.5, t: ts[0], usd: near.reduce((a, t) => a + t.amountUsd, 0), owners });
  }
  return out.sort((a, b) => b.at - a.at);
}

const sideOf = (t: Trade, g?: Game) => (g && t.isYes ? (t.marketTitle === g.left.name ? g.left : t.marketTitle === g.right.name ? g.right : null) : null);

/** The sentence a person would post about this bet, with the money and the odds in it. */
function Line({ t, g, usd, fills }: { t: Trade; g?: Game; usd: number; fills: number }) {
  const team = sideOf(t, g);
  const other = g && team ? (team === g.left ? g.right : g.left) : null;
  const what = !t.isYes ? <>against <b>{shortName(t.marketTitle)}</b></>
    : /^draw$/i.test(t.pick) ? <>on a <b>draw</b>{g && <> in {shortName(g.left.name)} v {shortName(g.right.name)}</>}</>
      : team && other ? <>on <b>{shortName(team.name)}</b> to beat {shortName(other.name)}</>
        : <>on <b>{shortName(t.pick)}</b></>;
  return <p><b className="d">{money(usd)}</b> {what} at <b className="d">{odds(t.price)}</b>.{fills > 1 && <span className="x"> {fills} bets</span>}</p>;
}

/** How the bet stands now against the price they paid: up or down, as a share of the stake. */
function standing(t: Trade, nowPx: number | null): { pct: number; tone: 'up' | 'dn' | '' } {
  if (nowPx == null || !t.price) return { pct: 0, tone: '' };
  const pct = (nowPx / t.price - 1) * 100;
  return { pct, tone: pct > 0.5 ? 'up' : pct < -0.5 ? 'dn' : '' };
}

/** The game as the post's picture: a photo of the sport, both badges, the score or the kickoff,
 *  and how the bet stands right now. Opens the game. */
function GameMedia({ t, g, s, now, nowPx }: { t: Trade; g?: Game; s?: Score; now: number; nowPx: number | null }) {
  if (!g) return <Link href={gameHref(t)} className="gd-fd-media bare"><b>{gameTitle(t.eventTitle)}</b></Link>;
  const st = statusOf(g, s, now);
  const [ll, rl] = leadOf(s);
  const picked = sideOf(t, g);
  const sd = standing(t, nowPx);
  const scored = !!s && (s.left != null || s.right != null) && (st.live || s.ended);
  return (
    <Link href={gameHref(t)} className="gd-fd-media" aria-label={`${g.left.name} v ${g.right.name}`}>
      <Photo g={g} p={photoFor(g)} />
      <span className="top">
        <span className="chip">{g.leagueName}</span>
        <span className="chip">{st.live && <span className="gd-dot" />}{st.text}</span>
      </span>
      <span className="match">
        <span className={`tm${picked === g.left ? ' on' : ''}`}><Logo t={g.left} size={40} /><b>{shortName(g.left.name)}</b></span>
        {scored ? <b className="sc d"><i className={rl ? 'tr' : ''}>{s!.left ?? 0}</i><em>:</em><i className={ll ? 'tr' : ''}>{s!.right ?? 0}</i></b> : <b className="vs">v</b>}
        <span className={`tm${picked === g.right ? ' on' : ''}`}><Logo t={g.right} size={40} /><b>{shortName(g.right.name)}</b></span>
      </span>
      {sd.tone && nowPx != null && <span className={`stand ${sd.tone}`}>{sd.tone === 'up' ? 'Up' : 'Down'} {Math.abs(sd.pct).toFixed(0)}% <em>now {odds(nowPx)}</em></span>}
    </Link>
  );
}

const ShareI = () => <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M12 15V4M8 7.5L12 3.5l4 4M5 12.5v5a2.5 2.5 0 002.5 2.5h9a2.5 2.5 0 002.5-2.5v-5" /></svg>;
const CopyI = () => <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M7 7h10v10M17 7L6.5 17.5" /></svg>;
const FlipI = () => <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M7 4v15M7 19l-3.5-3.5M17 20V5M17 5l3.5 3.5" /></svg>;

function Actions({ t, nowPx }: { t: Trade; nowPx: number | null }) {
  const [copied, setCopied] = useState(false);
  const share = () => { void navigator.clipboard?.writeText(`${window.location.origin}${sameHref(t)}`); setCopied(true); setTimeout(() => setCopied(false), 1500); };
  return (
    <div className="gd-fd-acts">
      <Link href={sameHref(t)} className="same"><CopyI />Same bet{nowPx != null && <em className="d">{odds(nowPx)}</em>}</Link>
      <Link href={againstHref(t)} className="ghost"><FlipI />Bet against</Link>
      <button type="button" className="ghost share" onClick={share} aria-label="Copy a link to this bet">{copied ? 'Link copied' : <ShareI />}</button>
    </div>
  );
}

function Post({ it, g, s, now }: { it: Item; g?: Game; s?: Score; now: number }) {
  const t = it.t;
  const live = g?.winner.find((m) => m.id === t.marketId);
  const nowPx = live ? (t.isYes ? live.price.buyYes : live.price.buyNo) : null;
  if (it.kind === 'crowd') {
    const team = sideOf(t, g);
    return (
      <article className="gd-fd-post crowd">
        <span className="face group" aria-hidden><Character owner={it.owners[0]} size={44} /><i>+{it.owners.length - 1}</i></span>
        <div className="body">
          <header><b className="nm">{it.owners.length} people</b><span className="ago">{since(t.at, now)}</span></header>
          <p>All backed <b>{team ? shortName(team.name) : shortName(t.pick)}</b> in the last half hour. <b className="d">{money(it.usd)}</b> between them.</p>
          <GameMedia t={t} g={g} s={s} now={now} nowPx={nowPx} />
          <Actions t={t} nowPx={nowPx} />
        </div>
      </article>
    );
  }
  return (
    <article className="gd-fd-post">
      <button type="button" className="face" aria-label={`Open the record of ${nameOf(t.owner)}`} onClick={() => openProfile(t.owner)}><Character owner={t.owner} size={44} /></button>
      <div className="body">
        <header>
          <button type="button" className="nm" onClick={() => openProfile(t.owner)}>{nameOf(t.owner)}<HumanBadge owner={t.owner} size={13} /></button>
          <span className="ago">{since(t.at, now)}</span>
          <FollowLink owner={t.owner} />
        </header>
        <Line t={t} g={g} usd={it.usd} fills={it.fills} />
        <GameMedia t={t} g={g} s={s} now={now} nowPx={nowPx} />
        <Actions t={t} nowPx={nowPx} />
      </div>
    </article>
  );
}

/** Follow, as a quiet word on the name line (a post is about the bet, not the button). */
function FollowLink({ owner }: { owner: string }) {
  const { isFollowing, toggle } = usePeople();
  const on = isFollowing(owner);
  return <button type="button" className={`fl${on ? ' on' : ''}`} aria-pressed={on} onClick={() => toggle(owner)}>{on ? 'Following' : 'Follow'}</button>;
}

/** The feed: every bet on today's games as posts, or only the people you follow. */
export function BetsFeed() {
  const { bets, games, loaded } = useBets();
  const { board } = useGD();
  const { follows, isFollowing } = usePeople();
  const now = useNow(10_000);
  const [who, setWho] = useState<'all' | 'mine'>('all');
  const [n, setN] = useState(12);
  const items = useMemo(() => toItems(who === 'mine' ? bets.filter((t) => isFollowing(t.owner)) : bets), [bets, who, isFollowing]);
  return (
    <section className="gd-fd" aria-label="Feed">
      <p className="gd-fd-src">Public bets on World&rsquo;s markets, from anyone, on any app. Not only Sesame&rsquo;s users.</p>
      {follows.length > 0 && (
        <div className="gd-seg sm" role="group" aria-label="Whose bets">
          <button type="button" aria-pressed={who === 'all'} onClick={() => setWho('all')}>Everyone</button>
          <button type="button" aria-pressed={who === 'mine'} onClick={() => setWho('mine')}>Following</button>
        </div>
      )}
      {!loaded ? <div className="gd-fd-list">{[0, 1, 2].map((i) => <span key={i} className="gd-sk" style={{ height: 300, margin: 16, borderRadius: 20 }} />)}</div>
        : !items.length ? <p className="gd-empty">{who === 'mine' ? 'Nobody you follow has bet in the last few hours.' : 'No bets in the last few hours. New ones show here within seconds.'}</p> : (
          <>
            <div className="gd-fd-list">{items.slice(0, n).map((it) => <Post key={it.id} it={it} g={games.get(it.t.eventId)} s={board?.scores[it.t.eventId]} now={now} />)}</div>
            {items.length > n && <button type="button" className="gd-pill glass sm gd-so-more" onClick={() => setN((x) => x + 12)}>Show more</button>}
          </>
        )}
    </section>
  );
}

const pct = (p: Perp) => (p.marginUsd > 0 ? (p.pnlUsd / p.marginUsd) * 100 : 0);
const px = (n: number) => (n >= 1000 ? n.toLocaleString('en-US', { maximumFractionDigits: 0 }) : n >= 1 ? n.toFixed(2) : n.toPrecision(3));

export function PerpPost({ p }: { p: Perp }) {
  const r = pct(p);
  const lev = Math.max(1, Math.round(p.leverage));
  const long = p.side === 'long';
  return (
    <article className="gd-so-bet rail perp">
      <header>
        <button type="button" className="face" aria-label={`Open the record of ${nameOf(p.owner)}`} onClick={() => openProfile(p.owner)}><Character owner={p.owner} size={26} /></button>
        <span className="who">{nameOf(p.owner)}<HumanBadge owner={p.owner} size={12} /></span>
        <span className="ago">open now</span>
      </header>
      <Link href={`/gameday/trade?sym=${encodeURIComponent(p.sym)}`} className="pick">
        <span className={`mark ${p.side}`} aria-hidden><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><path d={long ? 'M6 15l6-6 6 6' : 'M6 9l6 6 6-6'} /></svg></span>
        <span className="nm">
          <b>{long ? 'Long' : 'Short'} {p.sym}</b>
          <span>{lev}× · in at ${px(p.entry)}</span>
        </span>
        <span className="od">
          <b className={`d ${r > 0 ? 'up' : r < 0 ? 'dn' : ''}`}>{r > 0 ? '+' : r < 0 ? '\u2212' : ''}{Math.abs(r).toFixed(1)}%</b>
          <span>now ${px(p.mark)}</span>
        </span>
      </Link>
      <div className="acts">
        <Link href={`/gameday/trade?sym=${encodeURIComponent(p.sym)}&side=${p.side}&lev=${lev}`} className="same">Same trade</Link>
        <Link href={`/gameday/trade?sym=${encodeURIComponent(p.sym)}&side=${long ? 'short' : 'long'}&lev=${lev}`} className="against">Other side</Link>
      </div>
    </article>
  );
}

/** Open Phoenix positions of the people you follow and of this week's busiest bettors. Hidden when
 *  none of them holds one. */
export function PerpsRow({ title = 'Open trades', owners }: { title?: string; owners?: string[] }) {
  const { follows } = usePeople();
  const { data: lead } = useLeaders('weekly', 'volume');
  const who = useMemo(() => owners ?? [...new Set([...follows, ...(lead?.leaders ?? []).map((l) => l.owner)])].slice(0, 16), [owners, follows, lead]);
  const { data } = usePerpsOf(who);
  const items = data?.items ?? [];
  if (!items.length) return null;
  return (
    <section className="gd-pp-section" aria-label={title}>
      <div className="gd-pp-rowh2"><h2 className="gd-pp-h2">{title}</h2><Link href="/gameday/trade" className="gd-pp-more">Trade</Link></div>
      <div className="gd-so-row">{items.slice(0, 12).map((p) => <PerpPost key={`${p.owner}:${p.sym}`} p={p} />)}</div>
    </section>
  );
}
