import type { Metadata } from 'next';
import Player from './Player';
import './demo.css';

export const metadata: Metadata = { title: 'Demo · Sesame', description: 'Watch Sesame in four minutes, then try it with pretend money.' };

const PROGRAM = '9kx41qBz6YGCNFrVMkLTEG5ge4Ea4wP2p6M2boauSrFq';
// From onchain/mainnet-proof.json: our own test run on Solana mainnet with real USDC.
const TX_ALLOWED = '2LifRyQfS62uWmuw9LVp64GpoEqkv563oxpAMyN3G47uuUhoWX4oqBWt2gLoDk5Gg1uXL1eXQuGGDtrJcgBFCQWh';
const TX_REFUSED = '42sduM8PYG8wRXbihbzB24NhGfUcCz3TvSkKRQFBgtxNbi39FHQMP3BMPbg8bTR43Gm7hdUhRqr7DJVFmKX2AE7c';

const Arrow = () => (
  <svg className="go" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M7 17 17 7" /><path d="M8 7h9v9" /></svg>
);

const SCREENS = [
  { src: '/demo/board.jpg', t: 'Tonight', d: 'Every live game on one screen, with the score.' },
  { src: '/demo/game.jpg', t: 'Pick a side', d: 'Tap a price. Your bet sits next to the match.' },
  { src: '/demo/feed.jpg', t: 'The feed', d: 'See what people bet. Copy one in a tap, or go live.' },
  { src: '/demo/agent.jpg', t: 'Your agent', d: 'It bets for you, inside limits you set.' },
];

// The demo link in the hackathon submission: the walkthrough video, what Sesame is, where the
// proof is, and one tap into demo mode (real games and odds, pretend money, no sign-in).
export default function Demo() {
  return (
    <main className="dm">
      <div className="dm-wrap">
        <header className="dm-top">
          <a className="dm-logo" href="/gameday">sesame</a>
          <nav className="dm-nav">
            <a className="l" href="/gameday/proof">Proof</a>
            <a className="l" href="https://github.com/shaibuafeez/mysesame" target="_blank" rel="noreferrer">Code</a>
            <a className="dm-cta" href="/gameday?demo=1">Try demo mode</a>
          </nav>
        </header>

        <section className="dm-hero">
          <span className="dm-eye"><i />Solana Perps and Prediction Markets hackathon</span>
          <h1>Watch the game.<br /><span>Bet with everyone else.</span></h1>
          <p>Game day for prediction markets. One live screen, the people you follow, and limits held on Solana.</p>
          <div className="dm-acts">
            <a className="dm-cta big" href="#watch">Watch the demo</a>
            <a className="dm-out" href="/gameday?demo=1">Try demo mode</a>
          </div>
        </section>

        <Player />

        <h2 className="dm-h2">Four screens.<br /><span>That is the whole app.</span></h2>
        <section className="dm-phones">
          {SCREENS.map((s) => (
            <div className="dm-phone" key={s.t}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <figure><img src={s.src} alt={s.t} loading="lazy" /></figure>
              <b>{s.t}</b>
              <p>{s.d}</p>
            </div>
          ))}
        </section>

        <h2 className="dm-h2">$5 goes through.<br /><span>$6 is refused.</span></h2>
        <section className="dm-proof">
          <a className="dm-tile w" href={`https://explorer.solana.com/tx/${TX_ALLOWED}`} target="_blank" rel="noreferrer">
            <Arrow />
            <div className="n">$5</div>
            <div className="s">Allowed</div>
            <div className="d">Inside the cap. See the transaction.</div>
          </a>
          <a className="dm-tile" href={`https://explorer.solana.com/tx/${TX_REFUSED}`} target="_blank" rel="noreferrer">
            <Arrow />
            <div className="n">$6</div>
            <div className="s">Refused</div>
            <div className="d">Over the $5 cap per bet. See the transaction.</div>
          </a>
        </section>
        <section className="dm-facts">
          <a href={`https://explorer.solana.com/address/${PROGRAM}`} target="_blank" rel="noreferrer"><span className="k">Limits program, closed 22 December</span><span className="v mono">{PROGRAM}</span></a>
          <a href="/gameday/proof"><span className="k">Every step of our test run</span><span className="v">mysesame.app/gameday/proof</span></a>
          <div><span className="k">Markets</span><span className="v">World and Phoenix</span></div>
          <a href="https://github.com/shaibuafeez/mysesame" target="_blank" rel="noreferrer"><span className="k">Code</span><span className="v">github.com/shaibuafeez/mysesame</span></a>
        </section>

        <section className="dm-end">
          <h2>Try it yourself.</h2>
          <p>Real games and odds. Pretend money. No sign-in.</p>
          <a className="dm-cta big" href="/gameday?demo=1">Try demo mode</a>
        </section>

        <p className="dm-foot">18+ only. Not available in the US, South Korea and a few other countries. Bet only what you can afford to lose.</p>
      </div>
    </main>
  );
}
