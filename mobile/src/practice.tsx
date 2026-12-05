// Practice mode ("Demo mode, no real money"): live games and live prices, a pretend $100, and
// pretend bets and trades (long or short on Phoenix's live price) kept on this phone only. Nothing here reaches a venue, a wallet or a real book:
// a practice bet is a note of what the live price was, and cashing out reads the live price
// again. It never routes to a real bet and never gets around a country block.

import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import Animated, { FadeInDown, FadeOutUp } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Mkt } from '../../lib/gd/types';
import { money } from './format';
import { useTheme } from './theme';
import { Txt } from './ui';

const KEY = 'sesame.practice';
export const START_CASH = 100;

export interface PracticeBet {
  id: string; eventId: string; marketId: string; isYes: boolean;
  /** The side in a fan's words, and the game, at the moment of the bet. */
  label: string; game: string;
  amount: number; price: number; shares: number; at: number;
  status: 'open' | 'cashed';
  cashedValue?: number; cashedAt?: number;
}
/** A practice long or short at Phoenix's live price. `size` is in coins; `liq` is where the margin
 *  runs out (Phoenix's maintenance cushion included). Fees are Phoenix's taker fee, each way. */
export interface PracticeTrade {
  id: string; sym: string; side: 'long' | 'short'; margin: number; leverage: number;
  entry: number; size: number; liq: number; takerFee: number; at: number;
  status: 'open' | 'closed'; closedValue?: number; exit?: number; closedAt?: number;
}
interface State { on: boolean; cash: number; bets: PracticeBet[]; trades: PracticeTrade[] }
const EMPTY: State = { on: false, cash: START_CASH, bets: [], trades: [] };

/** Where a position's margin runs out: the same estimate the website's ticket shows. */
export const liqPrice = (entry: number, long: boolean, leverage: number, maxLeverage: number) =>
  entry * (long ? 1 - 1 / leverage + 1 / (2 * maxLeverage) : 1 + 1 / leverage - 1 / (2 * maxLeverage));

/** What a practice trade gives back if closed at `mark`: margin plus profit, less the closing fee;
 *  nothing once the price has crossed where it ends. */
export function tradeValue(x: PracticeTrade, mark: number): { value: number; pnl: number; ended: boolean } {
  const long = x.side === 'long';
  const ended = long ? mark <= x.liq : mark >= x.liq;
  const pnl = (mark - x.entry) * x.size * (long ? 1 : -1);
  const value = ended ? 0 : Math.max(0, x.margin + pnl - mark * x.size * x.takerFee);
  return { value, pnl: value - x.margin, ended };
}

interface Ctx extends State {
  ready: boolean;
  start: () => void;
  stop: () => void;
  reset: () => void;
  place: (m: Mkt, isYes: boolean, label: string, game: string, amount: number, price: number) => string | null;
  cashOut: (id: string, valueNow: number) => void;
  openTrade: (sym: string, side: 'long' | 'short', margin: number, leverage: number, entry: number, maxLeverage: number, takerFee: number) => string | null;
  /** Closes `share` (0 to 1) of an open practice trade at `mark`; the rest stays open. */
  closeTrade: (id: string, mark: number, share?: number) => void;
  toast: string | null;
}
const PracticeCtx = createContext<Ctx | null>(null);
export function usePractice(): Ctx {
  const c = useContext(PracticeCtx);
  if (!c) throw new Error('usePractice outside PracticeProvider');
  return c;
}

/** What one side of a market is worth to sell right now: the best bid, else one minus the other
 *  side's ask, else its own ask. Settled markets pay 1 or 0. */
export function sellPrice(m: Mkt, isYes: boolean): number | null {
  if (m.result) return (m.result.toLowerCase() === 'yes') === isYes ? 1 : 0;
  const p = m.price;
  return isYes ? p.sellYes ?? (p.buyNo != null ? 1 - p.buyNo : p.buyYes) : p.sellNo ?? (p.buyYes != null ? 1 - p.buyYes : p.buyNo);
}

