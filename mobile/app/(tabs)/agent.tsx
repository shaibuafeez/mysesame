// The agent tab. Linked: its controls (on/off, today's limit, waiting bets, its rules, its pocket,
// AI apps, what it did). Not linked: how to connect it. Turning an agent on happens on the website,
// where the wallet signs the Swig setup; the app joins through the agent's private link.

import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  APPS, DAILY_CHOICES, PER_BET_CHOICES, SPORTS, STOP_CHOICES, oddsWord, losses, usd, type AgentRules, type AgentView,
} from '../../../lib/gd/agent';
import { isSet, useAgent } from '../../src/agent';
import { ago, Box, Choice, Cta, G, Glyph, LimitReached, Lock, Small, Switch, TodayCard } from '../../src/agentui';
import { useBarScroll } from '../../src/barScroll';
import { Sk } from '../../src/loading';
import { F, useTheme } from '../../src/theme';
import { tap, Txt } from '../../src/ui';

export default function AgentTab() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const a = useAgent();
  const { t: linkParam, edit } = useLocalSearchParams<{ t?: string; edit?: string }>();
  const onScroll = useBarScroll();
  const [editing, setEditing] = useState(false);
  const [usedParam, setUsedParam] = useState<string | null>(null);
  // Development: ?edit=1 opens the rules editor, for checking the screen without a tap.
  useEffect(() => { if (__DEV__ && edit === '1') setEditing(true); }, [edit]);

  // sesame://agent?t=<token> lands here.
  useEffect(() => {
    if (linkParam && linkParam !== usedParam && a.ready) { setUsedParam(linkParam); void a.link(String(linkParam)); }
  }, [linkParam, usedParam, a]);

  const v = a.view;
  const blocked = v?.events.find((e) => e.kind === 'blocked');
  const showBlock = isSet(v) && blocked && blocked.id !== a.seenBlock && v.now - blocked.at < 6 * 3600_000;

  return (
    <Animated.ScrollView onScroll={onScroll} scrollEventThrottle={16} style={{ flex: 1, backgroundColor: t.bg }} keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ paddingTop: insets.top + 12, paddingHorizontal: 18, paddingBottom: insets.bottom + 120, gap: 14, flexGrow: 1 }}>
      {!a.ready ? null
        : !a.token ? <NotLinked />
          : !v ? (a.err ? <Txt v="body" c="dn">{a.err}</Txt> : <View style={{ gap: 14 }}><Sk h={64} r={20} /><Sk h={90} r={20} /><Sk h={260} r={20} /></View>)
            : !isSet(v) ? <NotOn />
              : editing ? <Edit v={v} onDone={() => setEditing(false)} />
                : <Controls v={v} onEdit={() => setEditing(true)} />}
      {showBlock && blocked && <LimitReached v={v} e={blocked} onClosed={() => a.markSeen(blocked.id)} />}
    </Animated.ScrollView>
  );
}

// ── not linked yet ──────────────────────────────────────────────────────────────────────────────

function NotLinked() {
  const t = useTheme();
  const a = useAgent();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [bad, setBad] = useState(false);
  const go = async () => {
    setBusy(true); setBad(false);
    const ok = await a.link(text);
    setBusy(false);
    if (!ok) setBad(true);
  };
  return (
    <View style={{ flex: 1, gap: 22 }}>
      <View style={{ alignItems: 'center', gap: 16, paddingTop: 40 }}>
        <Glyph size={72} />
        <Txt v="h1" style={{ fontSize: 30 }}>Your agent</Txt>
        <Txt v="body" c="ink2" style={{ textAlign: 'center' }}>Turn it on at the website, then paste its link here.</Txt>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, padding: 8, paddingLeft: 16, borderRadius: 20, backgroundColor: t.card }}>
        <G name="link" size={18} color={t.ink2} width={2.2} />
        <TextInput value={text} onChangeText={(x) => { setText(x); setBad(false); }} placeholder="Paste link" placeholderTextColor={t.ink3} autoCapitalize="none" autoCorrect={false}
          accessibilityLabel="Your agent's link" selectionColor={t.ink} onSubmitEditing={() => void go()} returnKeyType="go"
          style={{ flex: 1, height: 44, ...F.body, fontSize: 15, color: t.ink }} />
        <Pressable accessibilityRole="button" disabled={busy || !text.trim()} onPress={() => { tap(); void go(); }}
          style={{ height: 44, paddingHorizontal: 18, borderRadius: 14, backgroundColor: t.ink, justifyContent: 'center', opacity: busy || !text.trim() ? 0.45 : 1 }}>
          <Text style={{ ...F.bodySemi, fontSize: 15, color: t.onInk }}>{busy ? '…' : 'Link'}</Text>
        </Pressable>
      </View>
      {bad && <Txt v="small" c="dn" style={{ marginTop: -12, paddingHorizontal: 6 }}>That link did not work. Copy it again from the website.</Txt>}
    </View>
  );
}

