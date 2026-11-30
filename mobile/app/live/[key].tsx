// A live room in the app. The room's picture comes through Cloudflare's relay over WebRTC, which
// Expo Go cannot do natively, so the app shows the website's room page (same room, same chat, same
// "Same bet"), with the app's back button over it.

import { router, useLocalSearchParams } from 'expo-router';
import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';
import { API } from '../../src/api';
import { useTheme } from '../../src/theme';
import { Icon } from '../../src/ui';

export default function LiveRoom() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { key } = useLocalSearchParams<{ key: string }>();
  const ok = typeof key === 'string' && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(key);
  return (
    <View style={{ flex: 1, backgroundColor: t.bg, paddingTop: insets.top }}>
      {ok && (
        <WebView source={{ uri: `${API}/gameday/live/${key}` }} style={{ flex: 1, backgroundColor: t.bg }}
          allowsInlineMediaPlayback mediaPlaybackRequiresUserAction={false} originWhitelist={['*']} />
      )}
      <Pressable onPress={() => router.back()} accessibilityLabel="Back"
        style={{ position: 'absolute', top: insets.top + 8, left: 14, width: 40, height: 40, borderRadius: 20, backgroundColor: t.card, alignItems: 'center', justifyContent: 'center',
          shadowColor: '#000', shadowOpacity: 0.15, shadowRadius: 10, shadowOffset: { width: 0, height: 4 } }}>
        <Icon name="back" size={20} color={t.ink} />
      </Pressable>
    </View>
  );
}
