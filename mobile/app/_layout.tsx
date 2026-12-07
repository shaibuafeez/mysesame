// The app's frame: safe areas, the order ticket every screen can open, and a
// stack of screens over the four tabs.

import AsyncStorage from '@react-native-async-storage/async-storage';
import { router, Stack, useRootNavigationState } from 'expo-router';
import { useEffect, useRef } from 'react';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { TicketProvider } from '../src/ticket';
import { AgentProvider } from '../src/agent';
import { AgentToast } from '../src/agentui';
import { FollowToast, PeopleProvider } from '../src/people';
import { useTheme } from '../src/theme';
import { PracticeBanner, PracticeProvider } from '../src/practice';
import { ONBOARDED } from './onboarding';

/** On the very first launch, the story screens open over the board once navigation is ready. */
function FirstRun() {
  const nav = useRootNavigationState();
  const asked = useRef(false);
  useEffect(() => {
    if (!nav?.key || asked.current) return;
    asked.current = true;
    // Development only: start Metro with EXPO_PUBLIC_SKIP_INTRO=1 to open straight on a screen.
    if (__DEV__ && process.env.EXPO_PUBLIC_SKIP_INTRO === '1') return;
    void AsyncStorage.getItem(ONBOARDED).then((v) => { if (!v) router.push('/onboarding'); });
  }, [nav?.key]);
  return null;
}

export default function Root() {
  const t = useTheme();
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
    <SafeAreaProvider>
      <AgentProvider>
      <PeopleProvider>
      <PracticeProvider>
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
          <Stack.Screen name="onboarding" options={{ presentation: 'fullScreenModal', animation: 'fade', gestureEnabled: false }} />
        </Stack>
        <PracticeBanner />
        <FirstRun />
        <AgentToast />
        <FollowToast />
      </TicketProvider>
      </PracticeProvider>
      </PeopleProvider>
      </AgentProvider>
    </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