function NotOn() {
  const a = useAgent();
  return (
    <View style={{ flex: 1, gap: 22 }}>
      <View style={{ alignItems: 'center', gap: 16, paddingTop: 40 }}>
        <Glyph size={72} />
        <Txt v="h1" style={{ fontSize: 30 }}>Your agent</Txt>
        <Txt v="body" c="ink2" style={{ textAlign: 'center' }}>Not on yet. Finish turning it on at the website.</Txt>
      </View>
      <View style={{ marginTop: 'auto' }}><Cta label="Unlink" kind="ghost" onPress={() => void a.unlink()} /></View>
    </View>
  );
}

// ── controls ────────────────────────────────────────────────────────────────────────────────────

function Controls({ v, onEdit }: { v: AgentView; onEdit: () => void }) {
  const t = useTheme();
  const a = useAgent();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const on = v.status === 'on';
  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true); setErr('');
    try { await fn(); } catch (e) { setErr(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  };
  const waiting = v.orders.filter((o) => o.status === 'waiting');
  const connected = v.apps.filter((x) => x.connectedAt).map((x) => APPS.find((p) => p.id === x.id)?.name).filter(Boolean);
  const games = SPORTS.filter((s) => v.rules.games.includes(s.id)).map((s) => s.label).join(', ');
  const line = { borderTopWidth: 1, borderTopColor: t.line };

  return (
    <>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 4, marginBottom: 4 }}>
        <Glyph size={44} />
        <View style={{ flex: 1, gap: 2 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Txt v="h1" style={{ fontSize: 28, lineHeight: 30 }}>Agent</Txt>
            {a.preview && <View style={{ paddingHorizontal: 8, height: 22, borderRadius: 11, backgroundColor: t.track, justifyContent: 'center' }}><Txt v="smallB" c="ink2" style={{ fontSize: 11 }}>Preview</Txt></View>}
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: on ? t.up : t.ink4 }} />
            <Txt v="bodyB" c={on ? 'up' : 'ink2'} style={{ fontSize: 14 }}>{on ? 'On' : 'Paused'}</Txt>
          </View>
        </View>
        <Switch on={on} label="Agent on" disabled={busy} onChange={(x) => void run(() => a.act('power', { on: x }))} />
      </View>
      {err !== '' && <Txt v="small" c="dn">{err}</Txt>}

      <View style={{ opacity: on ? 1 : 0.45 }}><TodayCard v={v} /></View>

      {waiting.length > 0 && (
        <Box>
          {waiting.map((o, i) => (
            <View key={o.id} style={[{ flexDirection: 'row', alignItems: 'center', gap: 14, padding: 15, paddingHorizontal: 16 }, i ? line : null]}>
              <G name="clock" size={20} color={t.ink} width={2} />
              <View style={{ flex: 1, gap: 2 }}>
                <Txt v="bodyB" style={{ fontSize: 16 }}>{`${o.pick} at ${oddsWord(o.below)} or better`}</Txt>
                <Txt v="small" c="ink2" lines={1} style={{ fontSize: 13 }}>{`${usd(o.amount)} · ${o.gameTitle}`}</Txt>
              </View>
              <Small label="Cancel" disabled={busy} onPress={() => void run(() => a.act('cancel', { orderId: o.id }))} />
            </View>
          ))}
        </Box>
      )}

      <Box style={{ opacity: on ? 1 : 0.45 }}>
        {[
          ['Daily limit', usd(v.rules.daily), true],
          ['Per bet', usd(v.rules.perBet), false],
          ['Games', games, false],
          ['Stop after', losses(v.rules.stopAfter), false],
        ].map(([k, val, lock], i) => (
          <View key={String(k)} style={[{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, padding: 15, paddingHorizontal: 16 }, i ? line : null]}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}><Txt v="body">{String(k)}</Txt>{lock ? <Lock size={12} /> : null}</View>
            <Txt v="bodyB" lines={1} style={{ flexShrink: 1, textAlign: 'right' }}>{String(val)}</Txt>
          </View>
        ))}
        <Pressable accessibilityRole="button" onPress={() => { tap(); onEdit(); }} style={({ pressed }) => [{ padding: 15, alignItems: 'center', backgroundColor: pressed ? t.press : 'transparent' }, line]}>
          <Txt v="bodyB">Edit</Txt>
        </Pressable>
      </Box>

      <Box style={{ padding: 16, flexDirection: 'row', alignItems: 'center' }}>
        <View style={{ flex: 1, gap: 1 }}>
          <Txt v="small" c="ink2" style={{ fontSize: 13 }}>Pocket</Txt>
          <Txt v="num" style={{ fontSize: 17 }}>{v.pocketUsd == null ? '-' : `$${v.pocketUsd.toFixed(2)}`}</Txt>
        </View>
      </Box>

      <Pressable onPress={() => { tap(); router.push('/connect'); }} style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16, borderRadius: 20, backgroundColor: pressed ? t.press : t.card })}>
        <G name="plug" size={20} color={t.ink} width={2} />
        <Txt v="bodyB" style={{ flex: 1 }}>AI apps</Txt>
        <Txt v="body" c="ink2" style={{ fontSize: 14 }}>{connected.length ? connected.join(', ') : 'None'}</Txt>
        <G name="chev" size={16} color={t.ink3} width={2.4} />
      </Pressable>

      {v.events.length > 0 && (
        <Box>
          {v.events.slice(0, 8).map((e, i) => (
            <View key={e.id} style={[{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, paddingHorizontal: 16 }, i ? line : null]}>
              <Txt v="body" lines={2} style={{ flex: 1, fontSize: 14.5 }}>{e.text}</Txt>
              <Txt v="body" c="ink2" style={{ fontSize: 13.5 }}>{ago(e.at, v.now)}</Txt>
            </View>
          ))}
        </Box>
      )}

      <Cta label="Unlink this phone" kind="ghost" onPress={() => void a.unlink()} />
    </>
  );
}

