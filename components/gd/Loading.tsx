'use client';

// While a section loads: Sesame's door easing ajar and shut, the vermilion light widening as it
// opens ("open sesame"), over soft shimmering outlines of the cards about to arrive, so nothing
// jumps when the data lands.

import { SesameMark } from './Mark';

/** The door mark, opening and closing. Used where a whole section is waiting. */
export function DoorLoader({ size = 54 }: { size?: number }) {
  return (
    <span className="gd-doorload" role="status" aria-label="Loading">
      <span className="glow" aria-hidden />
      <SesameMark size={size} className="gd-door-anim" />
    </span>
  );
}

/** The big game card, waiting. */
export function SkHero({ board }: { board?: boolean }) {
  return <div className={`gd-photo ${board ? 'gd-board' : 'main'} gd-skblock`} aria-busy="true"><DoorLoader size={64} /></div>;
}

/** A panel (a question's header, a summary), waiting. */
export function SkPanel({ height = 240 }: { height?: number }) {
  return <div className="gd-card gd-skblock" style={{ minHeight: height }} aria-busy="true"><DoorLoader /></div>;
}

/** Photo tiles, waiting. */
export function SkTiles({ n = 3 }: { n?: number }) {
  return (
    <div className="gd-tiles" aria-busy="true" aria-label="Loading">
      {Array.from({ length: n }, (_, i) => (
        <div key={i} className="gd-sktile">
          <span className="gd-sk chip" /><span className="gd-sk chip r" />
          <div className="sheet"><span className="gd-sk" style={{ height: 18, width: '62%' }} /><span className="gd-sk" style={{ height: 18, width: '48%' }} /><span className="gd-sk" style={{ height: 8 }} /></div>
        </div>
      ))}
    </div>
  );
}

/** List rows (live games, activity), waiting. */
export function SkRows({ n = 4 }: { n?: number }) {
  return (
    <div className="gd-card gd-list" aria-busy="true" aria-label="Loading">
      {Array.from({ length: n }, (_, i) => (
        <div key={i} className="gd-skrow">
          <span className="gd-sk" style={{ width: 56, height: 56, borderRadius: 16 }} />
          <span className="lines"><span className="gd-sk" style={{ height: 11, width: 90 }} /><span className="gd-sk" style={{ height: 15, width: '55%' }} /><span className="gd-sk" style={{ height: 15, width: '42%' }} /></span>
          <span className="gd-sk" style={{ height: 8, width: 160 }} />
        </div>
      ))}
    </div>
  );
}

/** Question cards, waiting. */
export function SkCards({ n = 6 }: { n?: number }) {
  return (
    <section className="gd-qgrid" aria-busy="true" aria-label="Loading">
      {Array.from({ length: n }, (_, i) => (
        <div key={i} className={`gd-card gd-qcard${i < 2 ? ' big' : ''}`}>
          <div className="gd-q-top"><span className="gd-sk" style={{ width: i < 2 ? 64 : 48, height: i < 2 ? 64 : 48, borderRadius: 14, flex: 'none' }} /><span style={{ display: 'grid', gap: 8, flex: 1 }}><span className="gd-sk" style={{ height: 16 }} /><span className="gd-sk" style={{ height: 16, width: '60%' }} /></span></div>
          <div style={{ display: 'grid', gap: 12, alignContent: 'start' }}>{[0, 1, 2].map((k) => <span key={k} className="gd-sk" style={{ height: 12, width: `${86 - k * 14}%` }} />)}</div>
          <div className="gd-q-foot"><span className="gd-sk" style={{ height: 10, width: 70 }} /><span className="gd-sk" style={{ height: 10, width: 60 }} /></div>
        </div>
      ))}
    </section>
  );
}

/** Bet cards on a book, waiting. */
export function SkBets({ n = 2 }: { n?: number }) {
  return (
    <div className="gd-bets" aria-busy="true" aria-label="Loading">
      {Array.from({ length: n }, (_, i) => (
        <div key={i} className="gd-card gd-bet">
          <span className="top"><span className="gd-sk" style={{ width: 52, height: 30, borderRadius: 15 }} /><span className="who"><span className="gd-sk" style={{ height: 15, width: '70%' }} /><span className="gd-sk" style={{ height: 11, width: '40%' }} /></span></span>
          <span className="gd-sk" style={{ height: 42, borderRadius: 14 }} />
          <span className="gd-sk" style={{ height: 34 }} />
        </div>
      ))}
    </div>
  );
}

/** In place of an error while data is on its way: the venue was busy or slow, and the screen is
 *  already retrying. Raw error text never reaches a screen. */
export function Updating() {
  return <span className="gd-updating" role="status"><i className="gd-spin" aria-hidden />Updating</span>;
}

/** Errors that mean the thing is gone (a finished or unknown market), which are worth saying. */
export const isGone = (err: string | null) => !!err && /not a game|not found|no longer|does not exist/i.test(err);
