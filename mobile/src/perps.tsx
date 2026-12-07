// Perps on the phone: Phoenix's live market (price, chart, order book) from the same server routes the website
// uses, and the two trays, built like Yosuku's phone app: the ticket (side, amount, leverage slider, what a 5% move
// does, where it closes at a loss, slide to confirm, a receipt) and the close tray (25%, 50% or all, what you get
// back, slide to close). Until sign-in arrives the trays trade practice money at the live price; nothing here
// reaches Phoenix or a wallet.

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Svg, { Circle, Defs, G, Line, LinearGradient, Path, Stop, Text as SvgText } from 'react-native-svg';
import { usePoll } from './api';
import { money, signed, units } from './format';
import { Sk } from './loading';
import { liqPrice, tradeValue, usePractice } from './practice';
import { SlideToConfirm } from './slide';
import { Slider } from './slider';
import { F, useTheme } from './theme';
import { Icon, Pill, tap, Txt } from './ui';

export const SYMS = ['SOL', 'BTC', 'ETH'] as const;
export type Sym = (typeof SYMS)[number];
export type Range = '15M' | '1H' | '1D' | '1W';
export const RANGES: Range[] = ['15M', '1H', '1D', '1W'];
export const RANGE_WORDS: Record<Range, string> = { '15M': 'past 15 minutes', '1H': 'past hour', '1D': 'past day', '1W': 'past week' };
export const COIN_NAME: Record<Sym, string> = { SOL: 'Solana', BTC: 'Bitcoin', ETH: 'Ethereum' };

export interface Market { sym: Sym; price: number; oracle: number | null; fundingAnnual: number | null; openInterest: number | null; maxLeverage: number; takerFee: number }
export interface Book { sym: Sym; bids: [number, number][]; asks: [number, number][]; mid: number | null; at: number }

export const useMarkets = () => usePoll<{ markets: Market[] }>('/api/phoenix/markets', 3_000);
export const useBook = (sym: Sym | null) => usePoll<Book>(sym ? `/api/phoenix/book?sym=${sym}` : null, 2_000);
export const useChart = (sym: Sym, range: Range) =>
  usePoll<{ points: [number, number][] }>(`/api/phoenix/chart?sym=${sym}&range=${range}`, range === '15M' || range === '1H' ? 20_000 : 60_000);

/** A coin price the way traders read it: BTC in whole dollars, the rest to the cent. */
export const usd = (n: number | null | undefined) => (n == null ? '-' : money(n, n >= 1000 ? 0 : 2));
const plain = (n: number) => (n >= 1000 ? n.toLocaleString('en-US', { maximumFractionDigits: 0 }) : n.toFixed(2));
export const feeText = (f: number) => `${(f * 100).toFixed(3)}%`;
/** The move the ticket's "if it rises" line talks about. */
const MOVE = 0.05;
/** Amount shortcuts: each tap adds, the amount stays editable. */
const ADDS = [1, 5, 10, 25];
const addAmount = (cur: number, add: number) => Math.min(1000, Math.round(((Number.isFinite(cur) ? Math.max(0, cur) : 0) + add) * 100) / 100);
/** A soft box inside a tray, readable on the tray's card in light and dark. */
const boxBg = (dark: boolean, soft: string) => (dark ? 'rgba(255,255,255,0.06)' : soft);