// ── editing its rules ───────────────────────────────────────────────────────────────────────────

function Edit({ v, onDone }: { v: AgentView; onDone: () => void }) {
  const t = useTheme();
  const a = useAgent();
  const [r, setR] = useState<AgentRules>(v.rules);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const toggle = (id: AgentRules['games'][number]) => {
    const has = r.games.includes(id);
    const next = has ? r.games.filter((g) => g !== id) : [...r.games, id];
    if (next.length) setR({ ...r, games: next });
  };
  const save = async () => {
    setBusy(true); setErr('');
    try { await a.act('rules', { rules: r }); onDone(); } catch (e) { setErr(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  };
  const label = (s: string, lock = false) => (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}><Txt v="bodyB">{s}</Txt>{lock && <Lock size={13} />}</View>
  );
  const word = (on: boolean, s: string) => <Text style={{ ...F.bodySemi, fontSize: 16, color: on ? t.onInk : t.ink }}>{s}</Text>;
  return (
    <View style={{ flex: 1, gap: 24 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Glyph size={40} />
        <Txt v="h1" style={{ flex: 1, fontSize: 26 }}>Your agent</Txt>
        <Pressable accessibilityLabel="Close" onPress={() => { tap(); onDone(); }} style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: t.track, alignItems: 'center', justifyContent: 'center' }}>
          <G name="close" size={16} color={t.ink} width={2.4} />
        </Pressable>
      </View>
      <View style={{ gap: 10 }}>
        {label('Daily limit', true)}
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {DAILY_CHOICES.map((x) => <Choice key={x} on={r.daily === x} disabled={x !== v.rules.daily} onPress={() => {}}>{word(r.daily === x, `$${x}`)}</Choice>)}
        </View>
      </View>
      <View style={{ gap: 10 }}>
        {label('Per bet')}
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {PER_BET_CHOICES.map((x) => <Choice key={x} on={r.perBet === x} disabled={x > r.daily} onPress={() => setR({ ...r, perBet: x })}>{word(r.perBet === x, `$${x}`)}</Choice>)}
        </View>
      </View>
      <View style={{ gap: 10 }}>
        {label('Games')}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {SPORTS.map((s) => {
            const on = r.games.includes(s.id);
            return (
              <View key={s.id} style={{ width: '48.6%' }}>
                <Choice on={on} onPress={() => toggle(s.id)}>{on && <G name="check" size={14} color={t.onInk} width={3} />}{word(on, s.label)}</Choice>
              </View>
            );
          })}
        </View>
      </View>
      <View style={{ gap: 10 }}>
        {label('Stop after')}
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {STOP_CHOICES.map((x) => <Choice key={x} on={r.stopAfter === x} onPress={() => setR({ ...r, stopAfter: x })}>{word(r.stopAfter === x, losses(x))}</Choice>)}
        </View>
      </View>
      {err !== '' && <Txt v="small" c="dn">{err}</Txt>}
      <View style={{ marginTop: 'auto', gap: 12 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 }}><Lock size={12} color={t.ink2} /><Txt v="small" c="ink2" style={{ fontSize: 13 }}>Daily limit changes need a new approval</Txt></View>
        <Cta label={busy ? 'Saving…' : 'Save'} disabled={busy} onPress={() => void save()} />
      </View>
    </View>
  );
}
