import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { ImageResponse } from 'next/og';
import { cardView } from '@/lib/x/cards';

// The card itself: the picture X shows under the post. A ticket with the two teams, the side the
// card backs, the odds right now, and how to bet.
export const alt = 'A bet card on Sesame';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';
export const dynamic = 'force-dynamic';

const BG = '#0A0909', WHITE = '#FFFFFF', PAPER = '#F4F5F2', INK = '#0A0909', DIM = '#8E8B85', GREY = '#5E5B56', RED = '#E31837';
const font = (f: string) => readFile(path.join(process.cwd(), 'app/x', f));

/** A badge the picture can load, or nothing: a broken picture would break the whole card. */
async function badge(url: string | null | undefined): Promise<string | null> {
  if (!url || !/^https:\/\//.test(url)) return null;
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(2500) });
    const type = r.headers.get('content-type') ?? '';
    if (!r.ok || !/^image\/(png|jpeg|gif)/.test(type)) return null;
    const b = Buffer.from(await r.arrayBuffer());
    return b.length < 400_000 ? `data:${type.split(';')[0]};base64,${b.toString('base64')}` : null;
  } catch { return null; }
}

/** The Sesame door, with its red stripe. */
const Door = ({ h, color }: { h: number; color: string }) => (
  <svg width={(h * 36) / 55} height={h} viewBox="14 5 36 55">
    <defs><clipPath id="arch"><path d="M15 59V23A17 17 0 0 1 49 23V59Z" /></clipPath></defs>
    <g clipPath="url(#arch)"><rect x="0" y="0" width="64" height="64" fill={RED} /><path d="M0 0H34.8L35.6 64H0Z" fill={color} /><path d="M43.6 0H69V64H46.4Z" fill={color} /></g>
  </svg>
);

export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  const v = await cardView((await params).id);
  const c = v?.card;
  const [bold, medium, l, r] = await Promise.all([font('geist-700.ttf'), font('geist-500.ttf'), badge(v?.left?.logo), badge(v?.right?.logo)]);
  const fonts = [{ name: 'Card', data: bold, weight: 700 as const }, { name: 'Card', data: medium, weight: 500 as const }];
  if (!c || !v) {
    return new ImageResponse(<div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 22, background: BG, color: PAPER, fontFamily: 'Card', fontSize: 104, fontWeight: 700, letterSpacing: -5 }}><Door h={120} color={PAPER} />sesame</div>, { ...size, fonts });
  }
  const crest = (name: string, logo: string | null, d: number, pull = 0) => (
    <div style={{ width: d, height: d, marginLeft: -pull, borderRadius: d / 2, background: WHITE, display: 'flex', alignItems: 'center', justifyContent: 'center', border: '2px solid #E4E0D8' }}>
      {logo ? <img src={logo} width={d * 0.76} height={d * 0.76} style={{ objectFit: 'contain' }} alt="" /> : <span style={{ color: INK, fontSize: d * 0.42, fontWeight: 700 }}>{name[0]}</span>}
    </div>
  );
  const pickLogo = v.left?.name === c.pick ? l : v.right?.name === c.pick ? r : null;
  const otherSide = v.left?.name === c.pick ? v.right : v.left;
  const otherLogo = v.left?.name === c.pick ? r : l;
  // One line, always: the name is sized to the room it has (528 px; a Geist bold letter is near 0.5 of its size at this tracking).
  // The picture is kept by X after it is first fetched, so it says when its odds were read.
  const now = new Date();
  const stamp = `${String(now.getUTCHours()).padStart(2, '0')}:${String(now.getUTCMinutes()).padStart(2, '0')} UTC, ${now.getUTCDate()} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][now.getUTCMonth()]}`;
  const big = Math.max(60, Math.min(168, Math.floor(528 / (c.pick.length * 0.53))));
  // The side the card backs is the big white figure; the other side sits back in grey.
  const side = (word: string, odds: string | null, say: string, strong: boolean) => (
    <div style={{ display: 'flex', flexDirection: 'column' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 30, fontWeight: 500, color: DIM }}>{strong && <div style={{ width: 12, height: 12, borderRadius: 6, background: RED }} />}{word}</div>
        <div style={{ display: 'flex', fontSize: 24, fontWeight: 700, padding: '8px 18px', borderRadius: 999, background: strong ? WHITE : BG, color: strong ? INK : WHITE, border: `2px solid ${strong ? WHITE : '#3A3936'}` }}>{say}</div>
      </div>
      <div style={{ display: 'flex', marginTop: 4, fontSize: odds ? (strong ? 176 : 112) : 56, fontWeight: 700, letterSpacing: odds ? (strong ? -12 : -7) : -2, lineHeight: 0.95, color: strong ? WHITE : DIM }}>{odds ?? 'No offers'}</div>
    </div>
  );
  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', background: BG, fontFamily: 'Card' }}>
        <div style={{ width: 640, height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', padding: '48px 56px', background: WHITE, color: INK }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            <Door h={54} color={INK} />
            <span style={{ fontSize: 44, fontWeight: 700, letterSpacing: -2.2 }}>sesame</span>
            {v.live && <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginLeft: 12, fontSize: 22, fontWeight: 500, padding: '6px 16px', borderRadius: 999, background: INK, color: WHITE }}><div style={{ width: 10, height: 10, borderRadius: 5, background: RED }} />Live</div>}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
              <div style={{ display: 'flex', alignItems: 'center' }}>
                {crest(c.pick, pickLogo, 124)}
                {otherSide && crest(otherSide.name, otherLogo, 124, 26)}
              </div>
              <div style={{ display: 'flex', flex: 1, fontSize: 24, fontWeight: 500, color: GREY, lineHeight: 1.25 }}>{[v.league, c.gameTitle].filter(Boolean).join(' · ')}</div>
            </div>
            <div style={{ display: 'flex', marginTop: 14, fontSize: big, fontWeight: 700, letterSpacing: -big * 0.065, lineHeight: 0.92, whiteSpace: 'nowrap' }}>{c.pick}</div>
            <div style={{ display: 'flex', fontSize: Math.max(56, big * 0.5), fontWeight: 500, letterSpacing: -3, lineHeight: 1.05, color: '#A6A39C' }}>to win?</div>
          </div>
          <div style={{ display: 'flex', fontSize: 22, fontWeight: 500, color: GREY }}>{c.practice ? 'Practice money. No real money. Odds move.' : 'Your bet, your own limit. Odds move.'}</div>
        </div>
        <div style={{ flex: 1, height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 34, padding: '52px 56px', color: WHITE }}>
          {side('Yes', v.odds, 'Comment “yes $5”', true)}
          {c.other && <div style={{ display: 'flex', height: 2, background: '#2B2A28' }} />}
          {c.other && side('No', v.otherOdds, 'Comment “no $5”', false)}
          {v.odds && <div style={{ display: 'flex', fontSize: 22, fontWeight: 500, color: GREY, marginTop: -8 }}>{`Odds at ${stamp}. Your bet uses the live price.`}</div>}
        </div>
      </div>
    ),
    { ...size, fonts },
  );
}
