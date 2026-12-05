// Slide to confirm (from Yosuku's phone app): a trade is one slide instead of a button. An ink pill with a white
// knob; the fill behind the knob grows with the thumb in the side's colour (green for long, red for short). Past
// 85% it snaps to the end with a tap and confirms; let go earlier and it springs back with nothing sent.
// VoiceOver users double-tap to confirm. With reduced motion the shine stops.

import * as Haptics from 'expo-haptics';
import { useCallback, useEffect, useRef, useState } from 'react';
import { PanResponder, View, type LayoutChangeEvent } from 'react-native';
import Animated, { Easing, ReduceMotion, cancelAnimation, interpolate, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withSpring, withTiming } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { F, useTheme } from './theme';

const H = 54;
const K = 46;
const PAD = 4;
const KNOB = '#FFFFFF';
const SNAP = 0.85;
const BACK = { duration: 420, dampingRatio: 1, reduceMotion: ReduceMotion.System };
const SNAP_TO_END = { duration: 240, dampingRatio: 1, reduceMotion: ReduceMotion.System };

const fraction = (startP: number, dx: number, run: number) => {
  'worklet';
  if (!(run > 0)) return 0;
  const p = startP + dx / run;
  return Math.min(1, Math.max(0, Number.isFinite(p) ? p : 0));
};
const labelOpacity = (p: number) => {
  'worklet';
  return Math.max(0, Math.min(1, 1 - p * 1.6));
};

export function SlideToConfirm({ label, a11yLabel, color, onConfirm, disabled = false }: {
  /** What the track says, e.g. "Slide to go long". */
  label: string;
  /** What VoiceOver says the slide does, e.g. "Long SOL $10 at 5 times". */
  a11yLabel: string;
  /** The fill colour: the theme's up green or down red. */
  color: string;
  onConfirm: () => void;
  disabled?: boolean;
}) {
  const t = useTheme();
  const reduce = useReducedMotion();
  const [w, setW] = useState(0);
  const run = Math.max(1, w - K - PAD * 2);
  const x = useSharedValue(0);
  const runV = useSharedValue(run);
  useEffect(() => { runV.value = run; }, [run, runV]);
  const shine = useSharedValue(0);
  const startP = useRef(0);
  const live = useRef({ disabled, run, onConfirm });
  live.current = { disabled, run, onConfirm };

  useEffect(() => {
    if (reduce || disabled || !w) { cancelAnimation(shine); shine.value = 0; return; }
    shine.value = 0;
    shine.value = withRepeat(withTiming(1, { duration: 2600, easing: Easing.linear }), -1, false);
  }, [reduce, disabled, w, shine]);

  const settle = useCallback((to: 'end' | 'start') => {
    x.value = to === 'end' ? withSpring(live.current.run, SNAP_TO_END) : withSpring(0, BACK);
  }, [x]);

  const confirm = useCallback(() => {
    if (live.current.disabled) return;
    settle('end');
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    live.current.onConfirm();
    // If the tray stays open (a refusal), the knob comes back.
    setTimeout(() => settle('start'), 500);
  }, [settle]);

  const pan = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => !live.current.disabled,
    onMoveShouldSetPanResponder: (_e, g) => !live.current.disabled && Math.abs(g.dx) > 2,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: () => { startP.current = live.current.run ? x.value / live.current.run : 0; void Haptics.selectionAsync(); },
    onPanResponderMove: (_e, g) => { x.value = fraction(startP.current, g.dx, live.current.run) * live.current.run; },
    onPanResponderRelease: (_e, g) => { if (fraction(startP.current, g.dx, live.current.run) >= SNAP) confirm(); else settle('start'); },
    onPanResponderTerminate: () => settle('start'),
  })).current;

  const knob = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  const fill = useAnimatedStyle(() => ({ width: x.value + K + PAD * 2, opacity: interpolate(x.value, [0, 10], [0, 1], 'clamp') }));
  const words = useAnimatedStyle(() => ({ opacity: labelOpacity(runV.value > 1 ? x.value / runV.value : 0) }));
  const band = useAnimatedStyle(() => ({ transform: [{ translateX: interpolate(shine.value, [0, 1], [-90, w + 20]) }] }));
  const bandInner = useAnimatedStyle(() => ({ transform: [{ translateX: -interpolate(shine.value, [0, 1], [-90, w + 20]) }] }));

  const ink = t.inkbox;
  const textStyle = { ...F.bodyBold, fontSize: 16, letterSpacing: -0.2, color: '#FFFFFF' } as const;
  const onLayout = (e: LayoutChangeEvent) => setW(Math.round(e.nativeEvent.layout.width));

  return (
    <View onLayout={onLayout} {...(disabled ? {} : pan.panHandlers)}
      accessible accessibilityRole="button" accessibilityLabel={a11yLabel} accessibilityHint={disabled ? undefined : 'Double-tap to confirm'}
      accessibilityState={{ disabled }} accessibilityActions={[{ name: 'activate' }]}
      onAccessibilityAction={(e) => { if (e.nativeEvent.actionName === 'activate') confirm(); }}
      style={{ height: H, borderRadius: H / 2, backgroundColor: ink, overflow: 'hidden', opacity: disabled ? 0.45 : 1 }}>
      <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: 0, top: 0, bottom: 0, borderRadius: H / 2, backgroundColor: color }, fill]} />
      <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: K + PAD, right: 0, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' }, words]}>
        <Animated.Text numberOfLines={1} style={[textStyle, { opacity: reduce ? 1 : 0.62 }]}>{label}</Animated.Text>
      </Animated.View>
      {!reduce && w > 0 ? (
        <Animated.View pointerEvents="none" style={[{ position: 'absolute', top: 0, bottom: 0, left: 0, width: 70, overflow: 'hidden' }, band, words]}>
          <Animated.View style={[{ position: 'absolute', top: 0, bottom: 0, left: K + PAD, width: w - K - PAD, alignItems: 'center', justifyContent: 'center' }, bandInner]}>
            <Animated.Text numberOfLines={1} style={textStyle}>{label}</Animated.Text>
          </Animated.View>
        </Animated.View>
      ) : null}
      <Animated.View pointerEvents="none" style={[{ position: 'absolute', top: PAD, left: PAD, width: K, height: K, borderRadius: K / 2, backgroundColor: KNOB, alignItems: 'center', justifyContent: 'center',
        shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 6, shadowOffset: { width: 0, height: 3 } }, knob]}>
        <Svg width={18} height={18} viewBox="0 0 24 24" fill="none">
          <Path d="M5 12h13M13 6l6 6-6 6" stroke={ink} strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" />
        </Svg>
      </Animated.View>
    </View>
  );
}
