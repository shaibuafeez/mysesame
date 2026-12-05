// First run: four full-bleed photos, one line each, swiped like a story. Two ways in, always in
// reach: practice money (live games, pretend $100, no sign-in) or just look around. Shown once.

import AsyncStorage from '@react-native-async-storage/async-storage';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { FlatList, Pressable, Text, useWindowDimensions, View, type ViewToken } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { usePractice } from '../src/practice';
import { F } from '../src/theme';
import { SesameMark, tap } from '../src/ui';

export const ONBOARDED = 'sesame.onboarded';

const SLIDES = [
  { key: 'watch', img: require('../assets/onboarding/1-call.jpg'), title: 'Bet on the game\nyou are watching.', sub: 'Real games, live prices.' },
  { key: 'win', img: require('../assets/onboarding/2-win.jpg'), title: 'Call it right,\nget paid.', sub: 'Cash out any time at the live price.' },
  { key: 'together', img: require('../assets/onboarding/3-anywhere.jpg'), title: 'Watch together.\nCopy any bet.', sub: 'A live room for every game.' },
  { key: 'yours', img: require('../assets/onboarding/4-custody.jpg'), title: 'Your money,\nalways yours.', sub: 'Only you can withdraw.' },
] as const;

export default function Onboarding() {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const practice = usePractice();
  const [i, setI] = useState(0);
  const list = useRef<FlatList>(null);
  const seen = useRef(({ viewableItems }: { viewableItems: ViewToken[] }) => {
    const n = viewableItems[0]?.index;
    if (typeof n === 'number') setI(n);
  }).current;

  const finish = async (withPractice: boolean) => {
    tap();
    if (withPractice) practice.start();
    await AsyncStorage.setItem(ONBOARDED, '1');
    router.replace('/');
  };
  const s = SLIDES[i];

  return (
    <View style={{ flex: 1, backgroundColor: '#000000' }}>
      <FlatList
        ref={list}
        data={SLIDES}
        keyExtractor={(x) => x.key}
        horizontal pagingEnabled bounces={false}
        showsHorizontalScrollIndicator={false}
        onViewableItemsChanged={seen}
        viewabilityConfig={{ itemVisiblePercentThreshold: 60 }}
        renderItem={({ item }) => (
          <View style={{ width, height }}>
            <Image source={item.img} style={{ position: 'absolute', inset: 0 }} contentFit="cover" transition={250} accessible={false} />
            <LinearGradient colors={['rgba(0,0,0,0.45)', 'rgba(0,0,0,0)', 'rgba(0,0,0,0.25)', '#000000']} locations={[0, 0.22, 0.48, 0.86]} style={{ position: 'absolute', inset: 0 }} />
          </View>
        )}
      />

      <View pointerEvents="box-none" style={{ position: 'absolute', top: insets.top + 8, left: 20, right: 20, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <SesameMark size={30} light />
        <Pressable accessibilityRole="button" onPress={() => void finish(false)} hitSlop={12}>
          <Text style={{ ...F.bodySemi, fontSize: 16, color: 'rgba(255,255,255,0.85)' }}>Skip</Text>
        </Pressable>
      </View>

      <View pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 22, paddingBottom: insets.bottom + 18, gap: 22 }}>
        <Animated.View key={s.key} entering={FadeIn.duration(260)} style={{ gap: 10 }}>
          <Text accessibilityRole="header" style={{ ...F.display, fontSize: 40, lineHeight: 43, letterSpacing: -1.4, color: '#FFFFFF' }}>{s.title}</Text>
          <Text style={{ ...F.bodyMed, fontSize: 17, lineHeight: 23, color: 'rgba(255,255,255,0.78)' }}>{s.sub}</Text>
        </Animated.View>
        <View style={{ flexDirection: 'row', gap: 6 }} accessibilityLabel={`Page ${i + 1} of ${SLIDES.length}`}>
          {SLIDES.map((x, n) => (
            <Pressable key={x.key} onPress={() => list.current?.scrollToIndex({ index: n })} hitSlop={8}
              style={{ height: 4, width: n === i ? 22 : 8, borderRadius: 2, backgroundColor: n === i ? '#FFFFFF' : 'rgba(255,255,255,0.35)' }} />
          ))}
        </View>
        <View style={{ gap: 10 }}>
          <Pressable accessibilityRole="button" onPress={() => void finish(true)}
            style={({ pressed }) => ({ height: 56, borderRadius: 28, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', transform: [{ scale: pressed ? 0.98 : 1 }] })}>
            <Text style={{ ...F.bodyBold, fontSize: 17, color: '#000000' }}>Try with practice money</Text>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={() => void finish(false)}
            style={({ pressed }) => ({ height: 52, borderRadius: 26, backgroundColor: 'rgba(255,255,255,0.14)', alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.8 : 1 })}>
            <Text style={{ ...F.bodySemi, fontSize: 16, color: '#FFFFFF' }}>Just look around</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}
