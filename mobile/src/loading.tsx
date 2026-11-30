// While a screen loads: Sesame's door easing ajar and shut, the vermilion light widening as it
// opens, over softly pulsing outlines of the cards about to arrive.

import { useEffect } from 'react';
import { type DimensionValue, View, type ViewStyle } from 'react-native';
import Animated, { Easing, interpolate, useAnimatedProps, useAnimatedStyle, useSharedValue, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import Svg, { Circle, ClipPath, Defs, G, Path, RadialGradient, Stop } from 'react-native-svg';
import { useTheme } from './theme';
import { Card } from './ui';

const APath = Animated.createAnimatedComponent(Path);
const ease = Easing.bezier(0.65, 0, 0.35, 1);

/** The door mark, opening and closing. Used where a whole screen or card is waiting. */
export function DoorLoader({ size = 56 }: { size?: number }) {
  const t = useTheme();
  const x = useSharedValue(0);
  useEffect(() => {
    x.value = withRepeat(withSequence(
      withTiming(0, { duration: 220 }), withTiming(9, { duration: 700, easing: ease }),
      withTiming(9, { duration: 220 }), withTiming(0, { duration: 700, easing: ease }),
    ), -1);
  }, [x]);
  const leaf = useAnimatedProps(() => ({ d: `M${38.6 + x.value} 0H${64 + x.value}V64H${41.4 + x.value}Z` }));
  const glow = useAnimatedStyle(() => ({ opacity: interpolate(x.value, [0, 9], [0.2, 1]), transform: [{ scale: interpolate(x.value, [0, 9], [0.85, 1.15]) }] }));
  return (
    <View accessibilityRole="progressbar" accessibilityLabel="Loading" style={{ width: size * 1.8, height: size * 1.8, alignItems: 'center', justifyContent: 'center' }}>
      <Animated.View style={[{ position: 'absolute', width: size * 1.8, height: size * 1.8 }, glow]}>
        <Svg width="100%" height="100%" viewBox="0 0 100 100">
          <Defs><RadialGradient id="doorglow" cx="50%" cy="50%" r="50%"><Stop offset="0" stopColor="#E8461F" stopOpacity="0.38" /><Stop offset="1" stopColor="#E8461F" stopOpacity="0" /></RadialGradient></Defs>
          <Circle cx="50" cy="50" r="50" fill="url(#doorglow)" />
        </Svg>
      </Animated.View>
      <Svg width={Math.round((size * 36) / 55)} height={size} viewBox="14 5 36 55">
        <Defs><ClipPath id="loadarch"><Path d="M15 59V23A17 17 0 0 1 49 23V59Z" /></ClipPath></Defs>
        <G clipPath="url(#loadarch)">
          <Path d="M30 0H64V64H30Z" fill="#E8461F" />
          <Path d="M0 0H34.8L35.6 64H0Z" fill={t.ink} />
          <APath animatedProps={leaf} fill={t.ink} />
        </G>
      </Svg>
    </View>
  );
}

/** A softly pulsing block standing in for content. */
export function Sk({ w = '100%', h = 14, r = 8, style }: { w?: DimensionValue; h?: number; r?: number; style?: ViewStyle }) {
  const t = useTheme();
  const o = useSharedValue(1);
  useEffect(() => { o.value = withRepeat(withTiming(0.45, { duration: 850, easing: Easing.inOut(Easing.quad) }), -1, true); }, [o]);
  const st = useAnimatedStyle(() => ({ opacity: o.value }));
  return <Animated.View style={[{ width: w, height: h, borderRadius: r, backgroundColor: t.track }, st, style]} />;
}

/** The big game card or a page header, waiting: a block with the door in the middle. */
export function SkHero({ height = 440, radius = 30, style }: { height?: number; radius?: number; style?: ViewStyle }) {
  const t = useTheme();
  return (
    <View style={[{ height, borderRadius: radius, backgroundColor: t.dark ? '#141414' : '#ECE9E3', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }, style]}>
      <DoorLoader size={58} />
    </View>
  );
}

/** List rows, waiting. */
export function SkRows({ n = 4 }: { n?: number }) {
  const t = useTheme();
  return (
    <Card pad={0} style={{ overflow: 'hidden' }}>
      {Array.from({ length: n }, (_, i) => (
        <View key={i} style={{ flexDirection: 'row', gap: 12, padding: 14, alignItems: 'center', borderTopWidth: i ? 1 : 0, borderTopColor: t.line }}>
          <Sk w={52} h={52} r={15} />
          <View style={{ flex: 1, gap: 8 }}><Sk w={90} h={10} /><Sk w="70%" h={14} /><Sk w="55%" h={14} /></View>
        </View>
      ))}
    </Card>
  );
}

/** Question cards, waiting. */
export function SkCards({ n = 3 }: { n?: number }) {
  return (
    <View style={{ gap: 12 }}>
      {Array.from({ length: n }, (_, i) => (
        <Card key={i} style={{ gap: 14 }}>
          <View style={{ flexDirection: 'row', gap: 12 }}><Sk w={44} h={44} r={13} /><View style={{ flex: 1, gap: 8 }}><Sk h={15} /><Sk w="60%" h={15} /></View></View>
          <View style={{ gap: 10 }}><Sk w="86%" h={12} /><Sk w="72%" h={12} /><Sk w="58%" h={12} /></View>
        </Card>
      ))}
    </View>
  );
}