/** The coins' own marks, the same as on the website. */
export function CoinMark({ sym, size = 24 }: { sym: Sym; size?: number }) {
  if (sym === 'BTC') return (
    <Svg width={size} height={size} viewBox="0 0 32 32"><Circle cx={16} cy={16} r={16} fill="#F7931A" />
      <SvgText x={16} y={22.5} textAnchor="middle" fontSize={19} fontWeight="800" fill="#FFFFFF" transform="rotate(14 16 16)">₿</SvgText></Svg>
  );
  if (sym === 'ETH') return (
    <Svg width={size} height={size} viewBox="0 0 32 32"><Circle cx={16} cy={16} r={16} fill="#627EEA" />
      <Path d="M16.5 5v8.1l6.8 3.1z" fill="#FFF" fillOpacity={0.6} /><Path d="M16.5 5L9.7 16.2l6.8-3.1z" fill="#FFF" />
      <Path d="M16.5 21.4V27l6.8-9.4z" fill="#FFF" fillOpacity={0.6} /><Path d="M16.5 27v-5.6l-6.8-3.8z" fill="#FFF" />
      <Path d="M16.5 20.1l6.8-3.9-6.8-3.1z" fill="#FFF" fillOpacity={0.2} /><Path d="M9.7 16.2l6.8 3.9v-7z" fill="#FFF" fillOpacity={0.6} /></Svg>
  );
  return (
    <Svg width={size} height={size} viewBox="0 0 32 32">
      <Defs><LinearGradient id="solg" x1="4" y1="27" x2="28" y2="5" gradientUnits="userSpaceOnUse"><Stop offset="0" stopColor="#9945FF" /><Stop offset="1" stopColor="#14F195" /></LinearGradient></Defs>
      <Circle cx={16} cy={16} r={15.5} fill="#000000" stroke="#FFFFFF" strokeOpacity={0.16} />
      <G fill="url(#solg)" transform="translate(5.5 6.5) scale(.66)"><Path d="M8 6h21l-4.5 4.5H3.5z" /><Path d="M3.5 13.75h21L29 18.25H8z" /><Path d="M8 21.5h21L24.5 26H3.5z" /></G>
    </Svg>
  );
}

/** Up and down arrows for Long and Short. */
export function Arrow({ up, size = 18, color }: { up: boolean; size?: number; color: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round">
      <Path d={up ? 'M7 17L17 7M9 7h8v8' : 'M7 7l10 10M17 9v8H9'} />
    </Svg>
  );
}

/** A full-width segmented control (side, range, how much to close), in Sesame's segment colours. */
export function FullSeg<K extends string>({ items, value, onChange, tall, label }: { items: { key: K; label: string; left?: ReactNode }[]; value: K; onChange: (k: K) => void; tall?: boolean; label: string }) {
  const t = useTheme();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={{ flexDirection: 'row', padding: 4, borderRadius: 999, backgroundColor: t.dark ? 'rgba(255,255,255,0.08)' : 'rgba(18,17,16,0.06)' }}>
      {items.map((it) => {
        const on = it.key === value;
        return (
          <Pressable key={it.key} onPress={() => { if (!on) { tap(); onChange(it.key); } }} accessibilityRole="radio" accessibilityState={{ selected: on }} accessibilityLabel={it.label}
            style={{ flex: 1, height: tall ? 42 : 34, borderRadius: 999, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: on ? t.raise : 'transparent' }}>
            {it.left}
            <Txt v="bodyB" c={on ? 'ink' : 'ink3'} style={{ fontSize: tall ? 15 : 13.5 }}>{it.label}</Txt>
          </Pressable>
        );
      })}
    </View>
  );
}

/** A smooth line through the points that never overshoots them (monotone cubic). */
function monotone(xs: number[], ys: number[]): string {
  const n = xs.length;
  const m: number[] = [], t: number[] = new Array(n).fill(0);
  for (let i = 0; i < n - 1; i++) m[i] = (ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i] || 1);
  t[0] = m[0]; t[n - 1] = m[n - 2];
  for (let i = 1; i < n - 1; i++) t[i] = m[i - 1] * m[i] <= 0 ? 0 : (m[i - 1] + m[i]) / 2;
  for (let i = 0; i < n - 1; i++) {
    if (m[i] === 0) { t[i] = 0; t[i + 1] = 0; continue; }
    const a = t[i] / m[i], b = t[i + 1] / m[i], s = a * a + b * b;
    if (s > 9) { const k = 3 / Math.sqrt(s); t[i] = k * a * m[i]; t[i + 1] = k * b * m[i]; }
  }
  let d = `M${xs[0]},${ys[0]}`;
  for (let i = 0; i < n - 1; i++) {
    const h = (xs[i + 1] - xs[i]) / 3;
    d += ` C${xs[i] + h},${ys[i] + h * t[i]} ${xs[i + 1] - h},${ys[i + 1] - h * t[i + 1]} ${xs[i + 1]},${ys[i + 1]}`;
  }
  return d;
}

