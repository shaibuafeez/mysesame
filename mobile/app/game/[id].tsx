// One game. A photograph of its sport behind a big scoreboard; for a match with a free broadcast,
// Watch live swaps the scoreboard for the stream in place, with the score and each side's live
// price in a bar underneath (tap a price to bet). Below, every market grouped the way a fan thinks.

import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';
import { StatusBar } from 'expo-status-bar';
import type { EventView, Mkt } from '../../../lib/gd/types';
import { API, useEventView } from '../../src/api';
import { odds, kickoff, leadOf, marketName, periodLabel, shortName, sideName, sides, typeLabel, typeRank } from '../../src/format';
import { PLATFORM_COLOR } from '../../src/games';
import { useTicket } from '../../src/ticket';
import { tailFrom } from '../../../lib/gd/people';
import { isThin } from '../../../lib/gd/odds';
import { Roll } from '../../src/roll';
import { useTheme } from '../../src/theme';
import { Card, Cover, Dot, Flash, GlassChip, Icon, SectionHead, Seg, TeamLogo, tap, Txt } from '../../src/ui';
import { SkHero, SkRows } from '../../src/loading';
import { AskButton } from '../../src/agentui';

export default function GameScreen() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { id, watch, m: buyKey, side, ask, from, px } = useLocalSearchParams<{ id: string; watch?: string; m?: string; side?: string; ask?: string; from?: string; px?: string }>();
  const { data: v, err } = useEventView(String(id));
  const [watching, setWatching] = useState(watch === '1');
  // A link with ?m=<market>&side=yes|no opens the ticket on that side once, as on the website.
  const { open } = useTicket();
  const [usedKey, setUsedKey] = useState<string | null>(null);
  if (buyKey && v && usedKey !== buyKey) {
    setUsedKey(buyKey);
    const mk = v.markets.find((x) => x.id === buyKey);
    // From "Same bet": whose bet this copies and the price they got.
    if (mk && mk.status === 'open') setTimeout(() => open({ m: mk, isYes: side !== 'no', tail: tailFrom(from ?? null, px ?? null) }), 300);
  }

  if (!v) {
    return (
      <View style={{ flex: 1, backgroundColor: t.bg, paddingTop: insets.top + 8, paddingHorizontal: 18, gap: 18 }}>
        <BackBtn />
        {err ? <Txt v="body" c="dn">{err}</Txt> : <><SkHero height={380} /><SkRows n={3} /></>}
      </View>
    );
  }
  const g = v.game;
  const canWatch = !!g.stream && g.live;
  return (
    <ScrollView style={{ flex: 1, backgroundColor: t.bg }} contentContainerStyle={{ paddingBottom: insets.bottom + 40 }}>
      {watching && canWatch ? <Player v={v} top={insets.top} onClose={() => setWatching(false)} />
        : <Scoreboard v={v} top={insets.top} onWatch={canWatch ? () => { tap(); setWatching(true); } : undefined} />}
      <View style={{ paddingHorizontal: 18, marginTop: 18 }}>
        <AskButton game={g} autoOpen={__DEV__ && ask === '1'} />
      </View>
      <View style={{ paddingHorizontal: 18, marginTop: 26 }}>
        <Markets v={v} />
      </View>
    </ScrollView>
  );
}

function TeamCol({ team, sport, dim }: { team: EventView['game']['left']; sport: string; dim: boolean }) {
  return (
    <View style={{ flex: 1, alignItems: 'center', gap: 10, opacity: dim ? 0.75 : 1 }}>
      <TeamLogo t={team} size={60} />
      <Txt v="h3" c="white" lines={2} style={{ textAlign: 'center', fontSize: 17, textShadowColor: 'rgba(0,0,0,0.4)', textShadowRadius: 10 }}>{sideName(team, sport)}</Txt>
    </View>
  );
}

function BackBtn({ glass }: { glass?: boolean }) {
  const t = useTheme();
  return (
    <Pressable onPress={() => router.back()} accessibilityLabel="Back" style={{ width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: glass ? 'rgba(0,0,0,0.35)' : t.card, borderWidth: glass ? 1 : 0, borderColor: 'rgba(255,255,255,0.35)' }}>
      <Icon name="back" size={20} color={glass ? '#FFFFFF' : t.ink} />
    </Pressable>
  );
}

