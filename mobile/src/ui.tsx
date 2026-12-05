// Sesame's building blocks on iOS: type, cards, buttons, chips, the live dot, team logos, the door
// mark, game covers and odds bars. Everything takes its colours from the theme, so light and dark
// come for free.

import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import { Image } from 'expo-image';
import * as Haptics from 'expo-haptics';
import { type ReactNode, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, type TextStyle, View, type ViewStyle } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import Svg, { ClipPath, Defs, G, Path } from 'react-native-svg';
import type { Game, Team } from '../../lib/gd/types';
import { photo } from './api';
import { kindOf } from './format';
import { F, type Theme, useTheme } from './theme';

// ── type ────────────────────────────────────────────────────────────────────────────────────────

type Variant = 'hero' | 'h1' | 'h2' | 'h3' | 'title' | 'body' | 'bodyB' | 'small' | 'smallB' | 'label' | 'num' | 'numL';
const V: Record<Variant, TextStyle> = {
  hero: { ...F.display, fontSize: 40, lineHeight: 40, letterSpacing: -1.6 },
  h1: { ...F.display, fontSize: 32, lineHeight: 34, letterSpacing: -1.2 },
  h2: { ...F.display, fontSize: 24, lineHeight: 27, letterSpacing: -0.8 },
  h3: { ...F.displayBold, fontSize: 18, lineHeight: 22, letterSpacing: -0.3 },
  title: { ...F.displayBold, fontSize: 16, lineHeight: 20, letterSpacing: -0.15 },
  body: { ...F.body, fontSize: 15, lineHeight: 21 },
  bodyB: { ...F.bodySemi, fontSize: 15, lineHeight: 21 },
  small: { ...F.bodyMed, fontSize: 12.5, lineHeight: 17 },
  smallB: { ...F.bodyBold, fontSize: 12.5, lineHeight: 17 },
  label: { ...F.bodyBold, fontSize: 11, lineHeight: 14, letterSpacing: 0.9, textTransform: 'uppercase' },
  num: { ...F.display, fontSize: 18, letterSpacing: -0.4, fontVariant: ['tabular-nums'] },
  numL: { ...F.display, fontSize: 30, letterSpacing: -1, fontVariant: ['tabular-nums'] },
};
type Tint = 'ink' | 'ink2' | 'ink3' | 'ink4' | 'up' | 'dn' | 'onInk' | 'white';

export function Txt({ v = 'body', c = 'ink', style, lines, children }: { v?: Variant; c?: Tint; style?: TextStyle | TextStyle[]; lines?: number; children: ReactNode }) {
  const t = useTheme();
  const color = c === 'white' ? '#FFFFFF' : t[c];
  return <Text numberOfLines={lines} style={[V[v], { color }, style as TextStyle]}>{children}</Text>;
}

// ── surfaces and controls ───────────────────────────────────────────────────────────────────────

export function Card({ children, style, pad = 18 }: { children: ReactNode; style?: ViewStyle | ViewStyle[]; pad?: number }) {
  const t = useTheme();
  return <View style={[{ backgroundColor: t.card, borderRadius: 24, padding: pad }, shadow(t), style as ViewStyle]}>{children}</View>;
}

export const shadow = (t: Theme): ViewStyle => (t.dark ? {} : { shadowColor: t.shadow, shadowOpacity: 0.08, shadowRadius: 18, shadowOffset: { width: 0, height: 10 } });

export const tap = () => { void Haptics.selectionAsync(); };

export function Pill({ label, onPress, kind = 'ink', small, icon, disabled, style }: {
  label: string; onPress?: () => void; kind?: 'ink' | 'glass' | 'soft'; small?: boolean; icon?: ReactNode; disabled?: boolean; style?: ViewStyle;
}) {
  const t = useTheme();
  const bg = kind === 'ink' ? t.ink : kind === 'soft' ? t.soft : t.card;
  const fg = kind === 'ink' ? t.onInk : t.ink;
  return (
    <Pressable disabled={disabled} onPress={() => { tap(); onPress?.(); }} style={({ pressed }) => [{
      height: small ? 38 : 50, paddingHorizontal: small ? 15 : 22, borderRadius: 999, backgroundColor: bg, alignItems: 'center', justifyContent: 'center',
      flexDirection: 'row', gap: 8, opacity: disabled ? 0.45 : pressed ? 0.85 : 1, transform: [{ scale: pressed ? 0.98 : 1 }],
      borderWidth: kind === 'glass' ? StyleSheet.hairlineWidth : 0, borderColor: t.line,
    }, style]}>
      {icon}
      <Text style={{ ...F.displayBold, fontSize: small ? 13.5 : 15.5, color: fg, letterSpacing: -0.15 }}>{label}</Text>
    </Pressable>
  );
}