/** The price over the picked range, as on Yosuku: one ink line over a soft green or red area (by how the range
 *  went), a dot at the live price, and, when you hold a trade on this coin, a dashed line at your entry. */
export function PriceChart({ points, now, height = 210, entry, entryLabel }: { points: [number, number][]; now: number | null; height?: number; entry?: number | null; entryLabel?: string }) {
  const t = useTheme();
  const [w, setW] = useState(0);
  // The latest point is the minute still forming: it closes at the live price.
  const pts = now != null && points.length ? [...points.slice(0, -1), [points[points.length - 1][0], now] as [number, number]] : points;
  const PAD = 18;
  let body: ReactNode = null;
  if (w > 0 && pts.length > 1) {
    const ys = pts.map((p) => p[1]);
    const all = entry != null ? [...ys, entry] : ys;
    const lo = Math.min(...all), hi = Math.max(...all), span = Math.max(hi - lo, hi * 0.0005, 1e-9);
    const x0 = pts[0][0], x1 = pts[pts.length - 1][0];
    const X = pts.map((p) => ((p[0] - x0) / (x1 - x0 || 1)) * (w - 14)); // the tip stops short of the edge, so its halo shows
    const Y = (v: number) => PAD + (1 - (v - lo) / span) * (height - PAD * 2);
    const YS = ys.map(Y);
    const d = monotone(X, YS);
    const area = ys[ys.length - 1] >= ys[0] ? t.up : t.dn;
    const hx = X[X.length - 1], hy = YS[YS.length - 1];
    const ey = entry != null ? Y(entry) : null;
    body = (
      <>
        <Svg width={w} height={height}>
          <Defs>
            <LinearGradient id="pfill" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={area} stopOpacity={t.dark ? 0.2 : 0.14} />
              <Stop offset="1" stopColor={area} stopOpacity={0.02} />
            </LinearGradient>
          </Defs>
          <Path d={`${d} L${hx},${height} L0,${height} Z`} fill="url(#pfill)" />
          <Path d={d} fill="none" stroke={t.ink} strokeWidth={2.2} strokeLinejoin="round" strokeLinecap="round" />
          {ey != null && <Line x1={0} x2={w} y1={ey} y2={ey} stroke={t.ink2} strokeWidth={1.2} strokeDasharray="4 5" />}
          <Circle cx={hx} cy={hy} r={10} fill={t.ink} fillOpacity={0.12} />
          <Circle cx={hx} cy={hy} r={4.5} fill={t.ink} />
        </Svg>
        {ey != null && entryLabel ? (
          <View pointerEvents="none" style={{ position: 'absolute', left: 12, top: Math.max(0, Math.min(height - 24, ey - 26)), height: 22, paddingHorizontal: 8, borderRadius: 11, backgroundColor: t.raise, justifyContent: 'center' }}>
            <Txt v="smallB" c="ink2" style={{ fontSize: 11.5, fontVariant: ['tabular-nums'] }}>{entryLabel}</Txt>
          </View>
        ) : null}
      </>
    );
  }
  return (
    <View style={{ height }} onLayout={(e) => setW(e.nativeEvent.layout.width)} accessible accessibilityRole="image"
      accessibilityLabel={pts.length > 1 ? `Price chart, ${pts[pts.length - 1][1] >= pts[0][1] ? 'up' : 'down'} over this range` : 'Price chart loading'}>
      {body ?? <View style={{ flex: 1, justifyContent: 'center', paddingHorizontal: 18 }}><View style={{ height: 2, borderRadius: 1, backgroundColor: t.track }} /></View>}
    </View>
  );
}

/** Phoenix's order book, as on the website: offers to sell above, bids below, the mid price and spread between
 *  them, and bars that show the running depth from the middle out. */
