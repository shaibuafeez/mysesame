// The order ticket, as a Family-style tray any screen can open: tap a price anywhere and a floating
// tray rises from the bottom with that side picked. Drag it down to dismiss (it follows the finger,
// closes on a flick or a long pull, and springs back otherwise). The amount, the live price and what it pays come from the same
// venue data as the website. Placing the bet needs a signed-in wallet, which arrives with Privy in
// the next build; until then the sheet says so plainly and everything else is live.

import { createContext, type ReactNode, useCallback, useContext, useMemo, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { interpolate, runOnJS, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { ease, spring } from './motion';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Level, Mkt } from '../../lib/gd/types';
import { useDepth } from './api';
import { marketName, money, odds } from './format';
import { F, useTheme } from './theme';
import { Icon, Pill, tap, Txt } from './ui';
import { Character } from './character';
import { shortAddr } from './format';
import { usePractice } from './practice';
import { SlideToConfirm } from './slide';

/** `tail`: the bet this copies ("Same bet"), shown as whose and the price they got. */
export type Pick = { m: Mkt; isYes: boolean; label?: string; tail?: { owner: string; price: number } | null };
const Ctx = createContext<{ open: (p: Pick) => void; pick: Pick | null }>({ open: () => {}, pick: null });
export const useTicket = () => useContext(Ctx);

/** Any other tray (the trade ticket): `key` names it, `render` draws its content with the tray's
 *  close and grab. Shown above the tab bar, like the bet ticket. */
type TrayRender = (close: () => void, grab: ReturnType<typeof Gesture.Pan>) => ReactNode;
const TrayCtx = createContext<(key: string, render: TrayRender) => void>(() => {});
export const useTray = () => useContext(TrayCtx);

function walk(levels: Level[], amount: number) {
  let left = amount, shares = 0;
  for (const l of levels) {
    if (left <= 1e-9) break;
    const take = Math.min(l.price * l.size, left);
    shares += take / l.price; left -= take;
  }
  const spent = amount - left;
  return { shares, avg: shares > 0 ? spent / shares : null, short: left > 0.01 };
}

export function TicketProvider({ children }: { children: ReactNode }) {
  const [pick, setPick] = useState<Pick | null>(null);
  const [other, setOther] = useState<{ key: string; render: TrayRender } | null>(null);
  const open = useCallback((p: Pick) => { tap(); setOther(null); setPick(p); }, []);
  const show = useCallback((key: string, render: TrayRender) => { tap(); setPick(null); setOther({ key, render }); }, []);
  const value = useMemo(() => ({ open, pick }), [open, pick]);
  return (
    <Ctx.Provider value={value}>
      <TrayCtx.Provider value={show}>
        {children}
        {pick && <Tray key={`${pick.m.id}:${pick.isYes}`} pick={pick} onClosed={() => setPick(null)} />}
        {other && <TrayShell key={other.key} onClosed={() => setOther(null)}>{other.render}</TrayShell>}
      </TrayCtx.Provider>
    </Ctx.Provider>
  );
}

function Tray({ pick, onClosed }: { pick: Pick; onClosed: () => void }) {
  return <TrayShell onClosed={onClosed}>{(close, grab) => <Sheet pick={pick} onClose={close} grab={grab} />}</TrayShell>;
}

/** The floating tray: rises on a sheet spring, the backdrop follows its position, and the grab
 *  area at the top drags it down. Content comes from `children`. */
function TrayShell({ onClosed, children }: { onClosed: () => void; children: TrayRender }) {
  const insets = useSafeAreaInsets();
  const h = useSharedValue(700); // measured height of the tray
  const y = useSharedValue(900); // 0 = resting, h = off screen
  const shown = useSharedValue(0);
  const close = (velocity = 0) => {
    'worklet';
    y.value = withSpring(h.value + 40, { ...spring.flick, velocity }, (done) => { if (done) runOnJS(onClosed)(); });
  };
  const closeJS = () => { tap(); y.value = withTiming(h.value + 40, { duration: 260, easing: ease.out }, (done) => { if (done) runOnJS(onClosed)(); }); };
  const pan = Gesture.Pan()
    .onUpdate((e) => {
      // Downward follows the finger; upward resists (rubber band), so the tray feels attached.
      y.value = e.translationY > 0 ? e.translationY : -((-e.translationY * 120 * 0.55) / (120 + 0.55 * -e.translationY));
    })
    .onEnd((e) => {
      if (e.translationY > h.value * 0.3 || e.velocityY > 800) close(e.velocityY);
      else y.value = withSpring(0, { ...spring.sheet, velocity: e.velocityY });
    });
  const trayStyle = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
  const backStyle = useAnimatedStyle(() => ({ opacity: interpolate(y.value, [0, h.value], [1, 0], 'clamp') * shown.value }));
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.45)' }, backStyle]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={closeJS} accessibilityLabel="Close the ticket" />
      </Animated.View>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, justifyContent: 'flex-end' }} pointerEvents="box-none">
        <Animated.View
          onLayout={(e) => {
            h.value = e.nativeEvent.layout.height;
            if (!shown.value) { shown.value = 1; y.value = h.value + 40; y.value = withSpring(0, spring.sheet); }
          }}
          style={[{ marginHorizontal: 10, marginBottom: insets.bottom + 6 }, trayStyle]}>
          {children(closeJS, pan)}
        </Animated.View>
      </KeyboardAvoidingView>
    </View>
  );
}

