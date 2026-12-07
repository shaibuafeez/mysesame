// Your book: every bet in one place, next to its live score, with what it is worth now and what it
// pays if right. Until sign-in arrives (next build), the tab shows a real book from Jupiter's
// public feed, read only, so the screen does its job from the first launch.

import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated from 'react-native-reanimated';
import { useBarScroll } from '../../src/barScroll';
import { summarise, type GameExposure } from '../../../lib/gd/book';
import type { Position, Score } from '../../../lib/gd/types';
import { liveBookOwner, useBook } from '../../src/api';
import { cashOutUsd, gameName, money, sideLabel, signed, statusOf, tone } from '../../src/format';
import { useTheme } from '../../src/theme';
import { Card, Dot, Pill, tap, TeamLogo, Txt } from '../../src/ui';
import { Sk, SkHero } from '../../src/loading';
import { isSet, useAgent } from '../../src/agent';
import { Glyph } from '../../src/agentui';
import { usePractice } from '../../src/practice';
import { PracticeBook } from '../../src/practiceBook';

export default function BookTab() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const [owner, setOwner] = useState<string | null>(null);
  const [state, setState] = useState<'busy' | 'none' | 'ok'>('busy');
  const [note, setNote] = useState(false);
  const onScroll = useBarScroll();
  const [tries, setTries] = useState(0);
  useEffect(() => {
    let dead = false;
    void liveBookOwner().then((o) => { if (!dead) { setOwner(o); setState(o ? 'ok' : 'none'); } });
    return () => { dead = true; };
  }, [tries]);
  const { data } = useBook(owner);
  const sum = useMemo(() => (data ? summarise(data.games, data.positions) : null), [data]);
  const others = data?.others ?? [];
  // Bets on questions count in the totals too, as on the website.
  const oCost = others.reduce((a, p) => a + p.costUsd, 0);
  const oWorth = others.reduce((a, p) => a + (p.valueUsd ?? (p.sellPrice ?? 0) * p.contracts), 0);
  const oBest = others.reduce((a, p) => a + p.payoutUsd, 0);
  const empty = !!sum && !sum.games.length && !others.length;
  const practice = usePractice();

  return (
    <Animated.ScrollView onScroll={onScroll} scrollEventThrottle={16} style={{ flex: 1, backgroundColor: t.bg }} contentContainerStyle={{ paddingTop: insets.top + 8, paddingHorizontal: 18, paddingBottom: insets.bottom + 110, gap: 26 }}>
      <View style={{ height: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Txt v="h1">My bets</Txt>
        <Pill small label="Sign in" onPress={() => setNote(true)} />
      </View>
      {note && <Txt v="small" c="ink2" style={{ marginTop: -14 }}>Sign-in arrives in the next build.</Txt>}

      {practice.on ? <PracticeBook /> : (
        <Card pad={18} style={{ gap: 12 }}>
          <View style={{ gap: 4 }}>
            <Txt v="h2">Try it with practice money</Txt>
            <Txt v="body" c="ink2">Live games and live prices. A pretend $100.</Txt>
          </View>
          <Pill small label="Start practice" onPress={practice.start} style={{ alignSelf: 'flex-start' }} />
        </Card>
      )}

      <AgentBets />

      <View style={{ gap: 12, padding: 14, borderRadius: 28, backgroundColor: t.dark ? '#0C0C0C' : '#ECE8E1' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><Dot /><Txt v="smallB" c="ink2">Someone’s live bets · read only</Txt></View>
        {state === 'none' ? <Txt v="body" c="ink3">No live bets to show right now.</Txt>
          : !sum ? <View style={{ gap: 12 }}><Sk h={64} r={18} /><SkHero height={190} radius={22} /></View>
            : empty ? (
              <View style={{ gap: 12 }}>
                <Txt v="body" c="ink2">All settled.</Txt>
                <Pill small kind="glass" label="See someone else’s bets" onPress={() => { setOwner(null); setState('busy'); setTries((n) => n + 1); }} style={{ alignSelf: 'flex-start' }} />
              </View>
            ) : (
              <>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  {[['Worth now', money(sum.worth + oWorth), ''], ['In play', money(sum.cost + oCost), ''], ['If all win', money(sum.best + oBest), 'up']].map(([k, val, c]) => (
                    <View key={k} style={{ flex: 1, padding: 12, borderRadius: 18, backgroundColor: t.card, gap: 2 }}>
                      <Txt v="label" c="ink4" style={{ fontSize: 9.5 }}>{k}</Txt>
                      <Txt v="num" c={c === 'up' ? 'up' : 'ink'} style={{ fontSize: 17 }}>{val}</Txt>
                    </View>
                  ))}
                </View>
                {sum.games.slice(0, 4).map((x) => <BetCard key={x.game.id} x={x} s={data?.scores[x.game.id]} now={data?.now ?? 0} />)}
                {others.slice(0, 3).map((p) => <QuestionCard key={p.pubkey} p={p} />)}
              </>
            )}
      </View>
    </Animated.ScrollView>
  );
}

/** The agent's own bets: what its pocket holds on Jupiter, read like any other book. */
function AgentBets() {
  const t = useTheme();
  const { view: v } = useAgent();
  const pocket = isSet(v) ? v.swig?.pocket ?? null : null;
  const { data } = useBook(pocket);
  const sum = useMemo(() => (data ? summarise(data.games, data.positions) : null), [data]);
  if (!isSet(v)) return null;
  const pnl = sum ? sum.worth - sum.cost : 0;
  const open = !!sum && sum.games.length > 0;
  return (
    <View style={{ gap: 12 }}>
      <Pressable onPress={() => { tap(); router.navigate('/agent'); }} style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, paddingHorizontal: 16, borderRadius: 20, backgroundColor: pressed ? t.press : t.card })}>
        <Glyph size={34} />
        <Txt v="bodyB" style={{ flex: 1, fontSize: 16 }}>Agent</Txt>
        {open ? <Txt v="num" c={tone(pnl) || 'ink'} style={{ fontSize: 18 }}>{signed(pnl)}</Txt> : <Txt v="body" c="ink2" style={{ fontSize: 14 }}>No open bets</Txt>}
      </Pressable>
      {open && sum.games.map((x) => <BetCard key={x.game.id} x={x} s={data?.scores[x.game.id]} now={data?.now ?? 0} />)}
    </View>
  );
}