export function OrderBook({ book, sym, rows = 6 }: { book: Book | null; sym: Sym; rows?: number }) {
  const t = useTheme();
  const card = { borderRadius: 22, backgroundColor: t.card, paddingHorizontal: 10, paddingVertical: 14, gap: 2 } as const;
  if (!book) return <View style={card}><Sk h={rows * 2 * 28 + 74} r={12} /></View>;
  const asks = book.asks.slice(0, rows), bids = book.bids.slice(0, rows);
  const cum = (l: [number, number][]) => l.reduce<number[]>((a, [, q]) => [...a, (a[a.length - 1] ?? 0) + q], []);
  const ca = cum(asks), cb = cum(bids);
  const max = Math.max(ca[ca.length - 1] ?? 0, cb[cb.length - 1] ?? 0) || 1;
  const spread = asks[0] && bids[0] ? asks[0][0] - bids[0][0] : null;
  const Level = ({ p, q, c, ask }: { p: number; q: number; c: number; ask: boolean }) => (
    <View style={{ height: 26, borderRadius: 6, overflow: 'hidden', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 8 }}>
      <View style={{ position: 'absolute', right: 0, top: 0, bottom: 0, width: `${(c / max) * 100}%`, borderRadius: 6, backgroundColor: ask ? t.dn : t.up, opacity: 0.14 }} />
      <Txt v="bodyB" c={ask ? 'dn' : 'up'} style={{ fontSize: 14, fontVariant: ['tabular-nums'] }}>{plain(p)}</Txt>
      <Txt v="small" c="ink2" style={{ fontSize: 13.5, fontVariant: ['tabular-nums'] }}>{units(q)}</Txt>
    </View>
  );
  return (
    <View style={card} accessibilityLabel={`${sym} order book on Phoenix`}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 8, paddingBottom: 4 }}>
        <Txt v="small" c="ink3" style={{ fontSize: 12 }}>Price</Txt>
        <Txt v="small" c="ink3" style={{ fontSize: 12 }}>{`Size (${sym})`}</Txt>
      </View>
      {asks.map(([p, q], i) => ({ p, q, c: ca[i] })).reverse().map((r) => <Level key={`a${r.p}`} p={r.p} q={r.q} c={r.c} ask />)}
      <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', paddingHorizontal: 8, paddingVertical: 9, marginVertical: 2, borderTopWidth: 1, borderBottomWidth: 1, borderColor: t.line }}>
        <Txt v="num" style={{ fontSize: 18, fontVariant: ['tabular-nums'] }}>{book.mid != null ? plain(book.mid) : '-'}</Txt>
        {spread != null && <Txt v="small" c="ink3" style={{ fontSize: 12 }}>{`Spread ${plain(spread)}`}</Txt>}
      </View>
      {bids.map(([p, q], i) => <Level key={`b${p}`} p={p} q={q} c={cb[i]} ask={false} />)}
    </View>
  );
}

// ── the trays ────────────────────────────────────────────────────────────────────────────────────────────────────

/** The tray's card and its grab handle. */
function TrayCard({ grab, children }: { grab: ReturnType<typeof Gesture.Pan>; children: ReactNode }) {
  const t = useTheme();
  return (
    <View style={{ backgroundColor: t.card, borderRadius: 32, paddingHorizontal: 20, paddingBottom: 20, shadowColor: '#000', shadowOpacity: 0.35, shadowRadius: 30, shadowOffset: { width: 0, height: 18 } }}>
      <GestureDetector gesture={grab}>
        <View style={{ paddingTop: 10, paddingBottom: 12, alignItems: 'center' }} accessibilityHint="Drag down to close">
          <View style={{ width: 40, height: 5, borderRadius: 3, backgroundColor: t.ink5 }} />
        </View>
      </GestureDetector>
      {children}
    </View>
  );
}

function TrayHead({ title, onClose }: { title: string; onClose: () => void }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <Txt v="h2" style={{ flex: 1 }} lines={1}>{title}</Txt>
      <Pressable onPress={onClose} accessibilityLabel="Close" hitSlop={8} style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: boxBg(t.dark, t.soft), alignItems: 'center', justifyContent: 'center' }}>
        <Icon name="close" size={15} color={t.ink} />
      </Pressable>
    </View>
  );
}

