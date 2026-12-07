// The tab bar: a frosted capsule floating above the content. An ink pill springs to the tab you
// pick; the Live tab breathes a small ink dot while games are in play. Like iOS 26's Liquid Glass
// bars, it narrows and drops its labels while you scroll down into content and comes back as you
// scroll up or change tab (src/barScroll.ts drives it).

import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { BlurView } from 'expo-blur';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { interpolate, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Board } from '../../lib/gd/types';
import { usePoll } from './api';
import { barCompact, spring } from './motion';
import { F, useTheme } from './theme';
import { Dot, Icon, tap } from './ui';

const ICON: Record<string, 'home' | 'grid' | 'agent' | 'trade' | 'book' | 'people'> = { index: 'home', markets: 'grid', agent: 'agent', trade: 'trade', book: 'book', leaders: 'people' };
const LABEL: Record<string, string> = { index: 'Live', markets: 'Markets', agent: 'Agent', trade: 'Trade', book: 'My bets', leaders: 'People' };
const INSET = 54; // how far each side draws in when compact

export function TabBar({ state, navigation }: BottomTabBarProps) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const [w, setW] = useState(0);
  const { data } = usePoll<Board>('/api/gd/board', 30_000);
  const live = (data?.games ?? []).filter((g) => g.live).length;
  const n = state.routes.length;
  const idx = useSharedValue(state.index);
  useEffect(() => {
    idx.value = withSpring(state.index, spring.move);
    barCompact.value = withSpring(0, spring.snappy);
  }, [state.index, idx]);

  const bar = useAnimatedStyle(() => ({
    marginHorizontal: interpolate(barCompact.value, [0, 1], [0, INSET]),
    height: interpolate(barCompact.value, [0, 1], [64, 50]),
  }));
  const pill = useAnimatedStyle(() => {
    const inner = w - 2 * interpolate(barCompact.value, [0, 1], [0, INSET]) - 8;
    const cell = inner / n;
    return { width: cell, height: interpolate(barCompact.value, [0, 1], [56, 42]), transform: [{ translateX: idx.value * cell }] };
  });
  const label = useAnimatedStyle(() => ({
    opacity: interpolate(barCompact.value, [0, 0.5], [1, 0], 'clamp'),
    height: interpolate(barCompact.value, [0, 1], [14, 0]),
  }));

  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 18, paddingBottom: Math.max(insets.bottom - 8, 12) }}>
      <View onLayout={(e) => setW(e.nativeEvent.layout.width)}>
        <Animated.View style={[{ borderRadius: 32, overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth, borderColor: t.dark ? 'rgba(255,255,255,0.12)' : 'rgba(18,17,16,0.08)',
          shadowColor: '#000', shadowOpacity: t.dark ? 0.6 : 0.16, shadowRadius: 24, shadowOffset: { width: 0, height: 12 } }, bar]}>
          <BlurView intensity={70} tint={t.dark ? 'dark' : 'light'} style={StyleSheet.absoluteFill} />
          <View style={[StyleSheet.absoluteFill, { backgroundColor: t.dark ? 'rgba(20,20,22,0.55)' : 'rgba(255,255,255,0.55)' }]} />
          {w > 0 && <Animated.View style={[{ position: 'absolute', top: 4, left: 4, borderRadius: 28, backgroundColor: t.ink }, pill]} />}
          <View style={{ flex: 1, flexDirection: 'row', padding: 4 }}>
            {state.routes.map((r, i) => {
              const on = state.index === i;
              const color = on ? t.onInk : t.ink3;
              return (
                <Pressable key={r.key} accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={LABEL[r.name] ?? r.name}
                  onPress={() => {
                    tap();
                    const e = navigation.emit({ type: 'tabPress', target: r.key, canPreventDefault: true });
                    if (!on && !e.defaultPrevented) navigation.navigate(r.name, r.params);
                  }}
                  style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 2 }}>
                  <View>
                    <Icon name={ICON[r.name] ?? 'home'} size={21} color={color} />
                    {r.name === 'index' && live > 0 && <View style={{ position: 'absolute', top: -2, right: -5 }}><Dot size={8} /></View>}
                  </View>
                  <Animated.Text numberOfLines={1} style={[{ ...(on ? F.bodyBold : F.bodySemi), fontSize: 10.5, color, overflow: 'hidden' }, label]}>{LABEL[r.name] ?? r.name}</Animated.Text>
                </Pressable>
              );
            })}
          </View>
        </Animated.View>
      </View>
    </View>
  );
}
