// People in the app: who you follow (kept on this phone, like the website keeps them in the
// browser), their newest bets, "Same bet" (opens the same side in your ticket, with whose bet it
// copies), the "Live now" row, and a toast when someone you follow bets while the app is open.
// One feed poll is shared by every screen. Live rooms open the website's room page inside the app
// (Expo Go has no WebRTC of its own).
//
// In development only, sesame://leaders?seed=1 follows this week's top bettors, for checking
// screens without tapping.

import AsyncStorage from '@react-native-async-storage/async-storage';
import { router } from 'expo-router';
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Pressable, ScrollView, Text, View } from 'react-native';
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path, Rect } from 'react-native-svg';
import { agoShort, move, usd0 } from '../../lib/gd/people';
import type { FeedBet, Leaders, PeopleFeed } from '../../lib/gd/types';
import { getJson, usePoll } from './api';
import { Character } from './character';
import { odds, shortAddr } from './format';
import { ease, spring } from './motion';
import { F, useTheme } from './theme';
import { tap, Txt } from './ui';

const KEY = 'sesame.people';
export const LIVE_URL = (process.env.EXPO_PUBLIC_LIVE_URL ?? '').replace(/\/$/, '');

interface Api {
  follows: string[];
  isFollowing: (o: string) => boolean;
  toggle: (o: string) => void;
  setAll: (list: string[]) => void;
  feed: PeopleFeed | null;
  feedErr: string | null;
}
const Ctx = createContext<Api | null>(null);

export function usePeople(): Api {
  const c = useContext(Ctx);
  if (!c) throw new Error('usePeople outside PeopleProvider');
  return c;
}

