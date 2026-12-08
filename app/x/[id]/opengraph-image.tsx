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

const INK = '#121110', PAPER = '#F5F3EF', CARD = '#FFFFFF', DIM = '#6B655C', LINE = '#E4E0D8', YES = '#1F8A57', NO = '#B8442B';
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

export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  const v = await cardView((await params).id);
  const c = v?.card;
  const [bold, medium, l, r] = await Promise.all([font('card-bold.ttf'), font('card-medium.ttf'), badge(v?.left?.logo), badge(v?.right?.logo)]);
  const fonts = [{ name: 'Card', data: bold, weight: 800 as const }, { name: 'Card', data: medium, weight: 500 as const }];
  const team = (name: string, logo: string | null, on: boolean) => (
    <div style={{ display: 'flex', alignItems: 'center', gap: 16, opacity: on ? 1 : 0.5 }}>
      {logo ? <img src={logo} width={64} height={64} style={{ objectFit: 'contain' }} alt="" />
        : <div style={{ width: 64, height: 64, borderRadius: 32, background: LINE, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 28, fontWeight: 800 }}>{name[0]}</div>}
      <span style={{ fontSize: 34, fontWeight: on ? 800 : 500 }}>{name}</span>
    </div>
  );
  const box = (word: string, odds: string, color: string, say: string) => (
    <div style={{ display: 'flex', flexDirection: 'column', width: 300, padding: '22px 26px', borderRadius: 26, background: color, color: '#FFFFFF' }}>
      <span style={{ fontSize: 26, fontWeight: 800, opacity: 0.85 }}>{word}</span>
      <span style={{ fontSize: 84, fontWeight: 800, letterSpacing: -3, lineHeight: 1 }}>{odds}</span>
      <span style={{ fontSize: 24, fontWeight: 500, marginTop: 8 }}>{say}</span>
    </div>
  );
  if (!c || !v) {
    return new ImageResponse(<div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', background: PAPER, color: INK, fontFamily: 'Card', fontSize: 96, fontWeight: 800 }}>sesame</div>, { ...size, fonts });
  }
  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', padding: 44, background: PAPER, color: INK, fontFamily: 'Card' }}>
        <div style={{ flex: 1, display: 'flex', borderRadius: 40, background: CARD, border: `2px solid ${LINE}`, overflow: 'hidden' }}>
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', padding: '40px 44px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
              <svg width="30" height="46" viewBox="14 5 36 55">
                <defs><clipPath id="arch"><path d="M15 59V23A17 17 0 0 1 49 23V59Z" /></clipPath></defs>
                <g clipPath="url(#arch)"><path d="M0 0H34.8L35.6 64H0Z" fill={INK} /><path d="M38.6 0H64V64H41.4Z" fill={INK} /></g>
              </svg>
              <span style={{ fontSize: 34, fontWeight: 800, letterSpacing: -1 }}>sesame</span>
              <span style={{ fontSize: 24, fontWeight: 500, color: DIM, marginLeft: 10 }}>{v.league}{v.live ? ' · Live' : ''}</span>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <span style={{ fontSize: 28, fontWeight: 500, color: DIM }}>Who wins?</span>
              <span style={{ fontSize: c.pick.length > 14 ? 76 : 100, fontWeight: 800, letterSpacing: -3.5, lineHeight: 1 }}>{c.pick}</span>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              {v.left && team(v.left.name, l, v.left.name === c.pick)}
              {v.right && team(v.right.name, r, v.right.name === c.pick)}
            </div>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 18, padding: '40px 40px 40px 0' }}>
            {box('Yes', v.odds ?? 'No offers', YES, 'Comment “yes $5”')}
            {c.other && box('No', v.otherOdds ?? 'No offers', NO, 'Comment “no $5”')}
            <span style={{ width: 300, fontSize: 21, fontWeight: 500, color: DIM, lineHeight: 1.3 }}>Your bet, your own limit. Odds move.</span>
          </div>
        </div>
      </div>
    ),
    { ...size, fonts },
  );
}