/** A receipt: a check, what happened, the facts, and Done. */
function Receipt({ title, sub, rows, onClose }: { title: string; sub?: string; rows?: [string, string][]; onClose: () => void }) {
  const t = useTheme();
  return (
    <View style={{ gap: 16 }}>
      <View style={{ alignItems: 'center', gap: 10, paddingTop: 4 }}>
        <View style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: `${t.up}26`, alignItems: 'center', justifyContent: 'center' }}><Icon name="check" size={26} color={t.up} /></View>
        <Txt v="h2" style={{ textAlign: 'center' }}>{title}</Txt>
        {sub ? <Txt v="body" c="ink2" style={{ textAlign: 'center', fontVariant: ['tabular-nums'] }}>{sub}</Txt> : null}
      </View>
      {rows?.length ? (
        <View style={{ borderRadius: 18, backgroundColor: boxBg(t.dark, t.soft), paddingHorizontal: 14 }}>
          {rows.map(([a, b], i) => (
            <View key={a} style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 11, borderTopWidth: i ? 0.5 : 0, borderTopColor: t.line }}>
              <Txt v="body" c="ink2">{a}</Txt><Txt v="bodyB" style={{ fontVariant: ['tabular-nums'] }}>{b}</Txt>
            </View>
          ))}
        </View>
      ) : null}
      <Txt v="small" c="ink3" style={{ textAlign: 'center', fontSize: 13 }}>Practice money. Nothing real was spent.</Txt>
      <Pill label="Done" onPress={onClose} />
    </View>
  );
}

/** The trade ticket, from Yosuku: Long or Short, how much, the leverage, what a 5% move your way makes, where it
 *  closes at a loss, size and fee, then slide to confirm. The price is Phoenix's best offer on that side. */
