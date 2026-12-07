// A stepped slider (from Yosuku's phone app), for leverage on the trade tray: drag the knob or tap the track; it
// snaps to whole steps with a light tick on each. VoiceOver reads it as adjustable and steps it with a swipe.

import * as Haptics from 'expo-haptics';
import { useEffect, useMemo, useRef, useState } from 'react';
import { PanResponder, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { spring } from './motion';
import { useTheme } from './theme';

const KNOB = 28;

export function Slider({ value, min = 1, max, onChange, label }: { value: number; min?: number; max: number; onChange: (n: number) => void; label: string }) {
  const t = useTheme();
  const [w, setW] = useState(0);
  const steps = Math.max(1, max - min);
  const frac = (v: number) => (Math.min(max, Math.max(min, v)) - min) / steps;
  const x = useSharedValue(0);
  const last = useRef(value);
  const start = useRef(0);
  useEffect(() => { if (w > 0) x.value = withSpring(frac(value) * (w - KNOB), spring.move); }, [value, w]); // eslint-disable-line react-hooks/exhaustive-deps

  const valueAt = (px: number) => Math.round(min + (Math.min(Math.max(0, px), w - KNOB) / Math.max(1, w - KNOB)) * steps);
  const set = (n: number) => { if (n !== last.current) { last.current = n; void Haptics.selectionAsync(); onChange(n); } };
  last.current = value;

  const pan = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: (e) => { start.current = e.nativeEvent.locationX - KNOB / 2; set(valueAt(start.current)); },
    onPanResponderMove: (_e, g) => { const px = start.current + g.dx; x.value = Math.min(Math.max(0, px), w - KNOB); set(valueAt(px)); },
    onPanResponderRelease: () => { x.value = withSpring(frac(last.current) * (w - KNOB), spring.move); },
  }), [w, min, max]); // eslint-disable-line react-hooks/exhaustive-deps

  const knob = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  const fill = useAnimatedStyle(() => ({ width: x.value + KNOB / 2 }));
  return (
    <View onLayout={(e) => setW(e.nativeEvent.layout.width)} {...pan.panHandlers} style={{ height: 36, justifyContent: 'center' }}
      accessible accessibilityRole="adjustable" accessibilityLabel={label} accessibilityValue={{ text: `${value} times` }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => { if (e.nativeEvent.actionName === 'increment') onChange(Math.min(max, value + 1)); if (e.nativeEvent.actionName === 'decrement') onChange(Math.max(min, value - 1)); }}>
      <View pointerEvents="none" style={{ height: 6, borderRadius: 3, backgroundColor: t.track, overflow: 'hidden' }}>
        <Animated.View style={[{ height: 6, backgroundColor: t.ink }, fill]} />
      </View>
      <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: 0, width: KNOB, height: KNOB, borderRadius: KNOB / 2, backgroundColor: t.ink,
        borderWidth: 3, borderColor: t.card, shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 6, shadowOffset: { width: 0, height: 3 } }, knob]} />
    </View>
  );
}
