// One question: every answer with its chance and its Yes and No prices. Tapping a price opens the
// ticket on that side; how the market settles is written underneath.

import { router, useLocalSearchParams } from 'expo-router';
import { Image } from 'expo-image';
import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTopic } from '../../src/api';
import { catLabel } from '../../src/cats';
import { cents, closes, compact, pct } from '../../src/format';
import { tailFrom } from '../../../lib/gd/people';
import { useTicket } from '../../src/ticket';
import { Roll } from '../../src/roll';
import { useTheme } from '../../src/theme';
import { Card, Flash, Icon, SectionHead, tap, Txt } from '../../src/ui';
import { SkHero, SkRows } from '../../src/loading';

export default function Question() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { id, m: buyKey, side, from, px } = useLocalSearchParams<{ id: string; m?: string; side?: string; from?: string; px?: string }>();
  const { data: v, err } = useTopic(String(id));
  const { open, pick } = useTicket();
  const [all, setAll] = useState(false);
  const [rulesOpen, setRulesOpen] = useState(false);
  // "Same bet" (or any link) arrives as ?m=<market>&side=yes|no[&from=&px=]: open the ticket once.
  const [usedKey, setUsedKey] = useState<string | null>(null);
  if (buyKey && v && usedKey !== buyKey) {
    setUsedKey(buyKey);
    const mk = v.markets.find((x) => x.id === buyKey);
    if (mk && mk.status === 'open') setTimeout(() => open({ m: mk, isYes: side !== 'no', tail: tailFrom(from ?? null, px ?? null) }), 300);
  }

  const back = (
    <Pressable onPress={() => router.back()} accessibilityLabel="Back" style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: t.card, alignItems: 'center', justifyContent: 'center' }}>
      <Icon name="back" size={20} color={t.ink} />
    </Pressable>
  );
  if (!v) {
    return (
      <View style={{ flex: 1, backgroundColor: t.bg, paddingTop: insets.top + 8, paddingHorizontal: 18, gap: 18 }}>
        {back}
        {err ? <Txt v="body" c="dn">{err}</Txt> : <><SkHero height={240} radius={24} /><SkRows n={4} /></>}
      </View>
    );
  }
  const q = v.topic;
  const yn = q.openCount === 1;
  const shown = all ? v.markets : v.markets.slice(0, 12);
  const rules = v.markets.find((m) => m.rules)?.rules ?? '';
  const picked = (mid: string, yes: boolean) => pick?.m.id === mid && pick.isYes === yes;

  return (
    <ScrollView style={{ flex: 1, backgroundColor: t.bg }} contentContainerStyle={{ paddingTop: insets.top + 8, paddingHorizontal: 18, paddingBottom: insets.bottom + 40, gap: 26 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        {back}
        <View style={{ height: 32, paddingHorizontal: 12, borderRadius: 999, backgroundColor: t.card, justifyContent: 'center' }}><Txt v="smallB" c="ink2">{catLabel(q.category)}</Txt></View>
      </View>

      <View style={{ gap: 16 }}>
        <View style={{ flexDirection: 'row', gap: 14, alignItems: 'flex-start' }}>
          {q.image && <Image source={{ uri: q.image }} style={{ width: 60, height: 60, borderRadius: 17 }} />}
          <View style={{ flex: 1, gap: 8 }}>
            <Txt v="h1" style={{ fontSize: 28, lineHeight: 30 }}>{q.title}</Txt>
            <Txt v="small" c="ink3">{`${compact(q.volumeUsd)} traded · ${closes(q.closeTime, v.now)}`}</Txt>
          </View>
        </View>
        {yn ? (
          <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 10 }}>
            <Txt v="numL" style={{ fontSize: 28 }}>{pct(q.outcomes[0].chance)}</Txt><Txt v="small" c="ink3">chance of yes</Txt>
          </View>
        ) : (
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {q.outcomes.slice(0, 3).map((o, i) => (
              <View key={o.marketId} style={{ flex: 1, borderRadius: 18, padding: 12, gap: 3, backgroundColor: i === 0 ? t.inkbox : t.card }}>
                <Txt v="label" c={i === 0 ? 'white' : 'ink3'} style={{ opacity: i === 0 ? 0.6 : 1 }}>{i === 0 ? 'Favourite' : i === 1 ? 'Next' : 'Then'}</Txt>
                <Txt v="bodyB" c={i === 0 ? 'white' : 'ink'} lines={1} style={{ fontSize: 14 }}>{o.label}</Txt>
                <Txt v="numL" c={i === 0 ? 'white' : 'ink'} style={{ fontSize: 24 }}>{pct(o.chance)}</Txt>
              </View>
            ))}
          </View>
        )}
      </View>

      <View>
        <SectionHead sub={yn ? 'Pick a side' : 'Likeliest first'} title={yn ? 'Yes or no' : 'Answers'} />
        <Card pad={0} style={{ overflow: 'hidden' }}>
          {shown.map((m, i) => {
            const isOpen = m.status === 'open';
            const label = yn ? 'Yes or no' : m.title || m.yesLabel;
            return (
              <View key={m.id} style={{ padding: 16, gap: 12, borderTopWidth: i ? 1 : 0, borderTopColor: t.line }}>
                <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 12 }}>
                  <Txt v="num" style={{ width: 50, fontSize: 19 }}>{isOpen ? pct(m.price.buyYes) : '–'}</Txt>
                  <Txt v="bodyB" style={{ flex: 1, fontSize: 15.5 }}>{label}</Txt>
                </View>
                {isOpen ? (
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    {([true, false] as const).map((yes) => {
                      const p = yes ? m.price.buyYes : m.price.buyNo;
                      const on = picked(m.id, yes);
                      return (
                        <Pressable key={String(yes)} disabled={p == null} onPress={() => open({ m, isYes: yes, label: yn ? (yes ? `Yes: ${q.title}` : `No: ${q.title}`) : `${yes ? 'Yes' : 'No'} on ${label}` })}
                          style={({ pressed }) => ({ flex: 1, height: 48, borderRadius: 15, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: on ? t.ink : pressed ? t.press : t.soft, opacity: p == null ? 0.4 : 1 })}>
                          <Flash value={p} radius={15} />
                          <Txt v="smallB" c={on ? 'onInk' : 'ink2'} style={{ fontSize: 13.5 }}>{yes ? 'Yes' : 'No'}</Txt>
                          <Roll text={cents(p)} size={18} color={on ? t.onInk : t.ink} />
                        </Pressable>
                      );
                    })}
                  </View>
                ) : <Txt v="small" c="ink3">{m.result ? `Settled: ${m.result}` : 'Closed, waiting for a result'}</Txt>}
              </View>
            );
          })}
          {v.markets.length > 12 && (
            <Pressable onPress={() => { tap(); setAll((a) => !a); }} style={{ height: 52, alignItems: 'center', justifyContent: 'center', borderTopWidth: 1, borderTopColor: t.line }}>
              <Txt v="bodyB" c="ink2">{all ? 'Show fewer' : `Show all ${v.markets.length}`}</Txt>
            </Pressable>
          )}
        </Card>
      </View>

      {!!rules && (
        <View>
          <SectionHead sub="Written by the market, before anyone bet" title="How it settles" />
          <Pressable onPress={() => { tap(); setRulesOpen((o) => !o); }}>
            <Card><Txt v="body" c="ink2" lines={rulesOpen ? undefined : 4}>{rules}</Txt><Txt v="smallB" c="ink" style={{ marginTop: 10 }}>{rulesOpen ? 'Show less' : 'Read all'}</Txt></Card>
          </Pressable>
        </View>
      )}
    </ScrollView>
  );
}