function Scoreboard({ v, top, onWatch }: { v: EventView; top: number; onWatch?: () => void }) {
  const { game: g, score: s } = v;
  const [l, r] = leadOf(s);
  const started = !!s || g.live;
  const ss = sides(g);
  return (
    <View style={{ height: 380 + top, backgroundColor: '#1B1915', overflow: 'hidden', borderBottomLeftRadius: 30, borderBottomRightRadius: 30 }}>
      <Cover g={g} mark={false} />
      <View style={{ position: 'absolute', top: top + 8, left: 16, right: 16, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <BackBtn glass />
        <GlassChip><Txt v="smallB" c="white" lines={1}>{g.leagueName}</Txt></GlassChip>
        <GlassChip>{s?.live && !s.ended && <Dot color="#FFFFFF" />}<Txt v="smallB" c="white">{s ? periodLabel(s) : started ? 'Live' : kickoff(g.beginAt, v.now)}</Txt></GlassChip>
        {onWatch && g.stream && (
          <Pressable onPress={onWatch}>
            <GlassChip color={PLATFORM_COLOR[g.stream.kind]}>
              <Icon name="play" size={11} color="#fff" fill />
              <Txt v="smallB" c="white">Watch live</Txt>
            </GlassChip>
          </Pressable>
        )}
      </View>
      <View style={{ position: 'absolute', top: top + 72, left: 12, right: 12, flexDirection: 'row', alignItems: 'flex-start' }}>
        <TeamCol team={g.left} sport={g.sport} dim={r} />
        <View style={{ width: s?.left != null && /\s/.test(s.left) ? 128 : 112, alignItems: 'center', paddingTop: 8 }}>
          <Txt v="hero" c="white" style={{ fontSize: s?.left != null && /\s/.test(s.left) ? 28 : 52, lineHeight: 56, textShadowColor: 'rgba(0,0,0,0.4)', textShadowRadius: 14, textAlign: 'center' }}>
            {s?.left != null ? `${s.left}:${s.right}` : started ? 'Live' : kickoff(g.beginAt, v.now)}
          </Txt>
        </View>
        <TeamCol team={g.right} sport={g.sport} dim={l} />
      </View>
      {ss.length > 0 && (
        <View style={{ position: 'absolute', left: 12, right: 12, bottom: 12, borderRadius: 22, padding: 14, gap: 10, backgroundColor: 'rgba(0,0,0,0.35)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.25)' }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            {ss.map((x) => <Txt key={x.m.id} v="bodyB" c="white" style={{ fontSize: 13.5 }}>{x.draw ? `Draw ${x.pct ?? '-'}%` : `${shortName(x.name)} ${x.pct ?? '-'}%`}</Txt>)}
          </View>
          <View style={{ flexDirection: 'row', height: 7, borderRadius: 7, overflow: 'hidden', gap: 2, backgroundColor: 'rgba(255,255,255,0.2)' }}>
            {ss.map((x, i) => <View key={x.m.id} style={{ flex: Math.max(1, x.pct ?? 0), backgroundColor: x.draw ? 'rgba(255,255,255,0.45)' : i === 0 ? '#FFFFFF' : 'rgba(255,255,255,0.75)' }} />)}
          </View>
        </View>
      )}
    </View>
  );
}

/** The match's broadcast in place of the scoreboard, with the bet one tap away underneath. */
function Player({ v, top, onClose }: { v: EventView; top: number; onClose: () => void }) {
  const t = useTheme();
  const { open, pick } = useTicket();
  const { game: g, score: s } = v;
  const st = g.stream!;
  const host = API.replace(/^https?:\/\//, '').replace(/[:/].*$/, '');
  // Twitch only plays inside pages it is told about, so the stream sits in a tiny page whose
  // address is the Sesame site; Kick and YouTube take their embed directly.
  const src = st.kind === 'twitch' ? `https://player.twitch.tv/?channel=${encodeURIComponent(st.channel)}&parent=${host}&autoplay=true&muted=true`
    : st.kind === 'kick' ? `https://player.kick.com/${encodeURIComponent(st.channel)}?autoplay=true&muted=true`
      : `https://www.youtube-nocookie.com/embed/${encodeURIComponent(st.channel)}?autoplay=1&mute=1&playsinline=1`;
  const html = `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{margin:0;height:100%;background:#000}iframe{border:0;width:100%;height:100%}</style></head><body><iframe src="${src}" allow="autoplay; fullscreen; encrypted-media; picture-in-picture" allowfullscreen></iframe></body></html>`;
  const ss = sides(g);
  return (
    <View style={{ backgroundColor: '#000', paddingTop: top, borderBottomLeftRadius: 26, borderBottomRightRadius: 26, overflow: 'hidden' }}>
      <StatusBar style="light" />
      <View style={{ width: '100%', aspectRatio: 16 / 9, backgroundColor: '#000' }}>
        <WebView source={{ html, baseUrl: API }} allowsInlineMediaPlayback mediaPlaybackRequiresUserAction={false} allowsFullscreenVideo style={{ backgroundColor: '#000' }} />
      </View>
      <View style={{ padding: 12, gap: 10, backgroundColor: '#0E0E0E' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Pressable onPress={() => router.back()} accessibilityLabel="Back" style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(255,255,255,0.1)', alignItems: 'center', justifyContent: 'center' }}><Icon name="back" size={18} color="#fff" /></Pressable>
          <Dot color="#FFFFFF" />
          <Txt v="bodyB" c="white" lines={1} style={{ flex: 1, fontSize: 14.5 }}>
            {`${shortName(g.left.name)}  ${s?.left != null ? `${s.left} : ${s.right}` : 'v'}  ${shortName(g.right.name)}`}
          </Txt>
          <Pressable onPress={() => { tap(); onClose(); }} accessibilityLabel="Stop watching" style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(255,255,255,0.1)', alignItems: 'center', justifyContent: 'center' }}><Icon name="close" size={16} color="#fff" /></Pressable>
        </View>
        <View style={{ flexDirection: 'row', gap: 6 }}>
          {ss.map((x) => {
            const on = pick?.m.id === x.m.id && pick.isYes;
            return (
              <Pressable key={x.m.id} disabled={x.m.price.buyYes == null} onPress={() => open({ m: x.m, isYes: true, label: x.draw ? 'Draw' : `${shortName(x.name)} to win` })}
                style={({ pressed }) => ({ flex: 1, height: 52, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? '#FFFFFF' : pressed ? 'rgba(255,255,255,0.18)' : 'rgba(255,255,255,0.09)' })}>
                <Flash value={x.m.price.buyYes} radius={14} />
                <Txt v="small" lines={1} style={{ color: on ? '#000' : 'rgba(255,255,255,0.7)', fontSize: 11.5 }}>{x.draw ? 'Draw' : shortName(x.name)}</Txt>
                <Roll text={odds(x.m.price.buyYes)} size={18} color={on ? '#000' : '#fff'} />
              </Pressable>
            );
          })}
        </View>
        <Txt v="small" style={{ color: 'rgba(255,255,255,0.5)', textAlign: 'center' }}>{`Live on ${st.kind === 'twitch' ? 'Twitch' : st.kind === 'kick' ? 'Kick' : 'YouTube'}, muted. Streams run a few seconds behind; odds are live.`}</Txt>
      </View>
      <View style={{ height: 0, backgroundColor: t.bg }} />
    </View>
  );
}

function Markets({ v }: { v: EventView }) {
  const t = useTheme();
  const { open, pick } = useTicket();
  const groups = useMemo(() => {
    const by = new Map<string, Mkt[]>();
    for (const m of v.markets) { const k = m.type ?? 'other'; if (!by.has(k)) by.set(k, []); by.get(k)!.push(m); }
    return [...by.entries()].sort((a, b) => typeRank(a[0]) - typeRank(b[0]));
  }, [v.markets]);
  const [type, setType] = useState<string | null>(null);
  const cur = groups.find(([k]) => k === type) ?? groups[0];
  if (!cur) return <Txt v="body" c="ink3">No markets are listed on this game right now.</Txt>;
  const [, list] = cur;
  const picked = (m: Mkt, yes: boolean) => pick?.m.id === m.id && pick.isYes === yes;
  // Who wins, the sportsbook way: one row of odds, plus double chance when a draw exists.
  const result = cur[0] === 'moneyline' && list.length >= 2 && list.length <= 3 && list.every((m) => m.status === 'open')
    ? orderAsGame(list, v.game.winner) : null;
  return (
    <View>
      <SectionHead sub={`${v.markets.length} markets on this game`} title="Pick a side" />
      {groups.length > 1 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 14, marginHorizontal: -18 }} contentContainerStyle={{ paddingHorizontal: 18 }}>
          <Seg items={groups.map(([k]) => ({ key: k, label: typeLabel(k) }))} value={cur[0]} onChange={setType} counts={Object.fromEntries(groups.map(([k, l]) => [k, l.length]))} />
        </ScrollView>
      )}
      {result ? <ResultCard ms={result} picked={picked} open={open} /> : (
      <Card pad={0} style={{ overflow: 'hidden' }}>
        {list.slice(0, 30).map((m, i) => {
          const isOpen = m.status === 'open';
          const thin = isOpen && isThin(m.price);
          return (
            <View key={m.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderTopWidth: i ? 1 : 0, borderTopColor: t.line }}>
              <View style={{ flex: 1, gap: 2 }}>
                <Txt v="bodyB" lines={2} style={{ fontSize: 15 }}>{m.type === 'moneyline' && !/^draw$/i.test(m.title) ? `${shortName(m.title)} win` : marketName(m)}</Txt>
                {(!isOpen || thin) && <Txt v="small" c="ink3">{!isOpen ? (m.result ? `Result: ${m.result}` : 'Closed while it waits for a result') : 'Few offers right now'}</Txt>}
              </View>
              {([true, false] as const).filter((yes) => yes || m.noLabel).map((yes) => {
                const p = yes ? m.price.buyYes : m.price.buyNo;
                const on = picked(m, yes);
                return (
                  <Pressable key={String(yes)} disabled={!isOpen || thin || p == null} onPress={() => open({ m, isYes: yes })}
                    style={({ pressed }) => ({ minWidth: 70, height: 52, paddingHorizontal: 10, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? t.ink : pressed ? t.press : t.soft, opacity: !isOpen || p == null ? 0.4 : 1 })}>
                    <Flash value={p} radius={15} />
                    <Txt v="small" c={on ? 'onInk' : 'ink3'} lines={1} style={{ fontSize: 11 }}>{yes ? yesWord(m) : m.noLabel ?? 'No'}</Txt>
                    <Roll text={thin ? '-' : odds(p)} size={17} color={on ? t.onInk : t.ink} />
                  </Pressable>
                );
              })}
            </View>
          );
        })}
      </Card>
      )}
    </View>
  );
}

/** The word over a market's first button: "Yes", the outcome's own short label ("O 2.5"), or "Back". */
function yesWord(m: Mkt): string {
  if (/^yes$/i.test(m.yesLabel)) return 'Yes';
  return m.yesLabel && m.yesLabel !== m.title && m.yesLabel.length <= 14 ? m.yesLabel : 'Back';
}

/** Winner markets in the game's own order: left side, draw, right side. */
function orderAsGame(list: Mkt[], winner: Mkt[]): Mkt[] {
  const at = (m: Mkt) => { const i = winner.findIndex((w) => w.id === m.id); return i < 0 ? 99 : i; };
  return list.slice().sort((a, b) => at(a) - at(b));
}

/** Match result (and double chance) as rows of odds, as on the website. Double chance is the same
 *  markets' other sides: "Not Angers" is Monaco or draw, "No draw" is either team. */
function ResultCard({ ms, picked, open }: { ms: Mkt[]; picked: (m: Mkt, yes: boolean) => boolean; open: ReturnType<typeof useTicket>['open'] }) {
  const t = useTheme();
  const name = (m: Mkt) => (/^draw$/i.test(m.title) ? 'Draw' : shortName(marketName(m)));
  const draw = ms.length === 3 ? ms.find((m) => /^draw$/i.test(m.title)) ?? null : null;
  const teams = ms.filter((m) => m !== draw);
  const double = draw && teams.length === 2 && ms.every((m) => m.noLabel && m.price.buyNo != null)
    ? [
        { m: teams[1], label: `${name(teams[0])} or draw` },
        { m: draw, label: `${name(teams[0])} or ${name(teams[1])}` },
        { m: teams[0], label: `Draw or ${name(teams[1])}` },
      ]
    : null;
  const btn = (m: Mkt, yes: boolean, label: string, ticketLabel: string) => {
    const thin = isThin(m.price);
    const p = yes ? m.price.buyYes : m.price.buyNo;
    const on = picked(m, yes);
    return (
      <Pressable key={`${m.id}:${yes}`} disabled={thin || p == null} onPress={() => open({ m, isYes: yes, label: ticketLabel })}
        style={({ pressed }) => ({ flex: 1, minHeight: 58, paddingVertical: 8, paddingHorizontal: 6, borderRadius: 15, alignItems: 'center', justifyContent: 'center', gap: 2, backgroundColor: on ? t.ink : pressed ? t.press : t.soft, opacity: thin || p == null ? 0.4 : 1 })}>
        <Flash value={p} radius={15} />
        <Txt v="small" c={on ? 'onInk' : 'ink3'} lines={2} style={{ fontSize: 11.5, textAlign: 'center' }}>{label}</Txt>
        <Roll text={thin ? '-' : odds(p)} size={18} color={on ? t.onInk : t.ink} />
      </Pressable>
    );
  };
  return (
    <Card style={{ gap: 10 }}>
      <Txt v="small" c="ink3" style={{ fontWeight: '600' }}>{draw ? 'Match result' : 'Who wins'}</Txt>
      <View style={{ flexDirection: 'row', gap: 8 }}>{ms.map((m) => btn(m, true, name(m), /^draw$/i.test(m.title) ? 'Draw' : `${name(m)} to win`))}</View>
      {double && <>
        <Txt v="small" c="ink3" style={{ fontWeight: '600', marginTop: 6 }}>Double chance</Txt>
        <View style={{ flexDirection: 'row', gap: 8 }}>{double.map((d) => btn(d.m, false, d.label, d.label))}</View>
      </>}
    </Card>
  );
}
