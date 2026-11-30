// Game cards shared by the board and the markets tab: the big live game whose sides are prices,
// a live row with score and chances, and a coming-up tile.

import { router } from 'expo-router';
import { Pressable, View } from 'react-native';
import type { Game, Score } from '../../lib/gd/types';
import { countdown, kickoff, leadOf, shortName, sideName, sides, statusOf } from './format';
import { useTicket } from './ticket';
import { Roll } from './roll';
import { useTheme } from './theme';
import { Cover, Dot, Flash, GlassChip, Icon, OddsBar, tap, TeamLogo, Txt } from './ui';
import { AgentBadge } from './agentui';

export const PLATFORM_COLOR: Record<string, string> = { twitch: 'rgba(255,69,58,0.26)', kick: 'rgba(255,69,58,0.26)', youtube: 'rgba(255,69,58,0.26)' };

/** The biggest live game: its sides are the buttons. */
export function Hero({ g, s, now }: { g: Game; s?: Score; now: number }) {
  const t = useTheme();
  const { open } = useTicket();
  const st = statusOf(g, s, now);
  const [l, r] = leadOf(s);
  const ss = sides(g);
  return (
    <Pressable onPress={() => { tap(); router.push(`/game/${encodeURIComponent(g.id)}`); }} style={({ pressed }) => ({ marginHorizontal: 18, marginTop: 8, height: 460, borderRadius: 30, overflow: 'hidden', backgroundColor: '#1B1915', transform: [{ scale: pressed ? 0.985 : 1 }] })}>
      <Cover g={g} />
      <View style={{ position: 'absolute', top: 16, left: 16, right: 16, flexDirection: 'row', gap: 8 }}>
        <GlassChip><Txt v="smallB" c="white">{g.leagueName}</Txt></GlassChip>
        <GlassChip>{st.live && <Dot color="#FFFFFF" />}<Txt v="smallB" c="white">{st.text}</Txt></GlassChip>
        {g.stream && g.live && <GlassChip color={PLATFORM_COLOR[g.stream.kind]}><Icon name="play" size={11} color="#fff" fill /><Txt v="smallB" c="white">Watch</Txt></GlassChip>}
      </View>
      <View style={{ position: 'absolute', left: 20, right: 20, top: 84, gap: 14 }}>
        {[g.left, g.right].map((team, i) => {
          const score = i === 0 ? s?.left : s?.right;
          const trail = i === 0 ? r : l;
          return (
            <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 14, opacity: trail ? 0.72 : 1 }}>
              <TeamLogo t={team} size={52} />
              <Txt v="h1" c="white" lines={1} style={{ flex: 1, fontSize: 30, textShadowColor: 'rgba(0,0,0,0.35)', textShadowRadius: 12 }}>{sideName(team, g.sport)}</Txt>
              {score != null && (
                // Tennis comes as sets ("7 4 5"): each set its own figure, smaller, so the name keeps its room.
                <View style={{ flexDirection: 'row', gap: /\s/.test(score) ? 12 : 0 }}>
                  {score.split(/\s+/).map((x, k) => <Txt key={k} v="h1" c="white" style={{ fontSize: /\s/.test(score) ? 28 : 40, fontVariant: ['tabular-nums'] }}>{x}</Txt>)}
                </View>
              )}
            </View>
          );
        })}
      </View>
      <View style={{ position: 'absolute', left: 8, right: 8, bottom: 8, borderRadius: 22, backgroundColor: t.sheet, padding: 6 }}>
        <View style={{ flexDirection: 'row', gap: 6 }}>
          {ss.map((x) => (
            <Pressable key={x.m.id} disabled={x.m.price.buyYes == null} onPress={() => open({ m: x.m, isYes: true, label: x.draw ? 'Draw' : `${shortName(x.name)} to win` })}
              style={({ pressed }) => ({ flex: 1, height: 50, borderRadius: 16, backgroundColor: pressed ? t.press : t.soft, alignItems: 'center', justifyContent: 'center', gap: 0, transform: [{ scale: pressed ? 0.97 : 1 }] })}>
              <Flash value={x.m.price.buyYes} radius={16} />
              <Txt v="small" c="ink2" lines={1} style={{ maxWidth: '90%' }}>{x.draw ? 'Draw' : sideName({ ...g.left, name: x.name }, g.sport)}</Txt>
              <Roll text={x.m.price.buyYes != null ? `${Math.round(x.m.price.buyYes * 100)}¢` : '–'} size={18} color={t.ink} />
            </Pressable>
          ))}
        </View>
      </View>
    </Pressable>
  );
}

