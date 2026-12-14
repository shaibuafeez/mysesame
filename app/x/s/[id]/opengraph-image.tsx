import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { ImageResponse } from 'next/og';
import { slipView } from '@/lib/x/cards';

// A slip: the picture under Sesame's reply on X. One person's bet, with their X name on it: the
// side, the stake, the odds it waits for and what that would pay. Same white and black as a card.
export const alt = 'A bet slip on Sesame';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';
export const dynamic = 'force-dynamic';

const BG = '#0A0909', WHITE = '#FFFFFF', PAPER = '#F4F5F2', INK = '#0A0909', DIM = '#8E8B85', GREY = '#5E5B56', RED = '#E31837';
const font = (f: string) => readFile(path.join(process.cwd(), 'app/x', f));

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

const Door = ({ h, color }: { h: number; color: string }) => (
  <svg width={(h * 36) / 55} height={h} viewBox="14 5 36 55">
    <defs><clipPath id="arch"><path d="M15 59V23A17 17 0 0 1 49 23V59Z" /></clipPath></defs>
    <g clipPath="url(#arch)"><rect x="0" y="0" width="64" height="64" fill={RED} /><path d="M0 0H34.8L35.6 64H0Z" fill={color} /><path d="M43.6 0H69V64H46.4Z" fill={color} /></g>
  </svg>
);

export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  const v = await slipView((await params).id);
  const [bold, medium, logo, face] = await Promise.all([font('geist-700.ttf'), font('geist-500.ttf'), badge(v?.logo), badge(v?.slip.avatar)]);
  const fonts = [{ name: 'Card', data: bold, weight: 700 as const }, { name: 'Card', data: medium, weight: 500 as const }];
  if (!v) {
    return new ImageResponse(<div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 22, background: BG, color: PAPER, fontFamily: 'Card', fontSize: 104, fontWeight: 700, letterSpacing: -5 }}><Door h={120} color={PAPER} />sesame</div>, { ...size, fonts });
  }
  const s = v.slip;
  const who = s.practice ? (s.handle ? `@${s.handle}’s practice bet` : 'Your practice bet') : s.handle ? `@${s.handle}’s bet` : 'Your bet';
  const big = Math.max(60, Math.min(168, Math.floor(528 / (s.pick.length * 0.53))));
  const stake = `$${Number.isInteger(s.amount) ? s.amount : s.amount.toFixed(2)}`;
  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', background: BG, fontFamily: 'Card' }}>
        <div style={{ width: 640, height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', padding: '48px 56px', background: WHITE, color: INK }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
              {face && <img src={face} width={64} height={64} style={{ borderRadius: 32, objectFit: 'cover' }} alt="" />}
              <div style={{ display: 'flex', fontSize: Math.max(20, Math.min(40, Math.floor((face ? 292 : 372) / (who.length * 0.54)))), fontWeight: 700, letterSpacing: -1, whiteSpace: 'nowrap' }}>{who}</div>
            </div>
            <div style={{ width: 132, height: 132, borderRadius: 66, background: WHITE, display: 'flex', alignItems: 'center', justifyContent: 'center', border: '2px solid #E4E0D8' }}>
              {logo ? <img src={logo} width={100} height={100} style={{ objectFit: 'contain' }} alt="" /> : <span style={{ fontSize: 56, fontWeight: 700 }}>{s.pick[0]}</span>}
            </div>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            <div style={{ display: 'flex', fontSize: big, fontWeight: 700, letterSpacing: -big * 0.065, lineHeight: 0.92, whiteSpace: 'nowrap' }}>{s.pick}</div>
            <div style={{ display: 'flex', fontSize: Math.max(56, big * 0.5), fontWeight: 500, letterSpacing: -3, lineHeight: 1.05, color: '#A6A39C' }}>{s.behind ? 'if they go behind' : 'to win'}</div>
          </div>
          <div style={{ display: 'flex', fontSize: 22, fontWeight: 500, color: GREY }}>{[v.league, s.gameTitle].filter(Boolean).join(' · ')}</div>
        </div>
        <div style={{ flex: 1, height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', padding: '48px 56px', color: WHITE }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}><Door h={46} color={WHITE} /><span style={{ fontSize: 38, fontWeight: 700, letterSpacing: -1.9 }}>sesame</span></div>
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 30, fontWeight: 500, color: DIM }}><div style={{ width: 12, height: 12, borderRadius: 6, background: RED }} />{v.pays ? (s.practice ? `${stake} of practice money at ${s.odds}` : `${stake} at ${s.odds} or better`) : `${stake} stake`}</div>
            <div style={{ display: 'flex', marginTop: 6, fontSize: v.pays ? (v.pays.length > 6 ? 120 : 148) : 148, fontWeight: 700, letterSpacing: -9, lineHeight: 0.95 }}>{v.pays ?? stake}</div>
            <div style={{ display: 'flex', marginTop: 8, fontSize: 30, fontWeight: 500, color: DIM }}>{v.pays ? `back at ${s.odds}, if they win` : 'placed once, if they go behind'}</div>
          </div>
          <div style={{ display: 'flex', fontSize: 22, fontWeight: 500, color: '#6E6B66' }}>{s.practice ? `Practice money, not real money. $${s.left ?? 0} left.` : `Inside a $${s.daily} a day limit. Odds move.`}</div>
        </div>
      </div>
    ),
    { ...size, fonts },
  );
}
