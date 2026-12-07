// Trade: long or short SOL, BTC and ETH on Phoenix, laid out like Yosuku's market screen. The coin and how far
// you can lever it; the price rolling as it moves, with its change over the chart's range; the chart in a card
// (your entry as a dashed line when you hold one); three facts; your trades (tap one to close it); Phoenix's
// order book at the bottom; and Short and Long floating above the tab bar. Until sign-in arrives, the trays trade
// practice money at the live price (src/perps.tsx).

import { LinearGradient } from 'expo-linear-gradient';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import Animated, { interpolate, useAnimatedStyle } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useBarScroll } from '../../src/barScroll';
import { compact, money, signed } from '../../src/format';
import { Sk } from '../../src/loading';
import { barCompact } from '../../src/motion';
import { Arrow, CloseSheet, COIN_NAME, CoinMark, feeText, FullSeg, OrderBook, PriceChart, RANGE_WORDS, RANGES, type Range, SYMS, type Sym, TradeSheet, useBook, useChart, useMarkets, usd } from '../../src/perps';
import { type PracticeTrade, tradeValue, usePractice } from '../../src/practice';
import { Rolling } from '../../src/rolling';
import { F, useTheme } from '../../src/theme';
import { useTray } from '../../src/ticket';
import { Flash, tap, Txt } from '../../src/ui';

const SIDE = 18;

