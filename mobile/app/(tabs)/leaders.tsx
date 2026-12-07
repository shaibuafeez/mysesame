// People: who you follow and their newest bets (Following), and Jupiter Predict's best bettors this
// week, this month and all time (Top), each with a Follow button. "Live now" sits on top when anyone
// is streaming. Each bettor is the same cartoon character as on the website.

import { useEffect, useState } from 'react';
import { useLocalSearchParams } from 'expo-router';
import { Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated from 'react-native-reanimated';
import { useBarScroll } from '../../src/barScroll';
import type { Leader, LeaderMetric, LeaderPeriod } from '../../../lib/gd/types';
import { usd0 } from '../../../lib/gd/people';
import { useLeaders } from '../../src/api';
import { Character } from '../../src/character';
import { compact, shortAddr, signedCompact } from '../../src/format';
import { useTheme } from '../../src/theme';
import { Card, Seg, tap, Txt } from '../../src/ui';
import { SkHero, SkRows } from '../../src/loading';
import { BetCard, FollowButton, LiveNowRow, seedFollows, usePeople } from '../../src/people';

const PERIODS: { key: LeaderPeriod; label: string }[] = [{ key: 'weekly', label: 'This week' }, { key: 'monthly', label: 'This month' }, { key: 'all_time', label: 'All time' }];
const METRICS: { key: LeaderMetric; label: string }[] = [{ key: 'pnl', label: 'Profit' }, { key: 'volume', label: 'Volume' }, { key: 'win_rate', label: 'Win rate' }];

/** Jupiter sends win rate as a percentage (100 = every call right). */
const rate = (l: Leader) => (l.winRate == null ? null : Math.round(l.winRate));
const figure = (l: Leader, m: LeaderMetric) => (m === 'volume' ? compact(l.volumeUsd) : m === 'win_rate' ? `${rate(l) ?? 0}%` : signedCompact(l.pnlUsd));

type Tab = 'following' | 'top';

export default function PeopleTab() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { setAll } = usePeople();
  const { seed, tab: linked } = useLocalSearchParams<{ seed?: string; tab?: string }>();
  const [tab, setTab] = useState<Tab | null>(null);
  // A link can open Top directly (…/leaders?tab=top).
  const [usedLink, setUsedLink] = useState<string | undefined>(undefined);
  if (linked !== usedLink) { setUsedLink(linked); if (linked === 'top' || linked === 'following') setTab(linked); }
  const shownTab: Tab = tab ?? 'following';
  const onScroll = useBarScroll();
  useEffect(() => { if (__DEV__ && seed === '1') void seedFollows(setAll); }, [seed, setAll]);

  return (
    <Animated.ScrollView onScroll={onScroll} scrollEventThrottle={16} style={{ flex: 1, backgroundColor: t.bg }}
      contentContainerStyle={{ paddingTop: insets.top + 8, paddingBottom: insets.bottom + 110 }}>
      <View style={{ paddingHorizontal: 18, height: 48, justifyContent: 'center' }}><Txt v="h1">People</Txt></View>
      <View style={{ paddingHorizontal: 18, marginTop: 6 }}>
        <Seg items={[{ key: 'following', label: 'Following' }, { key: 'top', label: 'Top' }]} value={shownTab} onChange={(k) => setTab(k as Tab)} />
      </View>
      <LiveNowRow />
      <View style={{ paddingHorizontal: 18, marginTop: 14 }}>
        {shownTab === 'following' ? <Following onTop={() => setTab('top')} /> : <Top />}
      </View>
    </Animated.ScrollView>
  );
}

function Following({ onTop }: { onTop: () => void }) {
  const { follows, feed, feedErr } = usePeople();
  if (!follows.length) return <Suggest onTop={onTop} />;
  if (feedErr && !feed) return <Txt v="body" c="dn">{feedErr}</Txt>;
  if (!feed) return <SkRows n={3} />;
  if (!feed.items.length) return <Txt v="body" c="ink3">No bets from them lately.</Txt>;
  return <View style={{ gap: 10 }}>{feed.items.map((b) => <BetCard key={b.id} b={b} now={feed.now} />)}</View>;
}

