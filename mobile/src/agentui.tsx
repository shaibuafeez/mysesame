// The agent's pieces: its face, the lock that marks what Solana enforces, the meter, the switch,
// choices, a sheet that rises over everything, the strip on the board, game badges, the Ask sheet
// on a game and the toast when it places a bet or Solana stops one. Few words, as in the designs.

import { router } from 'expo-router';
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { KeyboardAvoidingView, Linking, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, { interpolate, runOnJS, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { leftToday, oddsWord, usd, type AgentEvent, type AgentView } from '../../lib/gd/agent';
import type { Game } from '../../lib/gd/types';
import { isSet, useAgent } from './agent';
import { sides, shortName } from './format';
import { ease, spring } from './motion';
import { F, useTheme } from './theme';
import { tap, Txt } from './ui';

// ── marks ───────────────────────────────────────────────────────────────────────────────────────

/** The agent's face: an ink tile with two eyes. `inverse` swaps the colours (on ink surfaces). */
export function Glyph({ size = 40, inverse, bg, eye }: { size?: number; inverse?: boolean; bg?: string; eye?: string }) {
  const t = useTheme();
  const b = bg ?? (inverse ? t.onInk : t.ink);
  const e = eye ?? (inverse ? t.ink : t.onInk);
  return (
    <Svg width={size} height={size} viewBox="0 0 28 28">
      <Rect width={28} height={28} rx={9} fill={b} />
      <Rect x={9} y={9.5} width={3.2} height={8} rx={1.6} fill={e} />
      <Rect x={15.8} y={9.5} width={3.2} height={8} rx={1.6} fill={e} />
    </Svg>
  );
}

export function Lock({ size = 13, color }: { size?: number; color?: string }) {
  const t = useTheme();
  const c = color ?? t.ink;
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" accessibilityLabel="Enforced on Solana">
      <Rect x={5} y={11} width={14} height={10} rx={2} /><Path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </Svg>
  );
}

const glyphs = {
  check: 'M5 12.5l4.5 4.5L19 7.5', chat: 'M4 5h16v11H9l-5 4z', plug: 'M9 7V3M15 7V3M6 7h12v4a6 6 0 0 1-12 0zM12 17v4',
  out: 'M8 16L16 8M9 8h7v7', send: 'M12 19V5M6 11l6-6 6 6', link: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1',
  pause: 'M9 6v12M15 6v12', chev: 'M9 6l6 6-6 6', back: 'M15 6l-6 6 6 6', close: 'M6 6l12 12M18 6L6 18',
} as const;
export function G({ name, size = 20, color, width = 2.1 }: { name: keyof typeof glyphs | 'clock'; size?: number; color: string; width?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round">
      {name === 'clock' ? <><Circle cx={12} cy={12} r={8.5} /><Path d="M12 7.5V12l3 2" /></> : <Path d={glyphs[name]} />}
    </Svg>
  );
}

// ── controls ────────────────────────────────────────────────────────────────────────────────────

export function Meter({ used, of, height = 8 }: { used: number; of: number; height?: number }) {
  const t = useTheme();
  const pct = of > 0 ? Math.min(1, used / of) : 0;
  const w = useSharedValue(pct);
  useEffect(() => { w.value = withTiming(pct, { duration: 420, easing: ease.out }); }, [pct, w]);
  const st = useAnimatedStyle(() => ({ width: `${w.value * 100}%` }));
  return (
    <View accessibilityRole="progressbar" accessibilityLabel="Today's limit used" accessibilityValue={{ min: 0, max: of, now: used }}
      style={{ height, borderRadius: height / 2, backgroundColor: t.track, overflow: 'hidden' }}>
      <Animated.View style={[{ height, borderRadius: height / 2, backgroundColor: t.ink }, st]} />
    </View>
  );
}

export function Switch({ on, onChange, label, disabled }: { on: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  const t = useTheme();
  const x = useSharedValue(on ? 1 : 0);
  useEffect(() => { x.value = withSpring(on ? 1 : 0, spring.snappy); }, [on, x]);
  const knob = useAnimatedStyle(() => ({ transform: [{ translateX: x.value * 24 }] }));
  const track = useAnimatedStyle(() => ({ opacity: 1 }));
  return (
    <Pressable accessibilityRole="switch" accessibilityState={{ checked: on, disabled }} accessibilityLabel={label} disabled={disabled}
      onPress={() => { tap(); onChange(!on); }}>
      <Animated.View style={[{ width: 60, height: 36, borderRadius: 18, padding: 3, backgroundColor: on ? t.up : t.ink5, opacity: disabled ? 0.6 : 1 }, track]}>
        <Animated.View style={[{ width: 30, height: 30, borderRadius: 15, backgroundColor: '#FFFFFF', shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 3, shadowOffset: { width: 0, height: 1 } }, knob]} />
      </Animated.View>
    </Pressable>
  );
}

export function Choice({ on, disabled, onPress, children }: { on: boolean; disabled?: boolean; onPress: () => void; children: ReactNode }) {
  const t = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected: on, disabled }} disabled={disabled} onPress={() => { tap(); onPress(); }}
      style={({ pressed }) => ({ flex: 1, height: 50, borderRadius: 16, borderWidth: 1, borderColor: on ? t.ink : t.track2, backgroundColor: on ? t.ink : t.card,
        flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, opacity: disabled ? 0.35 : 1, transform: [{ scale: pressed ? 0.97 : 1 }] })}>
      {children}
    </Pressable>
  );
}

