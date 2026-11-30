'use client';

// "On your games": for each game the person holds a side in or follows, the main line of the
// markets they do not hold yet (spread, total, both teams to score...), each side one tap from a
// filled-in ticket on that game. Then the next games their teams play. Information, not advice:
// nothing here ranks a side, and nothing is shown for a game the person has not chosen.

import Link from 'next/link';
import { cents, typeLabel, useForYou, useSuggested } from '@/lib/gd/client';
import type { ForYouGame, Game, Line, Mkt, Score } from '@/lib/gd/types';
import { useGD } from './GD';
import { countdown, leadOf, Logo, Row, statusOf } from './parts';
import { Updating } from './Loading';

/** What a button says. A market that is one side of a pair ("Steelers +5.5", "O 32.5", or a
 *  three-way market whose YES label is just "Yes") is named by its own side; a single market with
 *  its own YES and NO ("Both teams to score") keeps Yes and No. "O 32.5" reads "Over 32.5". */
function sideText(m: Mkt, yes: boolean, paired: boolean): string {
  const plainYes = /^yes$/i.test(m.yesLabel);
  // A single market about one team or the draw ("Getafe CF" at half-time): name the side.
  const aboutSide = !paired && plainYes && (!!m.team || /^draw$/i.test(m.title));
  const raw = aboutSide ? (yes ? m.title : /^draw$/i.test(m.title) ? 'No draw' : `Not ${m.title}`)
    : !yes ? (m.noLabel || 'No')
      : paired && plainYes ? m.title
        : (m.yesLabel || m.title);
  return raw.replace(/^O\s+(?=\d)/, 'Over ').replace(/^U\s+(?=\d)/, 'Under ');
}

const href = (g: Game, m: Mkt, yes: boolean) => `/gameday/${encodeURIComponent(g.id)}?m=${encodeURIComponent(m.id)}&side=${yes ? 'yes' : 'no'}`;

/** "Steelers vs. Eagles" → "Steelers v Eagles": the venue's own short title, which uses the names a
 *  fan says (no city for US teams). */
const gameName = (g: Game) => g.title.replace(/^[^:]{2,40}:\s+/, '').replace(/\s*\(BO\d+\)(\s+-\s+.*)?$/i, '').replace(/\s*\([^)]*\)\s*$/, '').replace(/\s+vs\.?\s+/i, ' v ');

function Price({ g, m, yes, paired }: { g: Game; m: Mkt; yes: boolean; paired: boolean }) {
  const p = yes ? m.price.buyYes : m.price.buyNo;
  const text = sideText(m, yes, paired);
  // 99¢ and up means nobody is offering that side this second: say so instead of quoting it.
  if (p == null || p >= 0.985) return <span className="gd-fyp off"><span>{text}</span><small>No price</small></span>;
  return (
    <Link href={href(g, m, yes)} className="gd-fyp" aria-label={`${text}, ${cents(p)} a share. Opens the order ticket.`}>
      <span>{text}</span><b className="d">{cents(p)}</b>
    </Link>
  );
}

function LineRow({ g, l }: { g: Game; l: Line }) {
  return (
    <div className="gd-fyl">
      <span className="k">{typeLabel(l.a.type)}</span>
      <div className="two">
        {l.b ? <><Price g={g} m={l.a} yes paired /><Price g={g} m={l.b} yes paired /></>
          : <><Price g={g} m={l.a} yes paired={false} /><Price g={g} m={l.a} yes={false} paired={false} /></>}
      </div>
    </div>
  );
}