export default function TradeTab() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const onScroll = useBarScroll();
  const tray = useTray();
  const practice = usePractice();
  const [sym, setSym] = useState<Sym>('SOL');
  const [range, setRange] = useState<Range>('1D');
  const { data: mk, err } = useMarkets();
  const { data: book } = useBook(sym);
  const { data: chart } = useChart(sym, range);
  const m = mk?.markets.find((x) => x.sym === sym) ?? null;
  const pts = chart?.points ?? [];
  const first = pts[0]?.[1] ?? null;
  const changeAbs = first != null && m ? m.price - first : null;
  const change = changeAbs != null && first ? changeAbs / first : null;
  const open = practice.trades.filter((x) => x.status === 'open');
  const here = open.find((x) => x.sym === sym) ?? null;
  const markOf = (s: string) => mk?.markets.find((x) => x.sym === s)?.price ?? null;
  const ticket = (side: 'long' | 'short', autoGo = false) =>
    tray(`trade:${sym}:${side}`, (close, grab) => <TradeSheet sym={sym} side={side} onClose={close} grab={grab} autoGo={autoGo} />);
  const closer = (id: string) => tray(`close:${id}`, (close, grab) => <CloseSheet id={id} onClose={close} grab={grab} />);

  // Short and Long ride just above the tab bar, which shrinks while you scroll.
  const barPad = Math.max(insets.bottom - 8, 12);
  const lift = useAnimatedStyle(() => ({ bottom: barPad + interpolate(barCompact.value, [0, 1], [64, 50]) + 10 }));

  // `?demo=1` turns practice on, as on the website. Development only, so screens can be checked without taps:
  // `open=long|short` opens the ticket (`go=1` also places it), `seed=1` places a $10 long at 5×, `close=1` opens
  // the close tray on the newest trade, `at=bottom` scrolls to the end.
  const q = useLocalSearchParams<{ demo?: string; open?: string; seed?: string; at?: string; go?: string; close?: string }>();
  const did = useRef({ demo: false, open: false, seed: false, at: false, close: false });
  const scroller = useRef<Animated.ScrollView>(null);
  useEffect(() => {
    if (q.demo === '1' && practice.ready && !practice.on && !did.current.demo) { did.current.demo = true; practice.start(); }
    if (!__DEV__ || !m) return;
    if (q.seed === '1' && practice.on && !did.current.seed) { did.current.seed = true; practice.openTrade(sym, 'long', 10, 5, m.price, m.maxLeverage, m.takerFee); }
    if ((q.open === 'long' || q.open === 'short') && !did.current.open) { did.current.open = true; ticket(q.open, q.go === '1'); }
    if (q.close === '1' && open[0] && !did.current.close) { did.current.close = true; closer(open[0].id); }
    if (q.at === 'bottom' && !did.current.at) { did.current.at = true; setTimeout(() => scroller.current?.scrollToEnd({ animated: false }), 1500); }
  });

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <Animated.ScrollView ref={scroller} onScroll={onScroll} scrollEventThrottle={16} showsVerticalScrollIndicator={false} style={{ flex: 1 }}
        contentContainerStyle={{ paddingTop: insets.top + (practice.on ? 44 : 10), paddingBottom: insets.bottom + 190, paddingHorizontal: SIDE, gap: 14 }}>

        {/* The coin, and the other two one tap away. */}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <CoinMark sym={sym} size={44} />
          <View style={{ flex: 1, gap: 1 }}>
            <Txt v="h3" lines={1} style={{ fontSize: 20, lineHeight: 24 }}>{COIN_NAME[sym]}</Txt>
            <Txt v="small" c="ink3" style={{ fontSize: 13 }}>{m ? `${sym} · up to ${m.maxLeverage}× on Phoenix` : `${sym} on Phoenix`}</Txt>
          </View>
          <View accessibilityRole="radiogroup" accessibilityLabel="Coin" style={{ flexDirection: 'row', padding: 4, gap: 2, borderRadius: 999, backgroundColor: t.dark ? 'rgba(255,255,255,0.08)' : 'rgba(18,17,16,0.06)' }}>
            {SYMS.map((s) => {
              const on = s === sym;
              return (
                <Pressable key={s} onPress={() => { if (!on) { tap(); setSym(s); } }} accessibilityRole="radio" accessibilityState={{ selected: on }} accessibilityLabel={COIN_NAME[s]}
                  style={{ width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? t.raise : 'transparent', opacity: on ? 1 : 0.55 }}>
                  <CoinMark sym={s} size={26} />
                </Pressable>
              );
            })}
          </View>
        </View>

        {/* The price, rolling as it moves, and its change over the chart's range. */}
        <View style={{ gap: 2, paddingHorizontal: 2, marginTop: 4 }}>
          {!m ? (err ? <Txt v="body" c="ink2">Phoenix prices are not coming through right now. This retries by itself.</Txt> : <Sk w={200} h={50} r={12} />) : (
            <>
              <View style={{ alignSelf: 'flex-start', marginLeft: -6, paddingHorizontal: 6, borderRadius: 12, overflow: 'hidden' }}>
                <Flash value={m.price} radius={12} />
                <Rolling key={sym} text={usd(m.price)} lineHeight={54} a11y={`${COIN_NAME[sym]} is ${usd(m.price)}`}
                  style={{ ...F.display, fontSize: 48, letterSpacing: -2, color: t.ink, fontVariant: ['tabular-nums'] }} />
              </View>
              {changeAbs != null && change != null ? (
                <Txt v="bodyB" c={changeAbs >= 0 ? 'up' : 'dn'} style={{ fontVariant: ['tabular-nums'] }}>
                  {`${changeAbs >= 0 ? '+' : '−'}${usd(Math.abs(changeAbs))} (${Math.abs(change * 100).toFixed(2)}%) ${RANGE_WORDS[range]}`}
                </Txt>
              ) : <Txt v="bodyB" c="ink4"> </Txt>}
            </>
          )}
        </View>

        {/* The chart, in a card, with its range. */}
        <View style={{ borderRadius: 24, backgroundColor: t.card, paddingTop: 14, paddingBottom: 12, gap: 10 }}>
          <PriceChart points={pts} now={m?.price ?? null} entry={here?.entry ?? null} entryLabel={here ? `Your entry ${usd(here.entry)}` : undefined} />
          <View style={{ marginHorizontal: 14 }}>
            <FullSeg label="Chart range" value={range} onChange={setRange} items={RANGES.map((r) => ({ key: r, label: r }))} />
          </View>
        </View>

        {/* Three facts. */}
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Stat k="Leverage" v={m ? `Up to ${m.maxLeverage}×` : '-'} />
          <Stat k="Fee" v={m ? feeText(m.takerFee) : '-'} />
          <Stat k="Open interest" v={m?.openInterest != null ? compact(m.openInterest * m.price) : '-'} />
        </View>

        {/* Your practice trades: tap one to close it. */}
        {open.length > 0 && (
          <View style={{ gap: 10, marginTop: 10 }}>
            <Txt v="h3" style={{ paddingHorizontal: 4 }}>Practice trades</Txt>
            <View style={{ borderRadius: 22, backgroundColor: t.card, overflow: 'hidden' }}>
              {open.map((x, i) => <TradeRow key={x.id} x={x} first={i === 0} mark={markOf(x.sym)} onPress={() => closer(x.id)} />)}
            </View>
          </View>
        )}

        {/* Phoenix's live order book, last. */}
        <View style={{ gap: 10, marginTop: 10 }}>
          <Txt v="h3" style={{ paddingHorizontal: 4 }}>Order book</Txt>
          <OrderBook book={book && book.sym === sym ? book : null} sym={sym} />
        </View>
      </Animated.ScrollView>

      {/* The page's own colour behind the clock (and the demo banner), so nothing is read through them. */}
      <LinearGradient pointerEvents="none" colors={[t.bg, t.bg, `${t.bg}00`]} locations={[0, 0.6, 1]}
        style={{ position: 'absolute', top: 0, left: 0, right: 0, height: insets.top + (practice.on ? 54 : 18) }} />

      {/* Content fades out under the floating buttons and the tab bar. */}
      <LinearGradient pointerEvents="none" colors={[`${t.bg}00`, `${t.bg}E6`, t.bg]} locations={[0, 0.45, 1]}
        style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: barPad + 64 + 10 + 56 + 36 }} />

      {/* Short and Long, always in reach. */}
      <Animated.View pointerEvents="box-none" style={[{ position: 'absolute', left: SIDE, right: SIDE, flexDirection: 'row', gap: 8 }, lift]}>
        {(['short', 'long'] as const).map((side) => {
          const long = side === 'long';
          return (
            <Pressable key={side} disabled={!m} onPress={() => ticket(side)} accessibilityRole="button" accessibilityLabel={`${long ? 'Long' : 'Short'} ${COIN_NAME[sym]}`}
              style={({ pressed }) => ({ flex: 1, height: 56, borderRadius: 28, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
                backgroundColor: long ? t.ink : t.raise, opacity: !m ? 0.5 : pressed ? 0.9 : 1, transform: [{ scale: pressed ? 0.98 : 1 }],
                shadowColor: '#000', shadowOpacity: t.dark ? 0.5 : 0.14, shadowRadius: 16, shadowOffset: { width: 0, height: 8 } })}>
              <Arrow up={long} size={18} color={long ? t.onInk : t.ink} />
              <Txt v="title" c={long ? 'onInk' : 'ink'} style={{ fontSize: 17 }}>{long ? 'Long' : 'Short'}</Txt>
            </Pressable>
          );
        })}
      </Animated.View>
    </View>
  );
}

