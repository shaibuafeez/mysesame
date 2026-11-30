// A number that rolls instead of jumping: each digit is a column of 0-9 that slides to its new
// value with the app's ease-out, so when a price moves only the digits that changed travel.
// Columns are keyed from the right ("9¢" → "10¢" adds a column instead of shuffling). Screen
// readers get the plain text.

import { useEffect } from 'react';
import { Text, type TextStyle, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { ease } from './motion';
import { F } from './theme';

const DIGITS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];

function Col({ d, lh, st }: { d: number; lh: number; st: TextStyle }) {
  const y = useSharedValue(-d * lh);
  useEffect(() => { y.value = withTiming(-d * lh, { duration: 340, easing: ease.out }); }, [d, lh, y]);
  const a = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
  return (
    <View style={{ height: lh, overflow: 'hidden' }}>
      <Animated.View style={a}>{DIGITS.map((x) => <Text key={x} style={[st, { lineHeight: lh, height: lh }]}>{x}</Text>)}</Animated.View>
    </View>
  );
}

export function Roll({ text, size, color, font = F.display }: { text: string; size: number; color: string; font?: TextStyle }) {
  const lh = Math.round(size * 1.2);
  const st: TextStyle = { ...font, fontSize: size, color, letterSpacing: -0.4, fontVariant: ['tabular-nums'] };
  const chars = [...text];
  return (
    <View style={{ flexDirection: 'row', height: lh }} accessible accessibilityLabel={text}>
      {chars.map((ch, i) => {
        const k = chars.length - i;
        return /\d/.test(ch) ? <Col key={`d${k}`} d={Number(ch)} lh={lh} st={st} /> : <Text key={`s${k}${ch}`} style={[st, { lineHeight: lh }]}>{ch}</Text>;
      })}
    </View>
  );
}
