// The live board. The biggest game being played now, with its sides as prices you can tap to bet;
// every live game with its score and chances; and what starts next. Other markets are one tap away
// in the category row.

import { useMemo, useState } from 'react';
import { router } from 'expo-router';
import { FlatList, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated from 'react-native-reanimated';
import { useBarScroll } from '../../src/barScroll';
import { useBoard } from '../../src/api';
import { sides } from '../../src/format';
import { Hero, LaterTile, Row } from '../../src/games';
import { useTheme } from '../../src/theme';
import { Card, SectionHead, Seg, SesameMark, shadow, tap, Txt } from '../../src/ui';
import { CATS } from '../../src/cats';
import { SkHero, SkRows } from '../../src/loading';
import { AgentStrip } from '../../src/agentui';
import { FollowingRow, LiveNowRow } from '../../src/people';

export default function Board() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { data, err, reload } = useBoard();
  const [sport, setSport] = useState('All');
  const [refreshing, setRefreshing] = useState(false);
  const onScroll = useBarScroll();
  const now = data?.now ?? 0;
  const games = data?.games ?? [];
  const scores = data?.scores ?? {};
  const live = useMemo(() => games.filter((g) => g.live).sort((a, b) => b.volumeUsd - a.volumeUsd), [games]);
  const later = useMemo(() => games.filter((g) => !g.live && g.beginAt).sort((a, b) => (a.beginAt ?? 0) - (b.beginAt ?? 0)).slice(0, 12), [games]);
  const hero = live.find((g) => sides(g).some((x) => x.pct != null)) ?? later[0];
  const sportsHere = useMemo(() => [...new Set(live.map((g) => g.sport))], [live]);
  const shown = (sport === 'All' ? live : live.filter((g) => g.sport === sport)).filter((g) => g !== hero);

  return (
    <Animated.ScrollView onScroll={onScroll} scrollEventThrottle={16} style={{ flex: 1, backgroundColor: t.bg }} contentContainerStyle={{ paddingTop: insets.top + 8, paddingBottom: insets.bottom + 110 }}
      refreshControl={<RefreshControl refreshing={refreshing} tintColor={t.ink3} onRefresh={async () => { setRefreshing(true); await reload(); setRefreshing(false); }} />}>
      <View style={{ paddingHorizontal: 18, flexDirection: 'row', alignItems: 'center', gap: 9, height: 48 }}>
        <SesameMark size={28} />
        <Txt v="h2" style={{ fontSize: 23, letterSpacing: -0.9 }}>sesame</Txt>
      </View>

      <AgentStrip />
      <LiveNowRow />
      <FollowingRow />

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 18, gap: 8, paddingVertical: 10 }}>
        {CATS.map((c) => {
          const on = c.key === 'sports';
          return (
            <Pressable key={c.key} onPress={() => { tap(); if (!on) router.push({ pathname: '/markets', params: { cat: c.key } }); }}
              style={{ height: 36, paddingHorizontal: 15, borderRadius: 999, justifyContent: 'center', backgroundColor: on ? t.ink : t.card, ...(on ? {} : shadow(t)) }}>
              <Txt v="smallB" c={on ? 'onInk' : 'ink2'} style={{ fontSize: 13.5 }}>{c.label}</Txt>
            </Pressable>
          );
        })}
      </ScrollView>

      {err && !data && <Txt v="body" c="dn" style={{ paddingHorizontal: 18 }}>{`Could not reach Sesame: ${err}`}</Txt>}
      {!data ? <View style={{ marginHorizontal: 18, marginTop: 8, gap: 34 }}><SkHero height={460} /><SkRows n={4} /></View>
        : hero && <Hero g={hero} s={scores[hero.id]} now={now} />}

      {data && (
        <View style={{ paddingHorizontal: 18, marginTop: 34 }}>
          <SectionHead live sub={`${live.length} game${live.length === 1 ? '' : 's'} in play`} title="Live now" />
          {sportsHere.length > 1 && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 14, marginHorizontal: -18 }} contentContainerStyle={{ paddingHorizontal: 18 }}>
              <Seg items={['All', ...sportsHere].map((s) => ({ key: s, label: s }))} value={sport} onChange={setSport}
                counts={Object.fromEntries(sportsHere.map((s) => [s, live.filter((g) => g.sport === s).length]))} />
            </ScrollView>
          )}
          {shown.length ? (
            <Card pad={0} style={{ overflow: 'hidden' }}>
              {shown.slice(0, 20).map((g, i) => <Row key={g.id} g={g} s={scores[g.id]} now={now} first={i === 0} />)}
            </Card>
          ) : <Txt v="body" c="ink3">{sport === 'All' ? 'Nothing else is live this minute.' : `No ${sport.toLowerCase()} is live this minute.`}</Txt>}
        </View>
      )}

      {later.length > 0 && (
        <View style={{ marginTop: 34 }}>
          <View style={{ paddingHorizontal: 18 }}><SectionHead sub="Starts in the next hours" title="Coming up" /></View>
          <FlatList horizontal data={later} keyExtractor={(g) => g.id} showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ paddingHorizontal: 18, gap: 12 }} renderItem={({ item }) => <LaterTile g={item} now={now} />} />
        </View>
      )}

    </Animated.ScrollView>
  );
}