function Stat({ k, v }: { k: string; v: string }) {
  const t = useTheme();
  return (
    <View style={{ flex: 1, borderRadius: 18, backgroundColor: t.card, padding: 12, gap: 3 }}>
      <Txt v="small" c="ink3" style={{ fontSize: 12 }}>{k}</Txt>
      <Txt v="bodyB" style={{ fontVariant: ['tabular-nums'] }} lines={1}>{v}</Txt>
    </View>
  );
}

/** One open practice trade, as on Yosuku: the coin, the side and leverage, what went in and the entry, and what
 *  it has made or lost. Tap to close it. */
function TradeRow({ x, first, mark, onPress }: { x: PracticeTrade; first: boolean; mark: number | null; onPress: () => void }) {
  const t = useTheme();
  const v = mark != null ? tradeValue(x, mark) : null;
  const long = x.side === 'long';
  return (
    <Pressable onPress={() => { tap(); onPress(); }} accessibilityRole="button" accessibilityLabel={`${long ? 'Long' : 'Short'} ${x.sym}, ${v ? signed(v.pnl) : ''}. Close it.`}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 12, borderTopWidth: first ? 0 : 0.5, borderTopColor: t.line, opacity: pressed ? 0.7 : 1 })}>
      <CoinMark sym={x.sym as Sym} size={40} />
      <View style={{ flex: 1, gap: 2 }}>
        <Txt v="bodyB" lines={1}>{`${long ? 'Long' : 'Short'} ${x.sym} · ${x.leverage}×`}</Txt>
        <Txt v="small" c="ink3" style={{ fontSize: 13, fontVariant: ['tabular-nums'] }} lines={1}>{`${money(x.margin)} at ${x.leverage}× · entry ${usd(x.entry)}`}</Txt>
      </View>
      <Txt v="num" c={!v ? 'ink3' : v.ended ? 'ink3' : v.pnl > 0.004 ? 'up' : v.pnl < -0.004 ? 'dn' : 'ink'}>{v ? (v.ended ? 'Ended' : signed(v.pnl)) : '-'}</Txt>
    </Pressable>
  );
}
