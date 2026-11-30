// Drives the tab bar's Liquid Glass compaction from a screen's scroll: compact while scrolling
// down into content, full again on scrolling up or near the top. Attach the returned handler to
// an Animated.ScrollView / Animated.FlatList (onScroll, scrollEventThrottle 16).

import { useAnimatedScrollHandler, useSharedValue, withSpring } from 'react-native-reanimated';
import { barCompact, spring } from './motion';

export function useBarScroll() {
  const last = useSharedValue(0);
  const target = useSharedValue(0);
  return useAnimatedScrollHandler((e) => {
    const y = e.contentOffset.y;
    const dy = y - last.value;
    last.value = y;
    const next = y < 60 ? 0 : dy > 6 ? 1 : dy < -6 ? 0 : target.value;
    if (next !== target.value) {
      target.value = next;
      barCompact.value = withSpring(next, spring.snappy);
    }
  });
}