/** A row of choices, one picked: sports on the board, periods on the leaderboard. */
export function Seg<T extends string>({ items, value, onChange, counts }: { items: { key: T; label: string }[]; value: T; onChange: (k: T) => void; counts?: Partial<Record<T, number>> }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: 'row', gap: 2, padding: 4, borderRadius: 999, backgroundColor: t.dark ? 'rgba(255,255,255,0.08)' : 'rgba(18,17,16,0.06)', alignSelf: 'flex-start' }}>
      {items.map((it) => {
        const on = it.key === value;
        return (
          <Pressable key={it.key} onPress={() => { tap(); onChange(it.key); }} style={{ height: 34, paddingHorizontal: 14, borderRadius: 999, flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: on ? t.raise : 'transparent' }}>
            <Text style={{ ...F.bodySemi, fontSize: 13.5, color: on ? t.ink : t.ink3 }}>{it.label}</Text>
            {counts?.[it.key] != null && <Text style={{ ...F.bodySemi, fontSize: 12.5, color: t.ink4 }}>{counts[it.key]}</Text>}
          </Pressable>
        );
      })}
    </View>
  );
}

/** Live: three thin bars rising and falling, like a "now playing" signal (no pulsing dot). White
 *  over photos and video, ink on paper. Still bars when the phone asks for reduced motion. */
export function Dot({ size = 10, color }: { size?: number; color?: string }) {
  const t = useTheme();
  const c = color ?? t.ink;
  const reduce = useReducedMotion();
  const p = useSharedValue(0);
  useEffect(() => { if (!reduce) p.value = withRepeat(withTiming(1, { duration: 1200, easing: Easing.linear }), -1, false); }, [p, reduce]);
  const wave = (v: number, phase: number) => { 'worklet'; return (Math.sin((v + phase) * Math.PI * 2) + 1) / 2; };
  const b1 = useAnimatedStyle(() => ({ height: size * (0.35 + 0.65 * wave(p.value, 0)) }));
  const b2 = useAnimatedStyle(() => ({ height: size * (0.45 + 0.55 * wave(p.value, 0.33)) }));
  const b3 = useAnimatedStyle(() => ({ height: size * (0.3 + 0.7 * wave(p.value, 0.66)) }));
  const w = Math.max(2, Math.round(size * 0.2));
  const bar = { width: w, borderRadius: w, backgroundColor: c };
  return (
    <View style={{ height: size, flexDirection: 'row', alignItems: 'flex-end', gap: Math.max(1.5, size * 0.16) }} accessibilityLabel="Live">
      <Animated.View style={[bar, { height: size * 0.5 }, b1]} />
      <Animated.View style={[bar, { height: size }, b2]} />
      <Animated.View style={[bar, { height: size * 0.7 }, b3]} />
    </View>
  );
}

/** A chip over a photo: frosted glass, white type. */
export function GlassChip({ children, color }: { children: ReactNode; color?: string }) {
  return (
    <View style={{ borderRadius: 999, overflow: 'hidden', borderWidth: 1, borderColor: 'rgba(255,255,255,0.4)', backgroundColor: color }}>
      {!color && <BlurView intensity={30} tint="dark" style={StyleSheet.absoluteFill} />}
      <View style={{ height: 30, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', gap: 7 }}>{children}</View>
    </View>
  );
}

export function SectionHead({ sub, title, right, live }: { sub?: string; title: string; right?: ReactNode; live?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: 12, marginBottom: 14 }}>
      <View style={{ flex: 1, gap: 4 }}>
        {sub && <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>{live && <Dot />}<Txt v="small" c="ink2">{sub}</Txt></View>}
        <Txt v="h2">{title}</Txt>
      </View>
      {right}
    </View>
  );
}

// ── logos and marks ─────────────────────────────────────────────────────────────────────────────