export function PeopleProvider({ children }: { children: ReactNode }) {
  const [follows, setFollows] = useState<string[]>([]);
  useEffect(() => {
    void AsyncStorage.getItem(KEY).then((s) => {
      try { const v = JSON.parse(s ?? '[]'); if (Array.isArray(v)) setFollows(v.filter((x) => typeof x === 'string')); } catch { /* fresh */ }
    });
  }, []);
  const save = useCallback((list: string[]) => {
    const next = [...new Set(list)].slice(0, 20);
    setFollows(next);
    void AsyncStorage.setItem(KEY, JSON.stringify(next));
  }, []);
  const toggle = useCallback((o: string) => {
    tap();
    setFollows((cur) => {
      const next = cur.includes(o) ? cur.filter((x) => x !== o) : [o, ...cur].slice(0, 20);
      void AsyncStorage.setItem(KEY, JSON.stringify(next));
      return next;
    });
  }, []);
  const key = [...follows].sort().join(',');
  const { data: feed, err: feedErr } = usePoll<PeopleFeed>(key ? `/api/gd/people?owners=${key}` : null, 30_000);
  const value = useMemo<Api>(() => ({ follows, isFollowing: (o) => follows.includes(o), toggle, setAll: save, feed: key ? feed : null, feedErr }), [follows, toggle, save, feed, feedErr, key]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** Development only: follow this week's top bettors. */
export async function seedFollows(setAll: (l: string[]) => void) {
  if (!__DEV__) return;
  const top = await getJson<Leaders>('/api/gd/leaders?period=weekly&metric=volume').catch(() => null);
  if (top?.leaders.length) setAll(top.leaders.slice(0, 4).map((l) => l.owner));
}

/** "Same bet": the game (or question) with that side open in the ticket, and whose bet it copies. */
export function sameBet(b: Pick<FeedBet, 'eventId' | 'marketId' | 'isYes' | 'owner' | 'price' | 'sports'>) {
  tap();
  const params = { id: b.eventId, m: b.marketId, side: b.isYes ? 'yes' : 'no', from: b.owner, px: b.price.toFixed(4) };
  router.push({ pathname: b.sports ? '/game/[id]' : '/q/[id]', params });
}

// ── pieces ──────────────────────────────────────────────────────────────────────────────────────

/** `onDark`: on an ink card (the leaderboard's first place), where the ink button would vanish. */
export function FollowButton({ owner, small, onDark }: { owner: string; small?: boolean; onDark?: boolean }) {
  const t = useTheme();
  const { isFollowing, toggle } = usePeople();
  const on = isFollowing(owner);
  const bg = onDark ? (on ? 'transparent' : '#FFFFFF') : on ? t.card : t.ink;
  const fg = onDark ? (on ? '#FFFFFF' : '#121110') : on ? t.ink : t.onInk;
  const bd = onDark ? (on ? 'rgba(255,255,255,0.35)' : '#FFFFFF') : on ? t.track2 : t.ink;
  return (
    <Pressable onPress={() => toggle(owner)} accessibilityRole="button" accessibilityState={{ selected: on }}
      style={({ pressed }) => ({ height: small ? 34 : 40, minWidth: small ? 92 : 112, paddingHorizontal: small ? 12 : 16, borderRadius: 20, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5,
        backgroundColor: bg, borderWidth: 1, borderColor: bd, transform: [{ scale: pressed ? 0.97 : 1 }] })}>
      {on && <Svg width={12} height={12} viewBox="0 0 24 24"><Path d="M5 12.5l4.5 4.5L19 7.5" stroke={fg} strokeWidth={3} fill="none" strokeLinecap="round" strokeLinejoin="round" /></Svg>}
      <Text style={{ ...F.bodySemi, fontSize: small ? 13 : 14, color: fg }}>{on ? 'Following' : 'Follow'}</Text>
    </Pressable>
  );
}

function Bars({ color }: { color: string }) {
  return (
    <Svg width={11} height={11} viewBox="0 0 12 12">
      <Rect x={0} y={5} width={2.4} height={7} rx={1.2} fill={color} /><Rect x={4.8} y={1} width={2.4} height={11} rx={1.2} fill={color} /><Rect x={9.6} y={6.5} width={2.4} height={5.5} rx={1.2} fill={color} />
    </Svg>
  );
}

function SameButton({ b, full }: { b: FeedBet; full?: boolean }) {
  const t = useTheme();
  return (
    <Pressable onPress={() => sameBet(b)} accessibilityRole="button"
      style={({ pressed }) => ({ height: 40, paddingHorizontal: 16, borderRadius: 14, backgroundColor: t.ink, alignItems: 'center', justifyContent: 'center', alignSelf: full ? 'stretch' : 'auto', transform: [{ scale: pressed ? 0.97 : 1 }] })}>
      <Text style={{ ...F.bodySemi, fontSize: 14, color: t.onInk }}>Same bet</Text>
    </Pressable>
  );
}

export function BetCard({ b, now, compact }: { b: FeedBet; now: number; compact?: boolean }) {
  const t = useTheme();
  const d = move(b);
  return (
    <View style={{ backgroundColor: t.card, borderRadius: 20, padding: compact ? 12 : 14, gap: compact ? 10 : 12, width: compact ? 250 : undefined }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Character owner={b.owner} size={compact ? 28 : 36} />
        <Txt v="bodyB" style={{ flex: 1, fontSize: 14 }}>{shortAddr(b.owner)}</Txt>
        <Txt v="small" c="ink2">{agoShort(b.at, now)}</Txt>
      </View>
      <View style={{ flexDirection: compact ? 'column' : 'row', alignItems: compact ? 'stretch' : 'center', gap: compact ? 10 : 12 }}>
        <View style={{ flex: compact ? undefined : 1, gap: 3 }}>
          <Txt v="h3" lines={1} style={{ fontSize: compact ? 15.5 : 17 }}>{`${usd0(b.costUsd)} on ${b.pick}`}</Txt>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            {b.open && b.sports && <Bars color={t.ink} />}
            <Text style={{ ...F.body, fontSize: 13.5, color: t.ink2 }}>
              {`odds ${odds(b.price)}`}{b.now != null && b.open ? ', ' : ''}
              {b.now != null && b.open && <Text style={{ ...F.bodySemi, color: d > 0 ? t.up : d < 0 ? t.dn : t.ink }}>{`now ${odds(b.now)}`}</Text>}
            </Text>
          </View>
          {!compact && <Txt v="small" c="ink3" lines={1}>{b.game}</Txt>}
        </View>
        {b.open ? <SameButton b={b} full={compact} /> : (
          <View style={{ height: 30, paddingHorizontal: 12, borderRadius: 15, backgroundColor: t.track, justifyContent: 'center', alignSelf: compact ? 'flex-start' : 'auto' }}>
            <Txt v="smallB" c="ink2" style={{ fontSize: 13 }}>Settled</Txt>
          </View>
        )}
      </View>
    </View>
  );
}

/** On the board: the newest open bets from people you follow. */
export function FollowingRow() {
  const t = useTheme();
  const { follows, feed } = usePeople();
  const open = (feed?.items ?? []).filter((b) => b.open).slice(0, 8);
  if (!follows.length || !open.length) return null;
  const now = feed?.now ?? Date.now();
  return (
    <View style={{ marginTop: 10, gap: 10 }}>
      <Pressable onPress={() => { tap(); router.navigate('/leaders'); }} style={{ paddingHorizontal: 18, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <Txt v="h3" style={{ fontSize: 19 }}>Following</Txt>
        <Svg width={16} height={16} viewBox="0 0 24 24"><Path d="M9 6l6 6-6 6" stroke={t.ink3} strokeWidth={2.4} fill="none" strokeLinecap="round" strokeLinejoin="round" /></Svg>
      </Pressable>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 18, gap: 10 }}>
        {open.map((b) => <BetCard key={b.id} b={b} now={now} compact />)}
      </ScrollView>
    </View>
  );
}

// ── live now ────────────────────────────────────────────────────────────────────────────────────

export interface LiveListed { key: string; title: string; game: { id: string; title: string } | null; startedAt: number; watching: number }

export function useLiveList(everyMs = 20_000) {
  const [rooms, setRooms] = useState<LiveListed[]>([]);
  useEffect(() => {
    if (!LIVE_URL) return;
    let dead = false;
    const load = () => fetch(`${LIVE_URL}/l/list`).then((r) => (r.ok ? r.json() : null)).then((j) => { if (!dead) setRooms(Array.isArray(j?.rooms) ? j.rooms : []); }).catch(() => {});
    void load();
    let tm = setInterval(load, everyMs);
    const sub = AppState.addEventListener('change', (s) => { clearInterval(tm); if (s === 'active') { void load(); tm = setInterval(load, everyMs); } });
    return () => { dead = true; clearInterval(tm); sub.remove(); };
  }, [everyMs]);
  return rooms;
}

const tidy = (s: string) => s.replace(/^[^:]{2,60}:\s+/, '').replace(/\s+vs\.?\s+/i, ' v ');
const mins = (ms: number) => { const m = Math.max(0, Math.floor(ms / 60_000)); return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}m`; };

/** "Live now": people streaming right now. Tapping opens their room. */
export function LiveNowRow({ inset = 18 }: { inset?: number }) {
  const t = useTheme();
  const rooms = useLiveList();
  if (!rooms.length) return null;
  const now = Date.now();
  return (
    <View style={{ marginTop: 10, gap: 10 }}>
      <View style={{ paddingHorizontal: inset, flexDirection: 'row', alignItems: 'center', gap: 7 }}>
        <Bars color={t.ink} />
        <Txt v="h3" style={{ fontSize: 19 }}>Live now</Txt>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: inset, gap: 10 }}>
        {rooms.map((r) => (
          <Pressable key={r.key} onPress={() => { tap(); router.push({ pathname: '/live/[key]', params: { key: r.key } }); }}
            style={({ pressed }) => ({ width: 250, flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 20, backgroundColor: t.card, transform: [{ scale: pressed ? 0.98 : 1 }] })}>
            <View>
              <View style={{ borderRadius: 30, borderWidth: 2.5, borderColor: t.ink }}><Character owner={r.key} size={52} /></View>
              <View style={{ position: 'absolute', bottom: -6, alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: 6, height: 16, borderRadius: 8, backgroundColor: t.ink }}>
                <Text style={{ ...F.bodyBold, fontSize: 9.5, color: t.onInk, letterSpacing: 0.4 }}>LIVE</Text>
              </View>
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Txt v="bodyB" style={{ fontSize: 14.5 }}>{shortAddr(r.key)}</Txt>
              <Txt v="small" c="ink2" lines={1}>{tidy(r.game?.title ?? r.title ?? 'Live')}</Txt>
              <Txt v="small" c="ink3">{`${r.watching} watching · ${mins(now - r.startedAt)}`}</Txt>
            </View>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

// ── toast ───────────────────────────────────────────────────────────────────────────────────────

/** A toast when someone you follow places a new bet while the app is open (the feed refreshes
 *  every 30 s). Sits above the tab bar like the agent's toast. */
export function FollowToast() {
  const insets = useSafeAreaInsets();
  const { feed } = usePeople();
  const seen = useRef<Set<string> | null>(null);
  const [show, setShow] = useState<FeedBet | null>(null);
  const y = useSharedValue(140);
  useEffect(() => {
    if (!feed) return;
    if (seen.current === null) { seen.current = new Set(feed.items.map((b) => b.id)); return; }
    const fresh = feed.items.find((b) => b.open && !seen.current!.has(b.id) && Date.now() - b.at < 15 * 60_000);
    feed.items.forEach((b) => seen.current!.add(b.id));
    if (!fresh) return;
    setShow(fresh);
    y.value = withSpring(0, spring.sheet);
    const tm = setTimeout(() => { y.value = withTiming(160, { duration: 260, easing: ease.out }, (d) => { if (d) runOnJS(setShow)(null); }); }, 7000);
    return () => clearTimeout(tm);
  }, [feed, y]);
  const st = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
  if (!show) return null;
  return (
    <Animated.View pointerEvents="box-none" style={[{ position: 'absolute', left: 16, right: 16, bottom: insets.bottom + 86 }, st]}>
      <View accessibilityRole="alert" style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, paddingLeft: 12, borderRadius: 18, backgroundColor: '#1F1F1F',
        shadowColor: '#000', shadowOpacity: 0.3, shadowRadius: 20, shadowOffset: { width: 0, height: 10 } }}>
        <Character owner={show.owner} size={30} />
        <Text numberOfLines={1} style={{ ...F.bodySemi, flex: 1, fontSize: 14, color: '#FFFFFF' }}>{`${shortAddr(show.owner)} bet ${usd0(show.costUsd)} on ${show.pick}`}</Text>
        <Pressable onPress={() => { const b = show; y.value = withTiming(160, { duration: 200 }); setShow(null); sameBet(b); }}
          style={{ height: 34, paddingHorizontal: 12, borderRadius: 12, backgroundColor: '#FFFFFF', justifyContent: 'center' }}>
          <Text style={{ ...F.bodySemi, fontSize: 13.5, color: '#121110' }}>Same bet</Text>
        </Pressable>
      </View>
    </Animated.View>
  );
}