function LegRow({ p }: { p: Position }) {
  const t = useTheme();
  // Staked, then what it cashes out for now.
  const out = cashOutUsd(p) ?? (p.markPrice != null && p.contracts > 0 ? p.contracts * p.markPrice : null);
  const dir = out != null ? (out > p.costUsd + 0.005 ? 'up' : out < p.costUsd - 0.005 ? 'dn' : 'ink') : 'ink';
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, borderRadius: 14, backgroundColor: t.soft }}>
      <Txt v="bodyB" lines={1} style={{ flex: 1, fontSize: 14 }}>{sideLabel(p)}</Txt>
      <Txt v="small" c="ink3">{`${money(p.costUsd)} → `}</Txt>
      <Txt v="num" c={dir} style={{ fontSize: 15 }}>{money(out)}</Txt>
    </View>
  );
}

function Nums({ paid, worth, pays }: { paid: number; worth: number; pays: number }) {
  const t = useTheme();
  const pnl = worth - paid;
  return (
    <View style={{ flexDirection: 'row', paddingTop: 12, borderTopWidth: 1, borderTopColor: t.line }}>
      <View style={{ flex: 1 }}><Txt v="label" c="ink4" style={{ fontSize: 9.5 }}>Staked</Txt><Txt v="num" style={{ fontSize: 16 }}>{money(paid)}</Txt></View>
      <View style={{ flex: 1 }}>
        <Txt v="label" c="ink4" style={{ fontSize: 9.5 }}>Worth now</Txt><Txt v="num" style={{ fontSize: 16 }}>{money(worth)}</Txt>
        <Txt v="smallB" c={tone(pnl) || 'ink3'} style={{ fontSize: 11 }}>{signed(pnl)}</Txt>
      </View>
      <View style={{ flex: 1 }}><Txt v="label" c="ink4" style={{ fontSize: 9.5 }}>Returns if right</Txt><Txt v="num" c="up" style={{ fontSize: 16 }}>{money(pays)}</Txt></View>
    </View>
  );
}

function BetCard({ x, s, now }: { x: GameExposure; s?: Score; now: number }) {
  const g = x.game;
  const st = statusOf(g, s, now);
  return (
    <Pressable onPress={() => { tap(); router.push(`/game/${encodeURIComponent(g.id)}`); }}>
      <Card style={{ gap: 12 }} pad={16}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={{ flexDirection: 'row' }}><TeamLogo t={g.left} size={28} /><View style={{ marginLeft: -7 }}><TeamLogo t={g.right} size={28} /></View></View>
          <View style={{ flex: 1, gap: 2 }}>
            <Txt v="title" lines={1}>{gameName(g.title)}</Txt>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>{st.live && <Dot />}<Txt v="small" c="ink3" lines={1}>{`${st.text} · ${g.leagueName}`}</Txt></View>
          </View>
          {s?.left != null && <Txt v="num" style={{ fontSize: 20 }}>{`${s.left}:${s.right}`}</Txt>}
        </View>
        <View style={{ gap: 6 }}>{x.legs.map((p) => <LegRow key={p.pubkey} p={p} />)}</View>
        <Nums paid={x.cost} worth={x.worth} pays={x.best} />
      </Card>
    </Pressable>
  );
}

function QuestionCard({ p }: { p: Position }) {
  const worth = p.valueUsd ?? (p.sellPrice ?? 0) * p.contracts;
  return (
    <Pressable onPress={() => { tap(); if (p.eventId) router.push(`/q/${encodeURIComponent(p.eventId)}`); }}>
      <Card style={{ gap: 12 }} pad={16}>
        <Txt v="title" lines={2}>{p.eventTitle ?? p.marketTitle}</Txt>
        <LegRow p={p} />
        <Nums paid={p.costUsd} worth={worth} pays={p.payoutUsd} />
      </Card>
    </Pressable>
  );
}