export function TeamLogo({ t: team, size = 30 }: { t: Team; size?: number }) {
  const t = useTheme();
  const [broken, setBroken] = useState(false);
  const k = broken ? 'mono' : kindOf(team.logo);
  const w = k === 'flag' ? Math.round(size * 1.45) : size;
  if (k === 'mono') {
    const mono = (team.abbr || team.name.split(/[\s/]+/).map((x) => x[0]).join('')).slice(0, 3).toUpperCase();
    return (
      <View style={{ width: size, height: size, borderRadius: size, backgroundColor: team.color || t.ink, alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ ...F.display, fontSize: Math.max(9, size * 0.3), color: '#FFFFFF' }}>{mono}</Text>
      </View>
    );
  }
  return (
    <View style={{ width: w, height: size, borderRadius: k === 'flag' ? 5 : size, overflow: 'hidden', backgroundColor: k === 'crest' ? '#FFFFFF' : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
      <Image source={{ uri: team.logo! }} style={{ width: k === 'crest' ? size * 0.78 : w, height: k === 'crest' ? size * 0.78 : size }} contentFit={k === 'flag' ? 'cover' : 'contain'} onError={() => setBroken(true)} />
    </View>
  );
}

/** Sesame's mark: the arched door of the cave, open a crack. */
export function SesameMark({ size = 30, light }: { size?: number; light?: boolean }) {
  const t = useTheme();
  const door = light ? '#F5F3EF' : t.ink;
  return (
    <Svg width={Math.round((size * 36) / 55)} height={size} viewBox="14 5 36 55">
      <Defs><ClipPath id="arch"><Path d="M15 59V23A17 17 0 0 1 49 23V59Z" /></ClipPath></Defs>
      <G clipPath="url(#arch)">
        <Path d="M0 0H34.8L35.6 64H0Z" fill={door} />
        <Path d="M38.6 0H64V64H41.4Z" fill={door} />
      </G>
    </Svg>
  );
}

// ── covers ──────────────────────────────────────────────────────────────────────────────────────

const PHOTOS: Record<string, string[]> = {
  Basketball: ['ph-basketball.jpg', 'ph-court.jpg'],
  Soccer: ['ph-soccer.jpg', 'ph-soccer3.jpg', 'ph-stadium.jpg', 'ph-soccer4.jpg'],
  Football: ['ph-football.jpg'], Hockey: ['ph-hockey.jpg'],
  Tennis: ['ph-tennis2.jpg', 'ph-tennis.jpg', 'ph-tennis3.jpg', 'ph-tennis4.jpg', 'ph-tennis5.jpg'],
  Baseball: ['ph-stadium.jpg'], Cricket: ['ph-cricket.jpg', 'ph-cricket2.jpg'],
};

/** A live match's own broadcast frame (Twitch preview, YouTube thumbnail), else a sport photo. */
export function coverUri(g: Game, salt = 0): string | null {
  if (g.live && g.stream?.kind === 'twitch') return `https://static-cdn.jtvnw.net/previews-ttv/live_user_${g.stream.channel.toLowerCase()}-1280x720.jpg`;
  // YouTube keeps a broadcast's thumbnail after it ends, so finished and upcoming matches keep their picture.
  if (g.stream?.kind === 'youtube') return `https://i.ytimg.com/vi/${g.stream.channel}/${g.live ? 'maxresdefault_live' : 'maxresdefault'}.jpg`;
  const list = PHOTOS[g.sport];
  if (!list) return null;
  let h = salt;
  for (const c of g.id) h = (h * 31 + c.charCodeAt(0)) | 0;
  return photo(list[Math.abs(h) % list.length]);
}

export function Cover({ g, salt, shade = true, mark = true }: { g: Game; salt?: number; shade?: boolean; mark?: boolean }) {
  const uri = coverUri(g, salt);
  return (
    <View style={StyleSheet.absoluteFill}>
      {uri ? <Image source={{ uri }} style={StyleSheet.absoluteFill} contentFit="cover" transition={250} />
        : g.sport === 'Esports' ? (
          // No frame to show: the game's own artwork, blurred and darkened into a full backdrop.
          <View style={[StyleSheet.absoluteFill, { backgroundColor: '#121215', alignItems: 'center', justifyContent: 'center', paddingBottom: '30%' }]}>
            {g.image && <Image source={{ uri: g.image }} style={[StyleSheet.absoluteFill, { transform: [{ scale: 1.4 }] }]} contentFit="cover" blurRadius={38} />}
            <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(10,10,12,0.45)' }]} />
            {mark && g.image && <Image source={{ uri: g.image }} style={{ width: 96, height: 96, borderRadius: 24 }} contentFit="contain" />}
          </View>
        ) : <View style={[StyleSheet.absoluteFill, { backgroundColor: g.left.color || '#2B2A27' }]} />}
      {/* Darker at the top (chips) and the bottom (the sheet), clear in the middle where the picture is. */}
      {shade && <LinearGradient colors={['rgba(6,8,10,0.45)', 'rgba(6,8,10,0.08)', 'rgba(6,8,10,0.12)', 'rgba(6,8,10,0.62)']} locations={[0, 0.32, 0.55, 1]} style={StyleSheet.absoluteFill} />}
    </View>
  );
}

/** The market's chances as one bar: the favourite in ink (or team colour), the rest in greys. */
export function OddsBar({ parts, height = 6, onDark }: { parts: { pct: number | null; color?: string | null; draw?: boolean }[]; height?: number; onDark?: boolean }) {
  const t = useTheme();
  const total = parts.reduce((a, p) => a + (p.pct ?? 0), 0) || 1;
  return (
    <View style={{ flexDirection: 'row', height, borderRadius: height, overflow: 'hidden', gap: 2, backgroundColor: onDark ? 'rgba(255,255,255,0.2)' : t.track }}>
      {parts.map((p, i) => (
        <View key={i} style={{ width: `${((p.pct ?? 0) / total) * 100}%`, backgroundColor: p.draw ? (onDark ? 'rgba(255,255,255,0.45)' : t.ink5) : p.color || (i === 0 ? (onDark ? '#FFFFFF' : t.ink) : (onDark ? 'rgba(255,255,255,0.7)' : t.ink4)) }} />
      ))}
    </View>
  );
}

// ── icons ───────────────────────────────────────────────────────────────────────────────────────

type IconName = 'back' | 'play' | 'close' | 'check' | 'expand' | 'shrink' | 'home' | 'grid' | 'agent' | 'trade' | 'book' | 'trophy' | 'people' | 'chev' | 'search';
const P: Record<IconName, string> = {
  back: 'M15 6l-6 6 6 6', chev: 'M9 6l6 6-6 6', close: 'M6 6l12 12M18 6L6 18', check: 'M5 12.5l4.5 4.5L19 7.5',
  expand: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5', shrink: 'M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5',
  play: 'M7 4.5v15l12.5-7.5z',
  home: 'M4 10.5L12 4l8 6.5V20h-5.5v-5.5h-5V20H4z',
  grid: 'M4.5 4.5h6v6h-6zM13.5 4.5h6v6h-6zM4.5 13.5h6v6h-6zM13.5 13.5h6v6h-6z',
  agent: 'M9 4h6a5 5 0 015 5v6a5 5 0 01-5 5H9a5 5 0 01-5-5V9a5 5 0 015-5zM10 10v4M14 10v4',
  book: 'M5 4.5h11a3 3 0 013 3v12H8a3 3 0 01-3-3zM5 16.5a3 3 0 013-3h11M9 8.5h6',
  trade: 'M3.5 16.5l5.5-5.5 4 4 7.5-7.5M14.5 7.5h6v6',
  trophy: 'M8 4h8v5a4 4 0 01-8 0zM8 6H5a3 3 0 003 4M16 6h3a3 3 0 01-3 4M12 13v4M8.5 20h7M10 17h4',
  search: 'M11 4.5a6.5 6.5 0 110 13 6.5 6.5 0 010-13zM16 16l4.5 4.5',
  people: 'M9 5a3.5 3.5 0 110 7 3.5 3.5 0 010-7zM2.5 20a6.5 6.5 0 0113 0M16 5.2a3.5 3.5 0 010 6.6M18 14.2a6.5 6.5 0 013.5 5.8',
};
export function Icon({ name, size = 20, color, fill }: { name: IconName; size?: number; color: string; fill?: boolean }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill={fill ? color : 'none'} stroke={fill ? 'none' : color} strokeWidth={2.1} strokeLinecap="round" strokeLinejoin="round">
      <Path d={P[name]} />
    </Svg>
  );
}

// ── live prices ─────────────────────────────────────────────────────────────────────────────────

/** Put inside a price button: when the price moves it glows green (up) or red (down) and fades.
 *  The only motion Sesame makes on its own, and it always means the market just moved. */
export function Flash({ value, radius = 16 }: { value: number | null | undefined; radius?: number }) {
  const t = useTheme();
  const [prev, setPrev] = useState(value);
  const [dir, setDir] = useState<'up' | 'dn' | null>(null);
  const [n, setN] = useState(0);
  if (value !== prev) {
    if (value != null && prev != null && Math.abs(value - prev) >= 0.005) { setDir(value > prev ? 'up' : 'dn'); setN((k) => k + 1); }
    setPrev(value);
  }
  const o = useSharedValue(0);
  useEffect(() => { if (n) o.value = withSequence(withTiming(0.32, { duration: 120, easing: Easing.out(Easing.quad) }), withTiming(0, { duration: 1400, easing: Easing.out(Easing.quad) })); }, [n, o]);
  const st = useAnimatedStyle(() => ({ opacity: o.value }));
  return <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: radius, backgroundColor: dir === 'dn' ? t.dn : t.up }, st]} />;
}
