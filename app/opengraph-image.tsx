import { ImageResponse } from 'next/og';

// The picture a link to Sesame shows on X, iMessage, WhatsApp or Slack.
export const alt = 'Sesame: bet on live sports';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export default function Image() {
  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', padding: 76, background: '#000000', color: '#FFFFFF' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 22 }}>
          <svg width="65" height="100" viewBox="14 5 36 55">
            <defs><clipPath id="arch"><path d="M15 59V23A17 17 0 0 1 49 23V59Z" /></clipPath></defs>
            <g clipPath="url(#arch)">
              <path d="M30 0H50V64H30Z" fill="#E8461F" />
              <path d="M0 0H34.8L35.6 64H0Z" fill="#F5F3EF" />
              <path d="M38.6 0H64V64H41.4Z" fill="#F5F3EF" />
            </g>
          </svg>
          <span style={{ fontSize: 66, fontWeight: 800, letterSpacing: -2 }}>sesame</span>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          <span style={{ fontSize: 88, fontWeight: 800, letterSpacing: -3, lineHeight: 1 }}>Bet on live sports.</span>
          <span style={{ fontSize: 34, color: '#A3A3A3' }}>Live games, real odds. Sign in with email, Google or Apple.</span>
        </div>
      </div>
    ),
    size,
  );
}