export function TradeSheet({ sym, side: side0, onClose, grab, autoGo }: { sym: Sym; side: 'long' | 'short'; onClose: () => void; grab: ReturnType<typeof Gesture.Pan>; autoGo?: boolean }) {
  const t = useTheme();
  const practice = usePractice();
  const { data: mk } = useMarkets();
  const { data: book } = useBook(sym);
  const m = mk?.markets.find((x) => x.sym === sym) ?? null;
  const [side, setSide] = useState(side0);
  const [amount, setAmount] = useState(10);
  const [text, setText] = useState('10');
  const [lev, setLev] = useState(5);
  const [note, setNote] = useState(false);
  const [err, setErr] = useState('');
  const [done, setDone] = useState<null | { side: 'long' | 'short'; amount: number; lev: number; size: number; entry: number; ends: number }>(null);
  const long = side === 'long';
  const max = Math.max(1, Math.floor(m?.maxLeverage ?? 20));
  const k = Math.min(lev, max);
  const entry = (long ? book?.asks[0]?.[0] : book?.bids[0]?.[0]) ?? m?.price ?? null;
  const size = amount * k;
  const ends = entry && m ? liqPrice(entry, long, k, m.maxLeverage) : null;
  const fee = m ? size * m.takerFee : 0;
  const tooLittle = practice.on && amount + fee > practice.cash + 1e-9;

  const type = (v: string) => {
    const x = v.replace(/[^0-9.]/g, '').replace(/(\..*)\./g, '$1').slice(0, 7);
    setText(x);
    const n = Number(x);
    setAmount(Number.isFinite(n) ? n : 0);
    setErr('');
  };
  const add = (d: number) => { tap(); const n = addAmount(amount, d); setAmount(n); setText(String(n)); setErr(''); };
  const go = () => {
    if (!m || !entry || !ends) { setErr('No live price right now. Try again in a moment.'); return; }
    const e = practice.openTrade(sym, side, amount, k, entry, m.maxLeverage, m.takerFee);
    if (e) { setErr(e); return; }
    setDone({ side, amount, lev: k, size, entry, ends });
  };

  // Development only: `go=1` places the trade once the price is in, so the receipt can be checked without a slide.
  const fired = useRef(false);
  useEffect(() => { if (__DEV__ && autoGo && practice.on && m && entry && !done && !fired.current) { fired.current = true; go(); } });

  if (done) {
    return (
      <TrayCard grab={grab}>
        <Receipt title={`You're ${done.side} ${sym}`} onClose={onClose} rows={[
          ['Amount', money(done.amount)], ['Leverage', `${done.lev}×`], ['Size', money(done.size)], ['Entry', usd(done.entry)], ['Closes at a loss at', usd(done.ends)],
        ]} />
      </TrayCard>
    );
  }

  return (
    <TrayCard grab={grab}>
      <View style={{ gap: 14 }}>
        <TrayHead title={`${long ? 'Long' : 'Short'} ${COIN_NAME[sym]}`} onClose={onClose} />
        <FullSeg label="Side" tall value={side} onChange={(s) => { setSide(s); setErr(''); }} items={[
          { key: 'long', label: 'Long', left: <Arrow up size={15} color={long ? t.up : t.ink3} /> },
          { key: 'short', label: 'Short', left: <Arrow up={false} size={15} color={!long ? t.dn : t.ink3} /> },
        ]} />

        <View style={{ alignItems: 'center', gap: 2 }}>
          <Txt v="small" c="ink3" style={{ fontSize: 13 }}>Amount</Txt>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center' }}>
            <Txt v="numL" c={amount ? 'ink' : 'ink4'} style={{ fontSize: 48, lineHeight: 58, letterSpacing: -2 }}>$</Txt>
            <TextInput value={text} onChangeText={type} keyboardType="decimal-pad" placeholder="0" placeholderTextColor={t.ink4} selectionColor={t.ink} maxLength={7}
              accessibilityLabel="Amount in dollars" style={{ ...F.display, fontSize: 48, letterSpacing: -2, color: t.ink, minWidth: 28, paddingVertical: 0, fontVariant: ['tabular-nums'] }} />
          </View>
          {practice.on ? (
            <Txt v="small" c={tooLittle ? 'dn' : 'ink3'} style={{ fontSize: 13, fontVariant: ['tabular-nums'] }}>
              {tooLittle ? `You have ${money(practice.cash)} of practice money.` : `${money(practice.cash)} of practice money`}
            </Txt>
          ) : null}
        </View>

        <View style={{ flexDirection: 'row', gap: 8 }}>
          {ADDS.map((d) => (
            <Pressable key={d} onPress={() => add(d)} accessibilityLabel={`Add $${d}`} style={{ flex: 1, height: 38, borderRadius: 999, backgroundColor: boxBg(t.dark, t.soft), alignItems: 'center', justifyContent: 'center' }}>
              <Txt v="bodyB" style={{ fontSize: 15 }}>{`+$${d}`}</Txt>
            </Pressable>
          ))}
        </View>

        <View style={{ gap: 2 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
            <Txt v="bodyB">Leverage</Txt>
            <Txt v="num">{`${k}×`}</Txt>
          </View>
          <Slider value={k} max={max} onChange={setLev} label="Leverage" />
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <Txt v="small" c="ink3">1×</Txt><Txt v="small" c="ink3">{`${max}×`}</Txt>
          </View>
        </View>

        <View style={{ borderRadius: 18, backgroundColor: boxBg(t.dark, t.soft), paddingHorizontal: 14, paddingVertical: 13, gap: 9 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <Txt v="body" c="ink2">{`If ${sym} ${long ? 'rises' : 'falls'} 5%`}</Txt>
            <Txt v="bodyB" c="up" style={{ fontVariant: ['tabular-nums'] }}>{`+${money(size * MOVE)}`}</Txt>
          </View>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <Txt v="body" c="ink2">Closes at a loss at</Txt>
            <Txt v="bodyB" style={{ fontVariant: ['tabular-nums'] }}>{usd(ends)}</Txt>
          </View>
        </View>
        <Txt v="small" c="ink3" style={{ textAlign: 'center', fontSize: 13, fontVariant: ['tabular-nums'] }}>
          {amount < 1 ? 'The smallest trade is $1.' : m ? `Size ${money(size)} · fee about ${money(fee)} (${feeText(m.takerFee)})` : ' '}
        </Txt>
        {err ? <Txt v="small" c="dn" style={{ textAlign: 'center', fontSize: 13 }}>{err}</Txt> : null}

        {practice.on ? (
          <SlideToConfirm label={`Slide to go ${side}`} a11yLabel={`${long ? 'Long' : 'Short'} ${sym}, ${money(amount)} at ${k} times`}
            color={long ? t.up : t.dn} onConfirm={go} disabled={amount < 1 || !entry || !m || tooLittle} />
        ) : (
          <>
            <Pill label="Sign in to trade" onPress={() => setNote(true)} disabled={amount < 1 || !entry} />
            {note && (
              <View style={{ gap: 10, alignItems: 'center' }}>
                <Txt v="small" c="ink2" style={{ textAlign: 'center' }}>Sign-in arrives in the next build. Try it now with practice money, at this live price.</Txt>
                <Pill small kind="soft" label="Use practice money" onPress={() => { practice.start(); setNote(false); }} />
              </View>
            )}
          </>
        )}
      </View>
    </TrayCard>
  );
}

const SHARES = [{ key: '25', label: '25%', v: 0.25 }, { key: '50', label: '50%', v: 0.5 }, { key: '100', label: 'All', v: 1 }] as const;
type ShareKey = (typeof SHARES)[number]['key'];

/** The close tray, from Yosuku: what you are up or down, how much to close, what you get back, slide to close. */
export function CloseSheet({ id, onClose, grab }: { id: string; onClose: () => void; grab: ReturnType<typeof Gesture.Pan> }) {
  const t = useTheme();
  const practice = usePractice();
  const { data: mk } = useMarkets();
  const x = practice.trades.find((y) => y.id === id) ?? null;
  const [share, setShare] = useState<ShareKey>('100');
  const [back, setBack] = useState<number | null>(null);
  const sym = (x?.sym ?? 'SOL') as Sym;
  const mark = mk?.markets.find((mm) => mm.sym === sym)?.price ?? null;

  if (back != null || !x || x.status !== 'open') {
    return (
      <TrayCard grab={grab}>
        <Receipt title={back != null ? 'Closed' : 'Nothing open here'} sub={back != null ? `${money(back)} is back in your practice money.` : undefined} onClose={onClose} />
      </TrayCard>
    );
  }
  const v = SHARES.find((s) => s.key === share)!.v;
  const val = mark != null ? tradeValue(x, mark) : null;
  const getBack = val ? val.value * v : 0;
  const up = (val?.pnl ?? 0) >= 0;
  const long = x.side === 'long';
  const go = () => {
    if (mark == null) return;
    practice.closeTrade(x.id, mark, val?.ended ? 1 : v);
    setBack(Math.round((val?.ended ? 0 : getBack) * 100) / 100);
  };
  return (
    <TrayCard grab={grab}>
      <View style={{ gap: 14 }}>
        <TrayHead title={`Close ${long ? 'long' : 'short'} ${sym}`} onClose={onClose} />
        <View style={{ alignItems: 'center', gap: 2, paddingVertical: 4 }}>
          <Txt v="small" c="ink3" style={{ fontSize: 13 }}>{val?.ended ? 'The margin ran out' : `You are ${up ? 'up' : 'down'}`}</Txt>
          <Txt v="numL" c={!val ? 'ink3' : val.ended ? 'ink3' : up ? 'up' : 'dn'} style={{ fontSize: 44, lineHeight: 52, letterSpacing: -1.6 }}>{val ? (val.ended ? '$0.00' : signed(val.pnl)) : '-'}</Txt>
          <Txt v="small" c="ink3" style={{ fontSize: 13, fontVariant: ['tabular-nums'] }}>{`${money(x.margin)} at ${x.leverage}× · entry ${usd(x.entry)}`}</Txt>
        </View>
        {!val?.ended && <FullSeg label="How much to close" tall value={share} onChange={setShare} items={SHARES.map((s) => ({ key: s.key, label: s.label }))} />}
        <View style={{ borderRadius: 18, backgroundColor: boxBg(t.dark, t.soft), paddingHorizontal: 14, paddingVertical: 13, flexDirection: 'row', justifyContent: 'space-between' }}>
          <Txt v="body" c="ink2">You get back</Txt>
          <Txt v="bodyB" style={{ fontVariant: ['tabular-nums'] }}>{val ? money(val.ended ? 0 : getBack) : '-'}</Txt>
        </View>
        <SlideToConfirm label={val?.ended ? 'Slide to clear' : v === 1 ? 'Slide to close' : `Slide to close ${Math.round(v * 100)}%`}
          a11yLabel={`Close ${v === 1 ? 'all of' : `${Math.round(v * 100)}% of`} your ${sym} ${x.side}`} color={up ? t.up : t.dn} onConfirm={go} disabled={mark == null} />
      </View>
    </TrayCard>
  );
}
