// A number whose changed digits glide (from Yosuku's phone app): the old digit drifts out and fades while the new
// one drifts in and settles. Up moves rise from below, down moves fall from above; several changed digits follow
// each other from the right. Unchanged digits stay still, and tabular figures keep the width steady.

import { memo, useEffect, useRef, useState } from 'react';
import { Text, View, type TextStyle } from 'react-native';
import Animated, { cancelAnimation, Easing, ReduceMotion, useAnimatedStyle, useSharedValue, withDelay, withSequence, withTiming } from 'react-native-reanimated';

const GLIDE = { duration: 650, easing: Easing.bezier(0.33, 1, 0.68, 1), reduceMotion: ReduceMotion.System };
const FADE_OUT = { duration: 420, easing: Easing.bezier(0.33, 1, 0.68, 1), reduceMotion: ReduceMotion.System };
/** How far a digit travels, as a share of the line: enough to read as a roll, short enough to stay soft. */
const TRAVEL = 0.5;
const STAGGER = 45;

type Layers = { digits: [number, number]; front: 0 | 1; n: number; dir: 1 | -1 };

const Column = memo(function Column({ d, dir, lh, style, delay }: { d: number; dir: 1 | -1; lh: number; style: TextStyle; delay: number }) {
  const [s, setS] = useState<Layers>({ digits: [d, d], front: 0, n: 0, dir: 1 });
  const shown = useRef(d);
  const y0 = useSharedValue(0), o0 = useSharedValue(1);
  const y1 = useSharedValue(0), o1 = useSharedValue(0);

  // 1. A new digit: hide the back layer, then write the digit into it.
  useEffect(() => {
    if (d === shown.current) return;
    shown.current = d;
    setS((p) => {
      const back = (1 - p.front) as 0 | 1;
      const o = back === 0 ? o0 : o1;
      cancelAnimation(o); o.value = 0;
      const digits: [number, number] = [...p.digits] as [number, number];
      digits[back] = d;
      return { digits, front: p.front, n: p.n + 1, dir };
    });
  }, [d, dir, o0, o1]);

  // 2. Once it is on screen (still invisible), glide it in and the old one out, then swap roles.
  useEffect(() => {
    if (s.n === 0) return;
    const back = (1 - s.front) as 0 | 1;
    const [yIn, oIn, yOut, oOut] = back === 0 ? [y0, o0, y1, o1] : [y1, o1, y0, o0];
    const from = lh * TRAVEL * s.dir;
    yIn.value = withSequence(withTiming(from, { duration: 0 }), withDelay(delay, withTiming(0, GLIDE)));
    oIn.value = withDelay(delay, withTiming(1, GLIDE));
    yOut.value = withDelay(delay, withTiming(-from, GLIDE));
    oOut.value = withDelay(delay, withTiming(0, FADE_OUT));
    setS((p) => (p.n === s.n ? { ...p, front: back } : p));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s.n]);

  const a0 = useAnimatedStyle(() => ({ opacity: o0.value, transform: [{ translateY: y0.value }] }));
  const a1 = useAnimatedStyle(() => ({ opacity: o1.value, transform: [{ translateY: y1.value }] }));
  const text = [style, { height: lh, lineHeight: lh }];
  return (
    <View style={{ height: lh, overflow: 'hidden' }}>
      {/* The widest digit holds the column's width; both layers sit on top of it. */}
      <Text allowFontScaling={false} style={[text, { opacity: 0 }]}>0</Text>
      <Animated.View style={[{ position: 'absolute', left: 0, right: 0, top: 0 }, a0]}>
        <Text allowFontScaling={false} style={text}>{s.digits[0]}</Text>
      </Animated.View>
      <Animated.View style={[{ position: 'absolute', left: 0, right: 0, top: 0 }, a1]}>
        <Text allowFontScaling={false} style={text}>{s.digits[1]}</Text>
      </Animated.View>
    </View>
  );
});

export function Rolling({ text, style, lineHeight, a11y }: { text: string; style: TextStyle; lineHeight: number; a11y?: string }) {
  const chars = text.split('');
  // Which way the number moved decides which way its digits travel.
  const num = Number(text.replace(/[^0-9.]/g, '')) || 0;
  const last = useRef(num);
  const dir = useRef<1 | -1>(1);
  if (num !== last.current) { dir.current = num > last.current ? 1 : -1; last.current = num; }

  // Changed digits follow each other from the right.
  const prev = useRef(chars);
  const changed: number[] = [];
  for (let i = chars.length - 1, k = 0; i >= 0; i--) {
    const j = prev.current.length - (chars.length - i);
    if (/\d/.test(chars[i]) && prev.current[j] !== chars[i]) changed[i] = k++;
  }
  useEffect(() => { prev.current = chars; });

  return (
    <View accessible accessibilityRole="text" accessibilityLabel={a11y ?? text} style={{ flexDirection: 'row', height: lineHeight, overflow: 'hidden' }}>
      {chars.map((ch, i) => {
        const key = `${chars.length - i}`;
        return /\d/.test(ch)
          ? <Column key={key} d={Number(ch)} dir={dir.current} lh={lineHeight} style={style} delay={(changed[i] ?? 0) * STAGGER} />
          : <Text key={key + ch} allowFontScaling={false} style={[style, { height: lineHeight, lineHeight }]}>{ch}</Text>;
      })}
    </View>
  );
}
