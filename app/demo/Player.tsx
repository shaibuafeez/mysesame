'use client';
import { useState } from 'react';

const ID = '7iibXYnNpiM';

/** The demo video: one big target to start it, and a button that starts it again from the top. */
export default function Player() {
  // 0 = poster. Each replay bumps the number, which remounts the frame so it starts from 0:00.
  const [run, setRun] = useState(0);
  return (
    <div className="dm-video" id="watch">
      <div className="dm-glow" aria-hidden="true" />
      <div className="dm-frame">
        {run === 0 ? (
          <button type="button" className="dm-poster" onClick={() => setRun(1)} aria-label="Play the demo video">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/demo/poster.jpg" alt="" />
            <span className="dm-play">
              <svg width="34" height="34" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.2v13.6a.8.8 0 0 0 1.2.7l11-6.8a.8.8 0 0 0 0-1.4l-11-6.8A.8.8 0 0 0 8 5.2z" fill="currentColor" /></svg>
            </span>
            <span className="dm-tag"><b>Watch the demo</b><i>4 min</i></span>
          </button>
        ) : (
          <iframe
            key={run}
            src={`https://www.youtube-nocookie.com/embed/${ID}?autoplay=1&rel=0&playsinline=1`}
            title="Sesame demo"
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
            allowFullScreen
          />
        )}
      </div>
      <div className="dm-bar">
        <button type="button" className="dm-ghost" onClick={() => setRun((n) => n + 1)}>
          {run === 0 ? (
            <svg width="15" height="15" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.2v13.6a.8.8 0 0 0 1.2.7l11-6.8a.8.8 0 0 0 0-1.4l-11-6.8A.8.8 0 0 0 8 5.2z" fill="currentColor" /></svg>
          ) : (
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7" /><path d="M3 4v5h5" /></svg>
          )}
          {run === 0 ? 'Play' : 'Play again'}
        </button>
        <a className="dm-ghost" href={`https://youtu.be/${ID}`} target="_blank" rel="noreferrer">Open on YouTube</a>
      </div>
    </div>
  );
}