function Suggest({ onTop }: { onTop: () => void }) {
  const t = useTheme();
  const { data } = useLeaders('weekly', 'pnl');
  const top = (data?.leaders ?? []).slice(0, 3);
  return (
    <View style={{ alignItems: 'center', gap: 14, paddingTop: 18 }}>
      <View style={{ flexDirection: 'row' }}>
        {top.map((l, i) => (
          <View key={l.owner} style={{ marginLeft: i ? -14 : 0, borderRadius: 32, borderWidth: 3, borderColor: t.bg }}><Character owner={l.owner} size={56} /></View>
        ))}
      </View>
      <Txt v="h3" style={{ fontSize: 20 }}>No one yet</Txt>
      <Card pad={0} style={{ alignSelf: 'stretch', overflow: 'hidden', shadowOpacity: 0 }}>
        {top.length ? top.map((l, i) => (
          <View key={l.owner} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 14, borderTopWidth: i ? 1 : 0, borderTopColor: t.line }}>
            <Character owner={l.owner} size={36} />
            <View style={{ flex: 1, gap: 1 }}>
              <Txt v="bodyB">{shortAddr(l.owner)}</Txt>
              <Txt v="smallB" c={l.pnlUsd >= 0 ? 'up' : 'dn'}>{`${l.pnlUsd >= 0 ? '+' : '−'}${usd0(Math.abs(l.pnlUsd))} this week`}</Txt>
            </View>
            <FollowButton owner={l.owner} small />
          </View>
        )) : <View style={{ padding: 14 }}><SkRows n={3} /></View>}
      </Card>
      <Pressable onPress={() => { tap(); onTop(); }} style={{ height: 44, paddingHorizontal: 16, justifyContent: 'center' }}>
        <Txt v="bodyB">See Top</Txt>
      </Pressable>
    </View>
  );
}

function Top() {
  const t = useTheme();
  const [period, setPeriod] = useState<LeaderPeriod>('weekly');
  const [metric, setMetric] = useState<LeaderMetric>('pnl');
  const { data, err } = useLeaders(period, metric);
  const rows = data?.period === period && data.metric === metric ? data.leaders : null;
  const top = rows?.slice(0, 3) ?? [];
  const rest = rows?.slice(3) ?? [];
  const tint = (l: Leader) => (metric === 'pnl' ? (l.pnlUsd >= 0 ? 'up' : 'dn') : 'ink');
  // World has no leaderboard of its own: the ranking is the people on today's games, by their week.
  const board = data?.scope === 'board';
  return (
    <View style={{ gap: 14 }}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -18 }} contentContainerStyle={{ gap: 8, paddingHorizontal: 18 }}>
        {!board && <Seg items={PERIODS} value={period} onChange={setPeriod} />}
        <Seg items={METRICS} value={metric} onChange={setMetric} />
      </ScrollView>
      {board && <Txt v="small" c="ink4">People betting on today&apos;s games, ranked by their week on World.</Txt>}
      {err && !rows && <Txt v="body" c="dn">{err}</Txt>}
      {!rows ? <View style={{ gap: 10 }}><SkHero height={94} radius={24} /><SkRows n={6} /></View> : (
        <>
          <View style={{ gap: 10 }}>
            {top.map((l, i) => (
              <View key={l.owner} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 24, backgroundColor: i === 0 ? t.inkbox : t.card }}>
                <Txt v="num" c={i === 0 ? 'white' : 'ink4'} style={{ width: 16, fontSize: 16 }}>{String(i + 1)}</Txt>
                <View style={{ borderRadius: 40, borderWidth: i === 0 ? 3 : 0, borderColor: '#FFFFFF' }}><Character owner={l.owner} size={i === 0 ? 54 : 46} /></View>
                <View style={{ flex: 1, gap: 2 }}>
                  <Txt v="title" c={i === 0 ? 'white' : 'ink'}>{shortAddr(l.owner)}</Txt>
                  <Txt v="num" c={i === 0 && metric !== 'pnl' ? 'white' : tint(l)} style={{ fontSize: 17 }}>{figure(l, metric)}</Txt>
                </View>
                <FollowButton owner={l.owner} small onDark={i === 0} />
              </View>
            ))}
          </View>
          {rest.length > 0 && (
            <Card pad={0} style={{ overflow: 'hidden', shadowOpacity: 0 }}>
              {rest.map((l, index) => (
                <View key={l.owner} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, paddingHorizontal: 12, borderTopWidth: index ? 1 : 0, borderTopColor: t.line }}>
                  <Txt v="smallB" c="ink4" style={{ width: 22 }}>{String(l.rank)}</Txt>
                  <Character owner={l.owner} size={36} />
                  <View style={{ flex: 1, gap: 1 }}>
                    <Txt v="bodyB" style={{ fontSize: 14.5 }}>{shortAddr(l.owner)}</Txt>
                    <Txt v="smallB" c={tint(l) === 'ink' ? 'ink2' : tint(l)}>{figure(l, metric)}</Txt>
                  </View>
                  <FollowButton owner={l.owner} small />
                </View>
              ))}
            </Card>
          )}
          <Txt v="small" c="ink4">Characters: &quot;Adventurer&quot; by Lisa Wischofsky, CC BY 4.0, via DiceBear.</Txt>
        </>
      )}
    </View>
  );
}