export function PracticeProvider({ children }: { children: ReactNode }) {
  const [s, setS] = useState<State>(EMPTY);
  const [ready, setReady] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    void AsyncStorage.getItem(KEY).then((v) => {
      if (v) { try { setS({ ...EMPTY, ...(JSON.parse(v) as State) }); } catch { /* start fresh */ } }
      setReady(true);
    });
  }, []);
  const save = useCallback((next: State) => { setS(next); void AsyncStorage.setItem(KEY, JSON.stringify(next)); }, []);
  const say = useCallback((t: string) => {
    setToast(t);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setToast(null), 2600);
  }, []);

  const start = useCallback(() => { save({ ...s, on: true }); void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); }, [s, save]);
  const stop = useCallback(() => save({ ...s, on: false }), [s, save]);
  const reset = useCallback(() => save({ on: true, cash: START_CASH, bets: [], trades: [] }), [save]);
  const place = useCallback((m: Mkt, isYes: boolean, label: string, game: string, amount: number, price: number) => {
    if (!(amount >= 1)) return 'The smallest practice bet is $1.';
    if (amount > s.cash + 1e-9) return `You have ${money(s.cash)} of practice money.`;
    if (!(price > 0 && price < 1)) return 'No live price on this side right now.';
    const bet: PracticeBet = { id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, eventId: m.eventId, marketId: m.id, isYes, label, game, amount, price, shares: amount / price, at: Date.now(), status: 'open' };
    save({ ...s, cash: Math.round((s.cash - amount) * 100) / 100, bets: [bet, ...s.bets] });
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    say(`Practice bet placed: ${money(amount)} on ${label}`);
    return null;
  }, [s, save, say]);
  const cashOut = useCallback((id: string, valueNow: number) => {
    const b = s.bets.find((x) => x.id === id && x.status === 'open');
    if (!b) return;
    const v = Math.max(0, Math.round(valueNow * 100) / 100);
    save({ ...s, cash: Math.round((s.cash + v) * 100) / 100, bets: s.bets.map((x) => (x.id === id ? { ...x, status: 'cashed', cashedValue: v, cashedAt: Date.now() } : x)) });
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    say(`Cashed out ${money(v)}`);
  }, [s, save, say]);

  const openTrade = useCallback((sym: string, side: 'long' | 'short', margin: number, leverage: number, entry: number, maxLeverage: number, takerFee: number) => {
    if (!(margin >= 1)) return 'The smallest practice trade is $1.';
    if (!(entry > 0)) return 'No live price right now.';
    const fee = margin * leverage * takerFee;
    if (margin + fee > s.cash + 1e-9) return `You have ${money(s.cash)} of practice money.`;
    const x: PracticeTrade = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, sym, side, margin, leverage, entry,
      size: (margin * leverage) / entry, liq: liqPrice(entry, side === 'long', leverage, maxLeverage), takerFee, at: Date.now(), status: 'open',
    };
    save({ ...s, cash: Math.round((s.cash - margin - fee) * 100) / 100, trades: [x, ...(s.trades ?? [])] });
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    return null;
  }, [s, save]);
  const closeTrade = useCallback((id: string, mark: number, share = 1) => {
    const x = (s.trades ?? []).find((y) => y.id === id && y.status === 'open');
    if (!x) return;
    const part = Math.min(1, Math.max(0, share));
    const v = Math.round(tradeValue(x, mark).value * part * 100) / 100;
    const at = Date.now();
    // All of it: the trade closes. A share: that share is recorded as closed and the rest stays open, same entry.
    const trades: PracticeTrade[] = part >= 0.999
      ? s.trades.map((y) => (y.id === id ? { ...y, status: 'closed', closedValue: v, exit: mark, closedAt: at } : y))
      : [
          { ...x, id: `${x.id}-${at}`, margin: x.margin * part, size: x.size * part, status: 'closed', closedValue: v, exit: mark, closedAt: at },
          ...s.trades.map((y) => (y.id === id ? { ...y, margin: y.margin * (1 - part), size: y.size * (1 - part) } : y)),
        ];
    save({ ...s, cash: Math.round((s.cash + v) * 100) / 100, trades });
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  }, [s, save]);

  const value = useMemo<Ctx>(() => ({ ...s, trades: s.trades ?? [], ready, start, stop, reset, place, cashOut, openTrade, closeTrade, toast }),
    [s, ready, start, stop, reset, place, cashOut, openTrade, closeTrade, toast]);
  return <PracticeCtx.Provider value={value}>{children}</PracticeCtx.Provider>;
}

/** The banner on every screen while practice is on: what it is, the practice balance, and a
 *  way to the practice book. */
export function PracticeBanner() {
  const p = usePractice();
  const t = useTheme();
  const insets = useSafeAreaInsets();
  if (!p.on) return null;
  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', top: insets.top + 2, left: 0, right: 0, alignItems: 'center' }}>
      <Pressable accessibilityRole="button" accessibilityLabel="Demo mode, no real money. Open your practice bets." onPress={() => router.navigate('/book')}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 8, height: 28, paddingHorizontal: 12, borderRadius: 14, backgroundColor: t.ink }}>
        <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: t.onInk }} />
        <Txt v="smallB" c="onInk" style={{ fontSize: 12.5 }}>Demo mode, no real money</Txt>
        <Txt v="smallB" c="onInk" style={{ fontSize: 12.5, opacity: 0.8, fontVariant: ['tabular-nums'] }}>{money(p.cash)}</Txt>
      </Pressable>
      {p.toast && (
        <Animated.View entering={FadeInDown.duration(220)} exiting={FadeOutUp.duration(180)}
          style={{ marginTop: 8, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 16, backgroundColor: t.dark ? '#1F1F1F' : '#121110', maxWidth: 340 }}>
          <Txt v="smallB" c="white" lines={2} style={{ textAlign: 'center' }}>{p.toast}</Txt>
        </Animated.View>
      )}
    </View>
  );
}