export function Row({ g, s, now, first }: { g: Game; s?: Score; now: number; first: boolean }) {
  const t = useTheme();
  const st = statusOf(g, s, now);
  const [l, r] = leadOf(s);
  const ss = sides(g);
  return (
    <Pressable onPress={() => { tap(); router.push(`/game/${encodeURIComponent(g.id)}`); }}
      style={({ pressed }) => ({ flexDirection: 'row', gap: 12, padding: 14, alignItems: 'center', backgroundColor: pressed ? t.soft : 'transparent', borderTopWidth: first ? 0 : 1, borderTopColor: t.line })}>
      <View style={{ width: 52, height: 52, borderRadius: 15, overflow: 'hidden', backgroundColor: t.track }}>
        <Cover g={g} shade={false} />
        {st.live && <View style={{ position: 'absolute', right: 4, bottom: 4, width: 18, height: 18, borderRadius: 7, backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center' }}><Dot size={9} color="#FFFFFF" /></View>}
      </View>
      <View style={{ flex: 1, gap: 6 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Txt v="label" c="ink3" lines={1} style={{ flex: 1 }}>{`${g.leagueName} · ${st.text}`}</Txt>
          <AgentBadge gameId={g.id} />
        </View>
        {[g.left, g.right].map((team, i) => (
          <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <TeamLogo t={team} size={20} />
            <Txt v="bodyB" c={(i === 0 ? r : l) ? 'ink3' : 'ink'} lines={1} style={{ flex: 1, fontSize: 14.5 }}>{sideName(team, g.sport)}</Txt>
            <Txt v="num" c={(i === 0 ? r : l) ? 'ink3' : 'ink'} style={{ fontSize: 16 }}>{(i === 0 ? s?.left : s?.right) ?? ''}</Txt>
          </View>
        ))}
        {ss.length > 0 && (
          <View style={{ gap: 4, marginTop: 2 }}>
            <OddsBar parts={ss.map((x, i) => ({ pct: x.pct, draw: x.draw, color: ss.length === 2 ? (i === 0 ? g.left.color : g.right.color) : null }))} height={5} />
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              {ss.map((x) => <Txt key={x.m.id} v="smallB" c="ink2" style={{ fontSize: 11.5 }}>{x.draw ? `Draw ${x.pct ?? '–'}%` : `${x.pct ?? '–'}%`}</Txt>)}
            </View>
          </View>
        )}
      </View>
      <Icon name="chev" size={16} color={t.ink4} />
    </Pressable>
  );
}

export function LaterTile({ g, now }: { g: Game; now: number }) {
  const t = useTheme();
  const cd = countdown(g.beginAt, now);
  const ss = sides(g);
  return (
    <Pressable onPress={() => { tap(); router.push(`/game/${encodeURIComponent(g.id)}`); }} style={({ pressed }) => ({ width: 270, height: 210, borderRadius: 26, overflow: 'hidden', backgroundColor: '#1B1915', transform: [{ scale: pressed ? 0.97 : 1 }] })}>
      <Cover g={g} salt={1} mark={false} />
      <View style={{ position: 'absolute', top: 12, left: 12, right: 12, flexDirection: 'row', justifyContent: 'space-between' }}>
        <GlassChip><Txt v="smallB" c="white" lines={1}>{g.leagueName}</Txt></GlassChip>
        <GlassChip><Txt v="smallB" c="white">{`${kickoff(g.beginAt, now)}${cd ? ` · ${cd}` : ''}`}</Txt></GlassChip>
      </View>
      <View style={{ position: 'absolute', left: 8, right: 8, bottom: 8, borderRadius: 20, backgroundColor: t.sheet, padding: 12, gap: 8 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <TeamLogo t={g.left} size={24} />
          <Txt v="title" lines={1} style={{ flex: 1, fontSize: 14.5 }}>{sideName(g.left, g.sport)}</Txt>
          <Txt v="small" c="ink4">v</Txt>
          <Txt v="title" lines={1} style={{ flex: 1, fontSize: 14.5, textAlign: 'right' }}>{sideName(g.right, g.sport)}</Txt>
          <TeamLogo t={g.right} size={24} />
        </View>
        {ss.length > 0 && <OddsBar parts={ss.map((x) => ({ pct: x.pct, draw: x.draw }))} height={5} />}
      </View>
    </Pressable>
  );
}

