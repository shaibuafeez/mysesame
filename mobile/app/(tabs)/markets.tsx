// Every market that is not a live sports game: esports matches, and questions in politics, crypto,
// the economy, culture, tech, finance and weather. Each answer shows its chance; a question opens
// with Yes and No prices you can tap to bet.

import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { FlatList, Pressable, ScrollView, View } from 'react-native';
import { Image } from 'expo-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated from 'react-native-reanimated';
import { useBarScroll } from '../../src/barScroll';
import type { Topic } from '../../../lib/gd/types';
import { useBoard, useTopics } from '../../src/api';
import { CATS, catLabel } from '../../src/cats';
import { closes, compact, pct } from '../../src/format';
import { LaterTile, Row } from '../../src/games';
import { useTheme } from '../../src/theme';
import { Card, SectionHead, shadow, tap, Txt } from '../../src/ui';
import { SkCards, SkRows } from '../../src/loading';

const CHOICES = CATS.filter((c) => c.key !== 'sports');

export default function Markets() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ cat?: string }>();
  const first = params.cat && params.cat !== 'sports' ? params.cat : 'politics';
  const [cat, setCat] = useState(first);
  // Arriving from the board's category row picks that category.
  const [seen, setSeen] = useState(params.cat);
  if (params.cat !== seen) { setSeen(params.cat); if (params.cat && params.cat !== 'sports') setCat(params.cat); }

  return (
    <View style={{ flex: 1, backgroundColor: t.bg, paddingTop: insets.top + 8 }}>
      <View style={{ paddingHorizontal: 18, height: 48, justifyContent: 'center' }}><Txt v="h1">Markets</Txt></View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ paddingHorizontal: 18, gap: 8, paddingVertical: 10 }}>
        {CHOICES.map((c) => {
          const on = c.key === cat;
          return (
            <Pressable key={c.key} onPress={() => { tap(); setCat(c.key); }}
              style={{ height: 36, paddingHorizontal: 15, borderRadius: 999, justifyContent: 'center', backgroundColor: on ? t.ink : t.card, ...(on ? {} : shadow(t)) }}>
              <Txt v="smallB" c={on ? 'onInk' : 'ink2'} style={{ fontSize: 13.5 }}>{c.label}</Txt>
            </Pressable>
          );
        })}
      </ScrollView>
      {cat === 'esports' ? <Esports bottom={insets.bottom} /> : <Questions cat={cat} bottom={insets.bottom} />}
    </View>
  );
}

function Questions({ cat, bottom }: { cat: string; bottom: number }) {
  const { data, err } = useTopics(cat);
  const onScroll = useBarScroll();
  const list = data?.category === cat ? data.topics : null;
  const now = data?.now ?? 0;
  if (err && !list) return <Txt v="body" c="dn" style={{ padding: 18 }}>{err}</Txt>;
  if (!list) return <View style={{ padding: 18, paddingTop: 6 }}><SkCards n={3} /></View>;
  return (
    <Animated.FlatList data={list} keyExtractor={(x) => x.id} onScroll={onScroll} scrollEventThrottle={16} contentContainerStyle={{ padding: 18, paddingTop: 6, gap: 12, paddingBottom: bottom + 110 }}
      renderItem={({ item }) => <TopicCard t={item} now={now} />}
      ListEmptyComponent={<Txt v="body" c="ink3">{`Nothing is open in ${catLabel(cat).toLowerCase()} right now.`}</Txt>} />
  );
}

