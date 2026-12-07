'use client';

// Everything that is not a game: politics, crypto, the economy, culture, tech, finance and weather.
// Each question ("Fed decision in December?") has answers that trade as yes/no markets, so they
// read like a side of a game: each answer has its odds, and a bet returns stake times odds if it happens.
// The category page lists the busiest questions; the question page lists every answer with the
// same order ticket the games use.

import Link from 'next/link';
import { useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { tailFrom } from '@/lib/gd/people';
import { useLockScroll } from '@/lib/gd/lockScroll';
import { compact, odds, useNow, useTopic, useTopics, displayTz } from '@/lib/gd/client';
import { inOrder, isStock, tidyLabel } from '@/lib/gd/tidy';
import { chanceOf } from '@/lib/gd/odds';
import type { Mkt, Topic } from '@/lib/gd/types';
import { CatIcon, catLabel } from './Cats';
import { useGD } from './GD';
import { LaterTile, LiveTile, makePicker } from './parts';
import Ticket, { type Pick } from './Ticket';
import { Roll } from './Roll';
import { RoundsCard } from './Rounds';
import { SkCards, SkPanel, SkRows, SkTiles, Updating, isGone } from './Loading';


const pct = (x: number | null) => (x == null ? '-' : x < 0.01 ? '<1%' : x > 0.99 ? '>99%' : `${Math.round(x * 100)}%`);

function closes(iso: string | null, now: number): string {
  if (!iso) return 'Open until it settles';
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return 'Open until it settles';
  const d = Math.round((t - now) / 86_400_000);
  const date = new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: new Date(t).getFullYear() === new Date(now).getFullYear() ? undefined : 'numeric', timeZone: displayTz() });
  if (t < now) return 'Awaiting the result';
  if (d < 1) return 'Closes today';
  if (d < 14) return `Closes in ${d} day${d === 1 ? '' : 's'}`;
  return `Closes ${date}`;
}

/** A plain yes or no question (one market), rather than one answer left open out of many. */
const isYesNo = (t: Topic) => t.yesNo ?? (t.openCount === 1 && t.outcomes[0]?.label === 'Yes');

function Thumb({ t, size }: { t: Topic; size: number }) {
  // World's stock category picture says nothing: the category's own mark instead.
  return t.image && !isStock(t.image)
    // eslint-disable-next-line @next/next/no-img-element -- venue artwork from Polymarket's CDN.
    ? <img className="gd-q-img" src={t.image} alt="" width={size} height={size} loading="lazy" />
    : <span className="gd-q-img stock" style={{ width: size, height: size }}><CatIcon k={t.category} size={Math.round(size * 0.46)} /></span>;
}

/** An answer's own picture (a face, a logo), when it has one. */
function Face({ src, size = 28 }: { src?: string | null; size?: number }) {
  // eslint-disable-next-line @next/next/no-img-element -- venue artwork from Polymarket's CDN.
  return src ? <img className="gd-q-face" src={src} alt="" width={size} height={size} loading="lazy" /> : null;
}

/** The answers on the question page's hero: a yes/no question as one split bar. */
function Answers({ t }: { t: Topic }) {
  const y = t.outcomes[0].chance ?? 0;
  return (
    <div className="gd-q-yn">
      <div className="hd"><b className="d">{pct(y)}</b><span>chance of yes</span></div>
      <div className="bar"><i style={{ width: `${Math.max(2, y * 100)}%` }} /></div>
    </div>
  );
}

/** One question on a category page. A yes or no question has its two buttons; a question with many
 *  answers has its likeliest three, each one tap from a bet on it. Anywhere else opens the question. */
function TopicCard({ t, now }: { t: Topic; now: number }) {
  const href = `/gameday/q/${encodeURIComponent(t.id)}`;
  const bet = (id: string, side: 'yes' | 'no') => `${href}?m=${encodeURIComponent(id)}&side=${side}`;
  const yn = isYesNo(t);
  const rows = inOrder(t.outcomes.slice(0, 3));
  const more = t.openCount - rows.length;
  const o = t.outcomes[0];
  return (
    <article className="gd-card gd-qc">
      <Link href={href} className="gd-qc-hit" aria-label={t.title} />
      <header className="gd-qc-top">
        <Thumb t={t} size={44} />
        <div className="tt"><h3>{t.title}</h3><p>{closes(t.closeTime, now)}</p></div>
      </header>
      {yn && (
        <div className="gd-qc-big">
          <div className="hd"><b className="d">{pct(o.chance)}</b><span>chance of yes</span></div>
          <div className="bar"><i style={{ width: `${Math.max(2, Math.round((o.chance ?? 0) * 100))}%` }} /></div>
        </div>
      )}
      {yn ? (
        <div className="gd-qc-yn">
          {o.buyYes != null ? <Link href={bet(o.marketId, 'yes')} className="yes"><span>Yes</span><b className="d">{odds(o.buyYes)}</b></Link> : <span className="yes off"><span>Yes</span><b className="none">No offers</b></span>}
          {o.buyNo != null ? <Link href={bet(o.marketId, 'no')} className="no"><span>No</span><b className="d">{odds(o.buyNo)}</b></Link> : <span className="no off"><span>No</span><b className="none">No offers</b></span>}
        </div>
      ) : (
        <ul className="gd-qc-rows">
          {rows.map((x) => {
            const inner = <><Face src={x.image} /><span className="l">{x.label}</span><b className="d">{pct(x.chance)}</b><span className="o"><small>Yes</small>{odds(x.buyYes)}</span></>;
            return <li key={x.marketId}>{x.buyYes != null ? <Link href={bet(x.marketId, 'yes')} className="r">{inner}</Link> : <span className="r off">{inner}</span>}</li>;
          })}
        </ul>
      )}
      <footer className="gd-qc-foot">
        <span>{compact(t.volumeUsd)} traded</span>
        {more > 0 && <span>{more} more {more === 1 ? 'answer' : 'answers'}</span>}
      </footer>
    </article>
  );
}