/** The big ink button at the bottom of a screen. */
export function Cta({ label, onPress, disabled, kind = 'ink' }: { label: string; onPress: () => void; disabled?: boolean; kind?: 'ink' | 'ghost' | 'danger' }) {
  const t = useTheme();
  const ink = kind === 'ink';
  return (
    <Pressable accessibilityRole="button" disabled={disabled} onPress={() => { tap(); onPress(); }}
      style={({ pressed }) => ({ height: ink ? 56 : 48, borderRadius: 18, backgroundColor: ink ? t.ink : 'transparent', alignItems: 'center', justifyContent: 'center', opacity: disabled ? 0.45 : pressed ? 0.85 : 1, transform: [{ scale: pressed ? 0.98 : 1 }] })}>
      <Text style={{ ...(ink ? F.bodySemi : F.bodyMed), fontSize: ink ? 17 : 16, color: ink ? t.onInk : kind === 'danger' ? t.dn : t.ink }}>{label}</Text>
    </Pressable>
  );
}

export function Small({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) {
  const t = useTheme();
  return (
    <Pressable accessibilityRole="button" disabled={disabled} onPress={() => { tap(); onPress(); }}
      style={({ pressed }) => ({ height: 40, paddingHorizontal: 14, borderRadius: 12, borderWidth: 1, borderColor: t.track2, backgroundColor: pressed ? t.press : t.card, alignItems: 'center', justifyContent: 'center', opacity: disabled ? 0.45 : 1 })}>
      <Text style={{ ...F.bodySemi, fontSize: 14, color: t.ink }}>{label}</Text>
    </Pressable>
  );
}

export function Box({ children, style, flat }: { children: ReactNode; style?: object; flat?: boolean }) {
  const t = useTheme();
  return <View style={[{ backgroundColor: flat ? t.soft : t.card, borderRadius: 20, overflow: 'hidden' }, style]}>{children}</View>;
}

export function refillText(at: number | null, now: number) {
  if (!at) return null;
  const m = Math.max(0, Math.round((at - now) / 60_000));
  return m >= 60 ? `Refills in ${Math.floor(m / 60)}h ${m % 60}m` : `Refills in ${m}m`;
}

export function ago(at: number, now: number) {
  const m = Math.round((now - at) / 60_000);
  if (m < 1) return 'now';
  if (m < 60) return `${m}m`;
  const h = Math.round(m / 60);
  return h < 24 ? `${h}h` : new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

/** "$5 / $20 today" with the lock, the meter, and when it refills. */
export function TodayCard({ v, showRefill = true }: { v: AgentView; showRefill?: boolean }) {
  const t = useTheme();
  return (
    <Box style={{ padding: 16, gap: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Text style={{ ...F.body, fontSize: 15, color: t.ink2 }}><Text style={{ ...F.bodyBold, color: t.ink }}>{usd(v.usedToday)}</Text>{` / ${usd(v.rules.daily)} today`}</Text>
        <Lock size={14} />
      </View>
      <Meter used={v.usedToday} of={v.rules.daily} />
      {showRefill && v.refillsAt != null && <Txt v="small" c="ink2">{refillText(v.refillsAt, v.now)}</Txt>}
    </Box>
  );
}

// ── a sheet over everything ─────────────────────────────────────────────────────────────────────

/** Rises on the sheet spring over the tab bar; drag the handle down (or tap outside) to close. */
export function Tray({ onClosed, children }: { onClosed: () => void; children: (close: () => void) => ReactNode }) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const h = useSharedValue(700);
  const y = useSharedValue(1200);
  const shown = useSharedValue(0);
  const finish = () => onClosed();
  const close = () => { y.value = withTiming(h.value + 40, { duration: 260, easing: ease.out }, (done) => { if (done) runOnJS(finish)(); }); };
  const pan = Gesture.Pan()
    .onUpdate((e) => { y.value = e.translationY > 0 ? e.translationY : -((-e.translationY * 120 * 0.55) / (120 + 0.55 * -e.translationY)); })
    .onEnd((e) => {
      if (e.translationY > h.value * 0.3 || e.velocityY > 800) y.value = withSpring(h.value + 40, { ...spring.flick, velocity: e.velocityY }, (done) => { if (done) runOnJS(finish)(); });
      else y.value = withSpring(0, { ...spring.sheet, velocity: e.velocityY });
    });
  const trayStyle = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
  const backStyle = useAnimatedStyle(() => ({ opacity: interpolate(y.value, [0, h.value], [1, 0], 'clamp') * shown.value }));
  return (
    <Modal transparent visible animationType="none" onRequestClose={close} statusBarTranslucent>
      <GestureHandlerRootView style={{ flex: 1 }}>
        <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.45)' }, backStyle]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityLabel="Close" />
        </Animated.View>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, justifyContent: 'flex-end' }} pointerEvents="box-none">
          <Animated.View
            onLayout={(e) => {
              h.value = e.nativeEvent.layout.height;
              if (!shown.value) { shown.value = 1; y.value = h.value + 40; y.value = withSpring(0, spring.sheet); }
            }}
            style={[{ marginHorizontal: 10, marginBottom: insets.bottom + 6, backgroundColor: t.card, borderRadius: 32, paddingHorizontal: 20, paddingBottom: 18,
              shadowColor: '#000', shadowOpacity: 0.35, shadowRadius: 30, shadowOffset: { width: 0, height: 18 } }, trayStyle]}>
            <GestureDetector gesture={pan}>
              <View style={{ paddingTop: 10, paddingBottom: 12, alignItems: 'center' }} accessibilityHint="Drag down to close">
                <View style={{ width: 40, height: 5, borderRadius: 3, backgroundColor: t.ink5 }} />
              </View>
            </GestureDetector>
            {children(close)}
          </Animated.View>
        </KeyboardAvoidingView>
      </GestureHandlerRootView>
    </Modal>
  );
}