function TopicCard({ t: q, now }: { t: Topic; now: number }) {
  const t = useTheme();
  const yn = q.openCount === 1;
  return (
    <Pressable onPress={() => { tap(); router.push(`/q/${encodeURIComponent(q.id)}`); }}>
      {({ pressed }) => (
        <Card style={{ gap: 14, opacity: pressed ? 0.9 : 1 }}>
          <View style={{ flexDirection: 'row', gap: 12, alignItems: 'flex-start' }}>
            {q.image ? <Image source={{ uri: q.image }} style={{ width: 44, height: 44, borderRadius: 13 }} /> : <View style={{ width: 44, height: 44, borderRadius: 13, backgroundColor: t.soft }} />}
            <Txt v="title" lines={3} style={{ flex: 1, fontSize: 16.5, lineHeight: 21 }}>{q.title}</Txt>
          </View>
          {yn ? (
            <View style={{ gap: 8 }}>
              <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8 }}>
                <Txt v="num" style={{ fontSize: 19 }}>{pct(q.outcomes[0].chance)}</Txt><Txt v="small" c="ink3">chance of yes</Txt>
              </View>
              <View style={{ height: 7, borderRadius: 7, backgroundColor: t.track2, overflow: 'hidden' }}>
                <View style={{ width: `${Math.max(2, (q.outcomes[0].chance ?? 0) * 100)}%`, height: '100%', backgroundColor: t.up }} />
              </View>
            </View>
          ) : (
            <View style={{ gap: 9 }}>
              {q.outcomes.slice(0, 3).map((o, i) => (
                <View key={o.marketId} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <Txt v="bodyB" lines={1} style={{ flex: 1, fontSize: 14.5 }}>{o.label}</Txt>
                  <View style={{ width: '30%', height: 6, borderRadius: 6, backgroundColor: t.track, overflow: 'hidden' }}>
                    <View style={{ width: `${Math.max(2, (o.chance ?? 0) * 100)}%`, height: '100%', backgroundColor: i === 0 ? t.ink : t.ink4 }} />
                  </View>
                  <Txt v="num" style={{ width: 46, textAlign: 'right', fontSize: 16 }}>{pct(o.chance)}</Txt>
                </View>
              ))}
            </View>
          )}
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingTop: 12, borderTopWidth: 1, borderTopColor: t.line }}>
            <Txt v="small" c="ink3">{`${compact(q.volumeUsd)} traded`}</Txt>
            <Txt v="small" c="ink3">{q.openCount > 3 ? `${q.openCount} answers` : closes(q.closeTime, now)}</Txt>
          </View>
        </Card>
      )}
    </Pressable>
  );
}

function Esports({ bottom }: { bottom: number }) {
  const { data } = useBoard();
  const onScroll = useBarScroll();
  const games = (data?.games ?? []).filter((g) => g.sport === 'Esports');
  const live = games.filter((g) => g.live).sort((a, b) => b.volumeUsd - a.volumeUsd);
  const later = games.filter((g) => !g.live).sort((a, b) => (a.beginAt ?? 0) - (b.beginAt ?? 0)).slice(0, 12);
  const now = data?.now ?? 0;
  if (!data) return <View style={{ padding: 18, paddingTop: 6 }}><SkRows n={5} /></View>;
  return (
    <Animated.ScrollView onScroll={onScroll} scrollEventThrottle={16} contentContainerStyle={{ padding: 18, paddingTop: 6, paddingBottom: bottom + 110 }}>
      {live.length > 0 && (
        <>
          <SectionHead live sub="Tap a match to watch and bet" title="Live now" />
          <Card pad={0} style={{ overflow: 'hidden' }}>
            {live.map((g, i) => <Row key={g.id} g={g} s={data.scores[g.id]} now={now} first={i === 0} />)}
          </Card>
        </>
      )}
      {later.length > 0 && (
        <View style={{ marginTop: 30 }}>
          <SectionHead sub="Next up" title="Coming up" />
          <FlatList horizontal data={later} keyExtractor={(g) => g.id} showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -18 }}
            contentContainerStyle={{ paddingHorizontal: 18, gap: 12 }} renderItem={({ item }) => <LaterTile g={item} now={now} />} />
        </View>
      )}
      {!games.length && <Txt v="body" c="ink3">No esports matches are open right now.</Txt>}
    </Animated.ScrollView>
  );
}