function Card({ x, now, theirs }: { x: ForYouGame; now: number; theirs: boolean }) {
  const g = x.game;
  const s: Score | undefined = x.score ?? undefined;
  const st = statusOf(g, s, now);
  const cd = st.live ? '' : countdown(g.beginAt, now);
  const [l, r] = leadOf(s);
  return (
    <article className="gd-card gd-fyc">
      <Link href={`/gameday/${encodeURIComponent(g.id)}`} className="gd-fyc-h">
        <span className="lg"><Logo t={g.left} size={34} /><Logo t={g.right} size={34} /></span>
        <span className="nm">
          <b>{gameName(g)}</b>
          <span className="st">{st.live && <span className="gd-dot" />}{st.text}{cd && ` · ${cd}`} · {g.leagueName}</span>
        </span>
        {s?.left != null && <span className="sc d"><span className={r ? 'trail' : ''}>{s.left}</span><i>:</i><span className={l ? 'trail' : ''}>{s.right}</span></span>}
      </Link>
      <span className={`gd-fyc-why${x.reason === 'held' ? ' held' : ''}`}>{x.reason === 'held' ? (theirs ? 'They have a bet here' : 'You have a bet here') : 'You follow this game'}</span>
      {x.lines.length ? x.lines.map((ln) => <LineRow key={ln.a.id} g={g} l={ln} />)
        : <p className="gd-fyc-none">Nothing else on this game has a price right now. Bets on the winner are on the game page.</p>}
      <Link href={`/gameday/${encodeURIComponent(g.id)}`} className="gd-fyc-all">
        <span>All {x.marketCount} markets on this game</span>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden><path d="M9 6l6 6-6 6" /></svg>
      </Link>
    </article>
  );
}

function Skeleton() {
  return (
    <article className="gd-card gd-fyc" aria-hidden>
      <div className="gd-fyc-h"><span className="gd-sk" style={{ width: 62, height: 34 }} /><span className="nm"><span className="gd-sk" style={{ width: 150, height: 16 }} /><span className="gd-sk" style={{ width: 96, height: 12 }} /></span></div>
      {[0, 1].map((i) => <div key={i} className="gd-fyl"><span className="gd-sk" style={{ width: 60, height: 11 }} /><div className="two"><span className="gd-sk" style={{ height: 50 }} /><span className="gd-sk" style={{ height: 50 }} /></div></div>)}
    </article>
  );
}

export default function ForYouSection({ heldGames, ownMarkets, now }: { heldGames: string[]; ownMarkets: string[]; starters?: Game[]; now: number }) {
  const { follows, owner, watching, own } = useGD();
  // Someone else's book (?watch=): their bets, in their words.
  const theirs = !!watching && !own;
  const followed = [...follows];
  const { data, err } = useForYou(heldGames, followed, ownMarkets);
  const { data: sug } = useSuggested(owner);
  const sugGames = (sug?.games ?? []).filter((g) => !heldGames.includes(g.id) && !follows.has(g.id));
  const any = heldGames.length > 0 || followed.length > 0;
  const games = data?.games ?? [];
  if (!any) return null;
  return (
    <section className="gd-sec" id="yours" aria-labelledby="fy-h">
      <div className="gd-sh">
        <div><h2 id="fy-h">{theirs ? 'On their games' : 'On your games'}</h2></div>
      </div>
      {err && !data ? <Updating />
          : (
            <>
              <div className="gd-fy">{!data ? [0, 1, 2].map((i) => <Skeleton key={i} />) : games.map((x) => <Card key={x.game.id} x={x} now={now} theirs={theirs} />)}</div>
              {data && !games.length && <p className="gd-empty">Those games have no open markets right now.</p>}
              {data && data.next.length > 0 && (
                <div className="gd-card gd-list">
                  <div className="gd-fy-next"><span className="k">Your teams play next</span></div>
                  {data.next.map((g) => <Row key={g.id} g={g} now={now} />)}
                </div>
              )}
            </>
          )}
      {sugGames.length > 0 && (
        <div className="gd-card gd-list">
          <div className="gd-fy-next">
            <span className="k">{sug?.source === 'jupiter' ? 'Suggested by Jupiter from your bets' : `More from ${sug?.leagues.slice(0, 2).join(' and ') || 'your leagues'}`}</span>
          </div>
          {sugGames.map((g) => <Row key={g.id} g={g} now={now} />)}
        </div>
      )}
    </section>
  );
}