// ── when a limit says no ────────────────────────────────────────────────────────────────────────

export function LimitReached({ v, e, onClosed }: { v: AgentView; e: AgentEvent; onClosed: () => void }) {
  const t = useTheme();
  return (
    <Tray onClosed={onClosed}>
      {(close) => (
        <View style={{ gap: 18 }}>
          <View style={{ alignItems: 'center', gap: 14, paddingTop: 6 }}>
            <View style={{ width: 76, height: 76, borderRadius: 38, backgroundColor: t.soft, alignItems: 'center', justifyContent: 'center' }}><Lock size={30} /></View>
            <Txt v="h2" style={{ textAlign: 'center' }}>Limit reached</Txt>
            <Txt v="body" c="ink2" style={{ textAlign: 'center', fontSize: 16, marginTop: -6 }}>{e.text}</Txt>
          </View>
          <Box flat style={{ padding: 16, gap: 10 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text style={{ ...F.body, fontSize: 15, color: t.ink2 }}><Text style={{ ...F.bodyBold, color: t.ink }}>{usd(v.usedToday)}</Text>{` / ${usd(v.rules.daily)} today`}</Text>
              <Txt v="body" c="ink2" style={{ fontSize: 14 }}>{refillText(v.refillsAt, v.now) ?? ''}</Txt>
            </View>
            <Meter used={v.usedToday} of={v.rules.daily} />
          </Box>
          {e.signature && (
            <Pressable onPress={() => void Linking.openURL(`https://solscan.io/tx/${e.signature}`)} style={{ flexDirection: 'row', alignItems: 'center', padding: 16, borderRadius: 18, backgroundColor: t.soft }}>
              <Txt v="bodyB" style={{ flex: 1, fontSize: 16 }}>View on Solana</Txt><G name="out" size={16} color={t.ink2} width={2.4} />
            </Pressable>
          )}
          <Cta label="OK" onPress={close} />
        </View>
      )}
    </Tray>
  );
}

// ── on the board ────────────────────────────────────────────────────────────────────────────────

export function AgentStrip() {
  const t = useTheme();
  const { view: v } = useAgent();
  if (!isSet(v)) return null;
  return (
    <Pressable onPress={() => { tap(); router.navigate('/agent'); }} style={({ pressed }) => ({ marginHorizontal: 18, marginTop: 6, marginBottom: 4, padding: 14, paddingHorizontal: 16, borderRadius: 20,
      backgroundColor: t.card, flexDirection: 'row', alignItems: 'center', gap: 12, transform: [{ scale: pressed ? 0.985 : 1 }] })}>
      <Glyph size={34} />
      <View style={{ flex: 1, gap: 8 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Txt v="bodyB">{v.status === 'paused' ? 'Agent · paused' : 'Agent'}</Txt>
          <Text style={{ ...F.body, fontSize: 15, color: t.ink2 }}><Text style={{ ...F.bodyBold, color: t.ink }}>{usd(leftToday(v))}</Text> left</Text>
        </View>
        <Meter used={v.usedToday} of={v.rules.daily} height={5} />
      </View>
    </Pressable>
  );
}

/** "$5 on" when the agent bet on this game today, "Watching" while a bet waits. */
export function AgentBadge({ gameId }: { gameId: string }) {
  const t = useTheme();
  const { view: v } = useAgent();
  if (!isSet(v)) return null;
  const mine = v.orders.filter((o) => o.gameId === gameId);
  const placed = mine.filter((o) => o.status === 'placed' && v.now - (o.placedAt ?? 0) < 24 * 3600_000).reduce((a, o) => a + o.amount, 0);
  const watching = mine.some((o) => o.status === 'waiting');
  if (!placed && !watching) return null;
  const fill = placed > 0;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, paddingLeft: 3, paddingRight: 9, height: 24, borderRadius: 12, borderWidth: 1,
      borderColor: fill ? t.ink : t.track2, backgroundColor: fill ? t.ink : 'transparent' }}>
      <Glyph size={17} inverse={fill} />
      <Text style={{ ...F.bodySemi, fontSize: 12, color: fill ? t.onInk : t.ink }}>{fill ? `${usd(placed)} on` : 'Watching'}</Text>
    </View>
  );
}

/** A toast when the agent places a bet or Solana stops one. Lives above the tab bar. */
export function AgentToast() {
  const insets = useSafeAreaInsets();
  const { view: v } = useAgent();
  const last = useRef<string | null>(null);
  const [show, setShow] = useState<AgentEvent | null>(null);
  const top = useMemo(() => v?.events.find((e) => e.kind === 'placed' || e.kind === 'blocked') ?? null, [v]);
  const y = useSharedValue(120);
  useEffect(() => {
    if (!top) return;
    if (last.current === null) { last.current = top.id; return; }
    if (top.id === last.current) return;
    last.current = top.id;
    setShow(top);
    y.value = withSpring(0, spring.sheet);
    const tm = setTimeout(() => { y.value = withTiming(140, { duration: 260, easing: ease.out }, (d) => { if (d) runOnJS(setShow)(null); }); }, 6000);
    return () => clearTimeout(tm);
  }, [top, y]);
  const st = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
  if (!show) return null;
  return (
    <Animated.View pointerEvents="box-none" style={[{ position: 'absolute', left: 16, right: 16, bottom: insets.bottom + 86 }, st]}>
      <View accessibilityRole="alert" style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, paddingHorizontal: 14, borderRadius: 18, backgroundColor: '#1F1F1F',
        shadowColor: '#000', shadowOpacity: 0.3, shadowRadius: 20, shadowOffset: { width: 0, height: 10 } }}>
        <Glyph size={30} bg="#FFFFFF" eye="#121110" />
        <Text style={{ ...F.bodySemi, flex: 1, fontSize: 14.5, color: '#FFFFFF' }}>{show.text}</Text>
        <Pressable onPress={() => { tap(); router.navigate(show.kind === 'placed' ? '/book' : '/agent'); }} style={{ padding: 8 }}>
          <Text style={{ ...F.bodySemi, fontSize: 14, color: '#FFFFFF' }}>View</Text>
        </Pressable>
      </View>
    </Animated.View>
  );
}