function Sheet({ pick, onClose, grab }: { pick: Pick; onClose: () => void; grab: ReturnType<typeof Gesture.Pan> }) {
  const t = useTheme();
  const practice = usePractice();
  const [amt, setAmt] = useState('10');
  const [note, setNote] = useState(false);
  const [err, setErr] = useState('');
  const { data: depth } = useDepth(pick.m.id);
  const amount = Number(amt) || 0;
  const levels = depth && depth.marketId === pick.m.id ? (pick.isYes ? depth.yes : depth.no).filter((l) => l.price < 0.995) : [];
  // The order book refreshes every few seconds during play: its best offer is the price to show.
  const price = levels[0]?.price ?? (pick.isYes ? pick.m.price.buyYes : pick.m.price.buyNo);
  const w = levels.length && amount >= 1 ? walk(levels, amount) : null;
  const avg = w?.avg ?? price;
  const pays = avg ? amount / avg : null;
  const name = pick.label ?? (pick.isYes ? marketName(pick.m) : pick.m.noLabel ?? `Not ${marketName(pick.m)}`);
  const add = (n: number) => { tap(); setAmt(String(Math.min(1000, (Number(amt) || 0) + n))); };

  return (
      <View style={{ backgroundColor: t.card, borderRadius: 32, paddingHorizontal: 20, paddingBottom: 18, shadowColor: '#000', shadowOpacity: 0.35, shadowRadius: 30, shadowOffset: { width: 0, height: 18 } }}>
        <GestureDetector gesture={grab}>
          <View style={{ paddingTop: 10, paddingBottom: 14, alignItems: 'center' }} accessibilityHint="Drag down to close">
            <View style={{ width: 40, height: 5, borderRadius: 3, backgroundColor: t.ink5 }} />
          </View>
        </GestureDetector>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 14 }} style={{ maxHeight: 620 }}>
          <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12 }}>
            <View style={{ flex: 1, gap: 4 }}>
              <Txt v="label" c="ink3">{`Your bet${price != null ? ` · odds ${odds(price)}` : ''}`}</Txt>
              <Txt v="h2" lines={2}>{name}</Txt>
            </View>
            <Pressable onPress={onClose} accessibilityLabel="Close" style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: t.soft, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="close" size={16} color={t.ink} />
            </Pressable>
          </View>

          {pick.tail && (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8, paddingLeft: 6, paddingRight: 12, borderRadius: 14, backgroundColor: t.soft }}>
              <Character owner={pick.tail.owner} size={22} />
              <Txt v="bodyB" style={{ flex: 1, fontSize: 13.5 }}>{`Same as ${shortAddr(pick.tail.owner)}`}</Txt>
              <Txt v="small" c="ink2" style={{ fontSize: 13.5 }}>Their odds <Txt v="smallB" style={{ fontSize: 13.5 }}>{odds(pick.tail.price)}</Txt></Txt>
            </View>
          )}

          <View style={{ height: 72, borderRadius: 20, backgroundColor: t.soft, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, gap: 4 }}>
            <Txt v="numL" c="ink4" style={{ fontSize: 34 }}>$</Txt>
            <TextInput value={amt} onChangeText={(v) => setAmt(v.replace(/[^\d.]/g, ''))} keyboardType="decimal-pad" selectionColor={t.ink}
              style={{ flex: 1, ...F.display, fontSize: 34, color: t.ink, letterSpacing: -1 }} accessibilityLabel="Amount in dollars" />
          </View>
          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
            {[5, 10, 25].map((n) => <Pill key={n} small kind="glass" label={`+$${n}`} onPress={() => add(n)} />)}
            <View style={{ flex: 1 }} />
            {price == null && <Txt v="small" c="ink3">No offers</Txt>}
          </View>

          <View style={{ borderRadius: 22, backgroundColor: t.inkbox, padding: 18, gap: 4 }}>
            <Txt v="small" c="white" style={{ opacity: 0.7 }}>Returns if right, about</Txt>
            <Txt v="numL" c="white" style={{ fontSize: 38 }}>{pays && amount >= 1 ? money(pays) : '-'}</Txt>
            <Txt v="small" c="white" style={{ opacity: 0.7 }}>
              {w?.short ? `Only part of ${money(amount)} is on offer at these odds right now.`
                : avg && amount >= 1 ? 'Cash out any time before the result.'
                  : ''}
            </Txt>
          </View>

          {practice.on ? (
            <>
              {err ? <Txt v="small" c="dn">{err}</Txt> : amount > practice.cash ? <Txt v="small" c="dn">{`You have ${money(practice.cash)} of practice money.`}</Txt> : null}
              <SlideToConfirm label={`Slide to bet ${money(amount, amount % 1 ? 2 : 0)} for practice`} a11yLabel={`Practice bet, ${money(amount, amount % 1 ? 2 : 0)} on ${name}`}
                color={t.up} disabled={amount < 1 || amount > practice.cash || avg == null}
                onConfirm={() => { const e = practice.place(pick.m, pick.isYes, name, '', amount, avg ?? 0); if (e) setErr(e); else onClose(); }} />
              <Txt v="small" c="ink3" style={{ textAlign: 'center' }}>Demo mode, no real money. Live odds.</Txt>
            </>
          ) : (
            <>
              {amount > 0 && amount < 5 && <Txt v="small" c="dn">The smallest bet is $5.</Txt>}
              <Pill label="Sign in to bet" onPress={() => setNote(true)} disabled={amount < 5 || price == null} />
              {note && (
                <View style={{ gap: 10, alignItems: 'center' }}>
                  <Txt v="small" c="ink2" style={{ textAlign: 'center' }}>Sign-in arrives in the next build. Try it now with practice money, at these live odds.</Txt>
                  <Pill small kind="glass" label="Use practice money" onPress={() => { practice.start(); setNote(false); }} />
                </View>
              )}
            </>
          )}
        </ScrollView>
      </View>
  );
}
