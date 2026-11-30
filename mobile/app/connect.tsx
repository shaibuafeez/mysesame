// Connect an AI app: the agent's private link (copy it), and Claude, ChatGPT and Grok. The same
// daily limit holds whichever app asks. Resetting the link is done on the website.

import * as Clipboard from 'expo-clipboard';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { APPS, usd } from '../../lib/gd/agent';
import { isSet, useAgent } from '../src/agent';
import { API } from '../src/api';
import { Box, Cta, G, Lock } from '../src/agentui';
import { F, useTheme } from '../src/theme';
import { tap, Txt } from '../src/ui';

export default function Connect() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const a = useAgent();
  const v = a.view;
  const [copied, setCopied] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [err, setErr] = useState('');
  const [tail, setTail] = useState<string | null>(null);

  const copy = async () => {
    setErr('');
    try {
      const { token } = await a.act<{ token: string }>('link');
      await Clipboard.setStringAsync(`${API}/api/mcp/${token}`);
      setTail(token.slice(-4));
      setCopied(true); setTimeout(() => setCopied(false), 1600);
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
  };
  const shown = tail ?? v?.linkTail ?? null;

  return (
    <ScrollView style={{ flex: 1, backgroundColor: t.bg }} contentContainerStyle={{ paddingTop: insets.top + 8, paddingHorizontal: 16, paddingBottom: insets.bottom + 30, gap: 20, flexGrow: 1 }}>
      <Pressable accessibilityLabel="Back" onPress={() => router.back()} style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: t.card, alignItems: 'center', justifyContent: 'center' }}>
        <G name="back" size={18} color={t.ink} width={2.4} />
      </Pressable>
      <Txt v="h1" style={{ fontSize: 30, paddingHorizontal: 4 }}>Connect AI app</Txt>

      {!isSet(v) ? <Txt v="body" c="ink2">Link your agent first.</Txt> : (
        <>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 8, paddingLeft: 16, borderRadius: 20, backgroundColor: t.card }}>
            <G name="link" size={18} color={t.ink2} width={2.2} />
            <Txt v="body" c="ink2" style={{ flex: 1, fontSize: 15, fontVariant: ['tabular-nums'] }}>{shown ? `…/mcp/••••••${shown}` : 'Your private link'}</Txt>
            <Pressable accessibilityRole="button" onPress={() => { tap(); void copy(); }} style={{ height: 44, paddingHorizontal: 18, borderRadius: 14, backgroundColor: t.ink, justifyContent: 'center' }}>
              <Text style={{ ...F.bodySemi, fontSize: 15, color: t.onInk }}>{copied ? 'Copied' : 'Copy'}</Text>
            </Pressable>
          </View>
          {err !== '' && <Txt v="small" c="dn">{err}</Txt>}

          <Box>
            {APPS.map((p, i) => {
              const c = v.apps.find((x) => x.id === p.id)?.connectedAt;
              return (
                <View key={p.id} style={i ? { borderTopWidth: 1, borderTopColor: t.line } : undefined}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, padding: 14, paddingHorizontal: 16 }}>
                    <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: t.track, alignItems: 'center', justifyContent: 'center' }}>
                      <Text style={{ ...F.bodyBold, fontSize: 16, color: t.ink }}>{p.id === 'grok' ? 'X' : p.name[0]}</Text>
                    </View>
                    <Txt v="bodyB" style={{ flex: 1, fontSize: 16 }}>{p.name}</Txt>
                    {c ? (
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                        <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: t.up }} />
                        <Txt v="bodyB" c="up" style={{ fontSize: 14 }}>Connected</Txt>
                      </View>
                    ) : (
                      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open === p.id }} onPress={() => { tap(); setOpen(open === p.id ? null : p.id); }}
                        style={{ height: 36, paddingHorizontal: 14, borderRadius: 12, borderWidth: 1, borderColor: t.track2, justifyContent: 'center' }}>
                        <Text style={{ ...F.bodySemi, fontSize: 14, color: t.ink }}>Add</Text>
                      </Pressable>
                    )}
                  </View>
                  {open === p.id && !c && <Txt v="small" c="ink2" style={{ marginLeft: 70, marginRight: 16, marginBottom: 14, fontSize: 13.5, lineHeight: 19 }}>{`Copy the link, then paste it in ${p.name} where it asks for a connector or MCP server URL.`}</Txt>}
                </View>
              );
            })}
          </Box>

          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 6 }}>
            <Lock size={14} color={t.ink2} />
            <Txt v="body" c="ink2" style={{ fontSize: 14 }}>{`Same ${usd(v.rules.daily)} daily limit`}</Txt>
          </View>
          <View style={{ marginTop: 'auto' }}><Cta label="Done" kind="ghost" onPress={() => router.back()} /></View>
        </>
      )}
    </ScrollView>
  );
}