// ── asking, on a game ───────────────────────────────────────────────────────────────────────────

export function AskButton({ game, autoOpen }: { game: Game; autoOpen?: boolean }) {
  const t = useTheme();
  const { token, view } = useAgent();
  const [open, setOpen] = useState(false);
  const linkedNow = !!token && isSet(view);
  useEffect(() => { if (autoOpen && linkedNow) setOpen(true); }, [autoOpen, linkedNow]);
  const linked = !!token && isSet(view);
  return (
    <>
      <Pressable accessibilityRole="button" onPress={() => { tap(); if (linked) setOpen(true); else router.navigate('/agent'); }}
        style={({ pressed }) => ({ height: 52, borderRadius: 18, backgroundColor: t.ink, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, transform: [{ scale: pressed ? 0.98 : 1 }] })}>
        <Glyph size={22} inverse />
        <Text style={{ ...F.bodySemi, fontSize: 16, color: t.onInk }}>Ask your agent</Text>
      </Pressable>
      {open && <AskSheet game={game} onClosed={() => setOpen(false)} />}
    </>
  );
}

function AskSheet({ game, onClosed }: { game: Game; onClosed: () => void }) {
  const t = useTheme();
  const a = useAgent();
  const v = a.view!;
  const [text, setText] = useState('');
  const [chat, setChat] = useState<{ me: boolean; text: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const waiting = v.orders.filter((o) => o.gameId === game.id && o.status === 'waiting');
  // The side's name: soccer markets say "Yes" and keep the team in the title.
  const first = sides(game).find((x) => !x.draw);
  // An odds target a little longer than now, so the example reads as a real limit order.
  const example = first ? `Back ${shortName(first.name)} at ${oddsWord(Math.max(0.01, (first.m.price.buyYes ?? 0.5) - 0.05))} or better` : '';

  const send = async (q0 = text) => {
    const q = q0.trim();
    if (!q || busy) return;
    setChat((c) => [...c, { me: true, text: q }]); setText(''); setBusy(true);
    try { const r = await a.ask(game, q); setChat((c) => [...c, { me: false, text: r.reply }]); }
    catch (e) { setChat((c) => [...c, { me: false, text: e instanceof Error ? e.message : String(e) }]); }
    finally { setBusy(false); }
  };

  return (
    <Tray onClosed={onClosed}>
      {() => (
        <View style={{ gap: 16 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Glyph size={30} />
            <Txt v="bodyB" style={{ flex: 1, fontSize: 17 }}>Agent</Txt>
            <Txt v="body" c="ink2" style={{ fontSize: 14 }}>{`${usd(leftToday(v))} left`}</Txt>
          </View>
          <ScrollView style={{ maxHeight: 300 }} contentContainerStyle={{ gap: 10, minHeight: 110 }} keyboardShouldPersistTaps="handled">
            {chat.length === 0 && example !== '' && (
              <Pressable onPress={() => void send(example)} style={{ alignSelf: 'flex-start', paddingVertical: 11, paddingHorizontal: 15, borderRadius: 20, borderWidth: 1, borderStyle: 'dashed', borderColor: t.track2 }}>
                <Txt v="body" c="ink2" style={{ fontSize: 15 }}>{example}</Txt>
              </Pressable>
            )}
            {chat.map((m, i) => (
              <View key={i} style={{ alignSelf: m.me ? 'flex-end' : 'flex-start', maxWidth: '82%', paddingVertical: 11, paddingHorizontal: 15, backgroundColor: m.me ? t.ink : t.soft,
                borderTopLeftRadius: 20, borderTopRightRadius: 20, borderBottomLeftRadius: m.me ? 20 : 6, borderBottomRightRadius: m.me ? 6 : 20 }}>
                <Txt v="body" c={m.me ? 'onInk' : 'ink'} style={{ fontSize: 16, lineHeight: 21 }}>{m.text}</Txt>
              </View>
            ))}
          </ScrollView>
          {waiting.map((o) => {
            const mk = game.winner.find((x) => x.id === o.marketId);
            return (
              <View key={o.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, paddingLeft: 16, borderRadius: 18, borderWidth: 1, borderColor: t.track2 }}>
                <G name="clock" size={20} color={t.ink2} width={2} />
                <View style={{ flex: 1, gap: 1 }}>
                  <Txt v="bodyB">{`${o.pick} at ${oddsWord(o.below)} or better`}</Txt>
                  <Txt v="small" c="ink2" style={{ fontSize: 13 }}>{`${usd(o.amount)}${mk?.price.buyYes != null ? `, now ${oddsWord(mk.price.buyYes)}` : ''}`}</Txt>
                </View>
                <Small label="Cancel" onPress={() => void a.act('cancel', { orderId: o.id })} />
              </View>
            );
          })}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <TextInput value={text} onChangeText={setText} placeholder="Ask your agent" placeholderTextColor={t.ink3} returnKeyType="send" onSubmitEditing={() => void send()}
              accessibilityLabel="Message your agent" selectionColor={t.ink}
              style={{ flex: 1, height: 50, borderRadius: 25, backgroundColor: t.soft, paddingHorizontal: 18, ...F.body, fontSize: 16, color: t.ink }} />
            <Pressable accessibilityRole="button" accessibilityLabel="Send" disabled={busy || !text.trim()} onPress={() => void send()}
              style={{ width: 50, height: 50, borderRadius: 25, backgroundColor: t.ink, alignItems: 'center', justifyContent: 'center', opacity: busy || !text.trim() ? 0.4 : 1 }}>
              <G name="send" size={20} color={t.onInk} width={2.4} />
            </Pressable>
          </View>
        </View>
      )}
    </Tray>
  );
}