export function TopicsScreen({ cat }: { cat: string }) {
  const now = useNow(60_000);
  const { data, err } = useTopics(cat);
  const list = data?.category === cat ? data.topics : null;
  return (
    <main className="gd-main" id="top">
      {cat === 'crypto' && <RoundsCard />}
      {err && !list && <Updating />}
      {cat === 'crypto' && list && list.length > 0 && <div className="gd-sh gd-qhead"><div><span className="sub">Longer bets on where crypto goes</span><h2>Questions</h2></div></div>}
      {!list ? <SkCards n={6} /> : !list.length ? <p className="gd-empty">Nothing is open in {catLabel(cat).toLowerCase()} right now.</p> : (
        <section className="gd-qgrid" aria-label={`${catLabel(cat)} questions`}>
          {list.map((t) => <TopicCard key={t.id} t={t} now={now} />)}
        </section>
      )}
    </main>
  );
}

export function EsportsScreen() {
  const { board } = useGD();
  const now = useNow(30_000);
  const games = (board?.games ?? []).filter((g) => g.sport === 'Esports');
  const live = games.filter((g) => g.live).sort((a, b) => b.volumeUsd - a.volumeUsd);
  const later = games.filter((g) => !g.live).sort((a, b) => (a.beginAt ?? 0) - (b.beginAt ?? 0));
  const pick = makePicker();
  return (
    <main className="gd-main" id="top">
      {!board ? <SkTiles n={6} /> : !games.length ? <p className="gd-empty">No esports matches are open right now.</p> : (
        <>
          {live.length > 0 && (
            <section className="gd-sec" aria-labelledby="es-live">
              <div className="gd-sh"><div><span className="sub"><span className="gd-dot" />Watch and bet on the same screen</span><h2 id="es-live">Live now</h2></div></div>
              <div className="gd-tiles">{live.map((g) => <LiveTile key={g.id} g={g} s={board.scores[g.id]} now={now} p={pick(g)} />)}</div>
            </section>
          )}
          {later.length > 0 && (
            <section className="gd-sec" aria-labelledby="es-later">
              <div className="gd-sh"><div><span className="sub">Next up</span><h2 id="es-later">Coming up</h2></div></div>
              <div className="gd-tiles">{later.slice(0, 12).map((g) => <LaterTile key={g.id} g={g} now={now} p={pick(g)} />)}</div>
            </section>
          )}
        </>
      )}
    </main>
  );
}

