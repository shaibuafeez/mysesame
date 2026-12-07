// Six tabs: the live board, every other market, your agent, perps on Phoenix, your bets, and People
// (who you follow and the leaderboard; the route keeps its old name), under Sesame's
// floating capsule tab bar (src/tabbar.tsx).

import { Tabs } from 'expo-router';
import { TabBar } from '../../src/tabbar';
import { useTheme } from '../../src/theme';

export default function TabsLayout() {
  const t = useTheme();
  return (
    <Tabs tabBar={(props) => <TabBar {...props} />} screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: t.bg } }}>
      <Tabs.Screen name="index" options={{ title: 'Live' }} />
      <Tabs.Screen name="markets" options={{ title: 'Markets' }} />
      <Tabs.Screen name="agent" options={{ title: 'Agent' }} />
      <Tabs.Screen name="trade" options={{ title: 'Trade' }} />
      <Tabs.Screen name="book" options={{ title: 'My bets' }} />
      <Tabs.Screen name="leaders" options={{ title: 'People' }} />
    </Tabs>
  );
}
