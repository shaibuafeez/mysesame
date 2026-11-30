// The app's frame: safe areas, the order ticket every screen can open, and a
// stack of screens over the four tabs.

import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { TicketProvider } from '../src/ticket';
import { AgentProvider } from '../src/agent';
import { AgentToast } from '../src/agentui';
import { FollowToast, PeopleProvider } from '../src/people';
import { useTheme } from '../src/theme';

export default function Root() {
  const t = useTheme();
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
    <SafeAreaProvider>
      <AgentProvider>
      <PeopleProvider>
      <TicketProvider>
        <StatusBar style={t.dark ? 'light' : 'dark'} />
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: t.bg } }}>
          <Stack.Screen name="(tabs)" />
          {/* A game or question rises into place rather than sliding sideways (true card-to-page
              morphs need Expo SDK 55+ / Reanimated 4.8+). */}
          <Stack.Screen name="game/[id]" options={{ animation: 'fade_from_bottom' }} />
          <Stack.Screen name="q/[id]" options={{ animation: 'fade_from_bottom' }} />
          <Stack.Screen name="connect" />
          <Stack.Screen name="live/[key]" options={{ animation: 'fade_from_bottom' }} />
        </Stack>
        <AgentToast />
        <FollowToast />
      </TicketProvider>
      </PeopleProvider>
      </AgentProvider>
    </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