/** One question: every answer with its yes and no odds, and the bet slip beside them. */
export function TopicScreen({ id }: { id: string }) {
  const now = useNow(60_000);
  const { data: v, err } = useTopic(id);
  const [pick, setPick] = useState<Pick | null>(null);
  const [all, setAll] = useState(false);
  // "Same bet" (or any link) arrives as ?m=<market>&side=yes|no[&from=<wallet>&px=<price>].
  const params = useSearchParams();
  const buyKey = params.get('m');
  const buySide = params.get('side');
  const [usedBuyKey, setUsedBuyKey] = useState<string | null>(null);
  if (buyKey && v && usedBuyKey !== buyKey) {
    setUsedBuyKey(buyKey);
    const m = v.markets.find((x) => x.id === buyKey);
    if (m && m.status === 'open') setPick({ kind: 'buy', m, isYes: buySide !== 'no' });
  }
  useLockScroll(!!pick);
  const tailed = tailFrom(params.get('from'), params.get('px'));
  const tail = tailed && pick?.kind === 'buy' && pick.m.id === buyKey && pick.isYes === (buySide !== 'no') ? tailed : null;
  if (err && !v && isGone(err)) return <main className="gd-main"><p className="gd-err">{err}</p><Link href="/gameday" className="gd-pill glass sm" style={{ justifySelf: 'start' }}>Back to the board</Link></main>;
  if (!v) return <main className="gd-main" style={{ gap: 28, paddingTop: 24 }}><SkPanel height={300} /><SkRows n={4} /></main>;
  const t = v.topic;
  const yn = isYesNo(t);
  const openMs = v.markets.filter((m) => m.status === 'open');
  // Levels of one thing read low to high; anything else likeliest first. Closed answers go last.
  const named = v.markets.map((m) => ({ m, label: tidyLabel(m.title || m.yesLabel) }));
  const openNamed = named.filter((x) => x.m.status === 'open');
  const ordered = inOrder(openNamed);
  const leveled = ordered.some((x, i) => x !== openNamed[i]);
  const list = [...ordered, ...named.filter((x) => x.m.status !== 'open')];
  const shown = all ? list : list.slice(0, 12);
  const rules = v.markets.find((m) => m.rules)?.rules ?? '';
  const picked = (m: Mkt, yes: boolean) => pick?.kind === 'buy' && pick.m.id === m.id && pick.isYes === yes;
  return (
    <main className="gd-main" style={{ gap: 28, paddingTop: 24 }}>
      <section className="gd-card gd-q-hero">
        <div className="gd-q-crumb">
          <Link href={`/gameday/c/${t.category}`} className="gd-pill glass sm"><CatIcon k={t.category} size={15} />{catLabel(t.category)}</Link>
          {t.live && <span className="gd-pill glass sm"><span className="gd-dot" />Live</span>}
        </div>
        <div className="gd-q-head">
          <Thumb t={t} size={88} />
          <div>
            <h1 className="d">{t.title}</h1>
            <div className="meta"><span>{compact(t.volumeUsd)} traded</span><span>{closes(t.closeTime, now)}</span><span>{yn ? 'Yes or no' : `${openMs.length} open answers`}</span></div>
          </div>
        </div>
        {yn ? <Answers t={t} /> : (
          <div className="gd-q-lead">
            {t.outcomes.slice(0, 3).map((o, i) => (
              <div key={o.marketId} className={i === 0 ? 'top' : ''}><span>{t.dated ? 'By' : i === 0 ? 'Favourite' : i === 1 ? 'Next' : 'Then'}</span><b>{o.image && <Face src={o.image} size={22} />}{o.label}</b><em className="d">{pct(o.chance)}</em></div>
            ))}
          </div>
        )}
      </section>
      <div className="gd-mcols">
        <div className="gd-mleft">
          <section className="gd-sec" aria-labelledby="ans-h">
            <div className="gd-sh"><div><span className="sub">{yn ? 'Pick a side' : t.dated ? 'Soonest first' : leveled ? 'Lowest first' : 'Likeliest first'}</span><h2 id="ans-h">{yn ? 'Yes or no' : 'Answers'}</h2></div></div>
            <div className="gd-card gd-list gd-qlist" style={{ padding: 0 }}>
              {shown.map(({ m, label: name }) => {
                const open = m.status === 'open';
                const label = yn ? t.title : name;
                return (
                  <div key={m.id} className="gd-mk">
                    <div className="t">
                      <span className="gd-q-pct d">{open ? pct(chanceOf(m.price)) : '-'}</span>
                      {!yn && <Face src={v.art?.[m.id]} size={36} />}
                      <span style={{ minWidth: 0 }}>
                        <b>{label}</b>
                        {!open && <span>{m.result ? `Settled: ${m.result}` : 'Closed, waiting for a result'}</span>}
                      </span>
                    </div>
                    <div style={{ display: 'flex', gap: 8 }}>
                      <button type="button" className="gd-px" aria-pressed={picked(m, true)} disabled={!open || m.price.buyYes == null} onClick={() => setPick({ kind: 'buy', m, isYes: true })}>
                        <small>Yes</small>{m.price.buyYes == null && open ? <b className="none">No offers</b> : <b><Roll text={odds(m.price.buyYes)} /></b>}
                      </button>
                      <button type="button" className="gd-px" aria-pressed={picked(m, false)} disabled={!open || m.price.buyNo == null} onClick={() => setPick({ kind: 'buy', m, isYes: false })}>
                        <small>No</small>{m.price.buyNo == null && open ? <b className="none">No offers</b> : <b><Roll text={odds(m.price.buyNo)} /></b>}
                      </button>
                    </div>
                  </div>
                );
              })}
              {list.length > 12 && <button type="button" className="gd-showall" onClick={() => setAll((a) => !a)}>{all ? 'Show fewer' : `Show all ${list.length}`}</button>}
            </div>
          </section>
          {rules && (
            <section className="gd-sec" aria-labelledby="rules-h">
              <div className="gd-sh"><div><span className="sub">Written by the market, before anyone bet</span><h2 id="rules-h">How it settles</h2></div></div>
              <details className="gd-card gd-rules">
                <summary>{rules.split('\n')[0].slice(0, 180)}{rules.length > 180 ? '…' : ''}</summary>
                <p>{rules}</p>
              </details>
            </section>
          )}
        </div>
        <aside className="gd-rail">
          {pick && <button type="button" className="gd-tk-scrim" aria-label="Close ticket" onClick={() => setPick(null)} />}
          <div className={`gd-tkwrap${pick ? '' : ' idle'}`}>
            {pick ? <Ticket pick={pick} g={{ id: t.id }} tail={tail} onClose={() => setPick(null)} /> : (
              <section className="gd-card gd-ticket">
                <div className="k">Bet slip</div>
                <h3 style={{ margin: 0 }}>Pick yes or no to see what it returns.</h3>
              </section>
            )}
          </div>
        </aside>
      </div>
    </main>
  );
}
