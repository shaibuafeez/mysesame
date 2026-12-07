// The practice book: practice money, then every practice bet next to its game's live score, with
// what it is worth at the live price and a cash out. A settled bet shows won or lost and is
// collected at $1 or $0 a share. Everything here is pretend money (src/practice.tsx).

import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { useEventView } from './api';
import { gameName, money, odds, signed, statusOf, tone } from './format';
import { type PracticeBet, sellPrice, START_CASH, usePractice } from './practice';
import { useTheme } from './theme';
import { Card, Dot, Pill, TeamLogo, Txt } from './ui';
import { SlideToConfirm } from './slide';

function useClock(ms = 15_000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), ms); return () => clearInterval(t); }, [ms]);
  return now;
}

function Row({ b, onValue }: { b: PracticeBet; onValue: (id: string, v: number | null) => void }) {
  const p = usePractice();
  const now = useClock();
  const { data: ev } = useEventView(b.eventId);
  const m = ev ? ev.markets.find((x) => x.id === b.marketId) ?? ev.game.winner.find((x) => x.id === b.marketId) : undefined;
  const px = m ? sellPrice(m, b.isYes) : null;
  const value = px != null ? b.shares * px : null;
  const settled = !!m?.result;
  const won = settled && px === 1;
  useEffect(() => { onValue(b.id, value); }, [b.id, value, onValue]);
  const g = ev?.game;
  const st = g ? statusOf(g, ev?.score ?? null, now) : null;
  const s = ev?.score;
  const score = s?.left != null && s.right != null && !/\s/.test(s.left) ? `${s.left} : ${s.right}` : null;
  const pnl = value != null ? value - b.amount : null;
  const t = useTheme();
  return (
    <Card pad={16} style={{ gap: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        {st?.live && <Dot size={8} />}
        <Txt v="small" c="ink3" lines={1} style={{ flex: 1 }}>{g ? `${gameName(g.title)}${st ? ` · ${st.text}` : ''}` : 'Loading the game…'}</Txt>
        {g && score && (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <TeamLogo t={g.left} size={18} /><Txt v="bodyB" style={{ fontVariant: ['tabular-nums'] }}>{score}</Txt><TeamLogo t={g.right} size={18} />
          </View>
        )}
      </View>
      <View style={{ gap: 3 }}>
        <Txt v="bodyB" lines={2}>{b.label}</Txt>
        <Txt v="small" c="ink3">{`Staked ${money(b.amount)} at ${odds(b.price)}`}</Txt>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={{ flex: 1, gap: 2 }}>
          <Txt v="small" c="ink3">{settled ? (won ? 'Won' : 'Lost') : 'Worth now'}</Txt>
          <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8 }}>
            <Txt v="h2" style={{ fontVariant: ['tabular-nums'] }}>{value != null ? money(value) : '…'}</Txt>
            {pnl != null && <Txt v="smallB" c={tone(pnl) || 'ink3'}>{signed(pnl)}</Txt>}
          </View>
        </View>
      </View>
      <SlideToConfirm label={settled ? `Slide to collect ${value != null ? money(value) : ''}` : `Slide to cash out ${value != null ? money(value) : ''}`}
        a11yLabel={settled ? `Collect ${value != null ? money(value) : ''} of practice money` : `Cash out ${b.label} for ${value != null ? money(value) : ''} of practice money`}
        color={t.up} disabled={value == null} onConfirm={() => { if (value != null) p.cashOut(b.id, value); }} />
      {!settled && <Txt v="small" c="ink4">Live value, updates with prices</Txt>}
    </Card>
  );
}

export function PracticeBook() {
  const t = useTheme();
  const p = usePractice();
  const open = p.bets.filter((b) => b.status === 'open');
  const done = p.bets.filter((b) => b.status === 'cashed').slice(0, 6);
  const [vals, setVals] = useState<Record<string, number | null>>({});
  const onValue = (id: string, v: number | null) => setVals((x) => (x[id] === v ? x : { ...x, [id]: v }));
  const inPlay = open.reduce((a, b) => a + b.amount, 0);
  const worth = open.reduce((a, b) => a + (vals[b.id] ?? b.amount), 0);
  const total = p.cash + worth;
  return (
    <View style={{ gap: 12 }}>
      <View style={{ gap: 14, padding: 18, borderRadius: 28, backgroundColor: t.ink }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Txt v="smallB" c="onInk">Demo mode, no real money</Txt>
          <Pill small kind="glass" label="End demo" onPress={p.stop} />
        </View>
        <View style={{ gap: 2 }}>
          <Txt v="small" c="onInk" style={{ opacity: 0.8 }}>Practice money</Txt>
          <Txt v="numL" c="onInk" style={{ fontSize: 40, fontVariant: ['tabular-nums'] }}>{money(total)}</Txt>
          <Txt v="smallB" c="onInk" style={{ opacity: 0.85 }}>{`${signed(total - START_CASH)} since you started`}</Txt>
        </View>
        <View style={{ flexDirection: 'row', gap: 18 }}>
          <View><Txt v="small" c="onInk" style={{ opacity: 0.75 }}>Cash</Txt><Txt v="bodyB" c="onInk">{money(p.cash)}</Txt></View>
          <View><Txt v="small" c="onInk" style={{ opacity: 0.75 }}>In play</Txt><Txt v="bodyB" c="onInk">{money(inPlay)}</Txt></View>
          <View><Txt v="small" c="onInk" style={{ opacity: 0.75 }}>Worth now</Txt><Txt v="bodyB" c="onInk">{money(worth)}</Txt></View>
        </View>
      </View>
      {open.length === 0 ? (
        <Card pad={18} style={{ gap: 12 }}>
          <Txt v="bodyB">Tap any price on a live game to place a practice bet.</Txt>
          <Pill small label="Go to live games" onPress={() => router.navigate('/')} style={{ alignSelf: 'flex-start' }} />
        </Card>
      ) : open.map((b) => <Row key={b.id} b={b} onValue={onValue} />)}
      {done.length > 0 && (
        <View style={{ gap: 6, paddingHorizontal: 4 }}>
          {done.map((b) => {
            const d = (b.cashedValue ?? 0) - b.amount;
            return (
              <View key={b.id} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10 }}>
                <Txt v="small" c="ink3" lines={1} style={{ flex: 1 }}>{`${b.label}, cashed out ${money(b.cashedValue ?? 0)}`}</Txt>
                <Txt v="smallB" c={tone(d) || 'ink3'}>{signed(d)}</Txt>
              </View>
            );
          })}
        </View>
      )}
      {p.bets.length > 0 && <Pill small kind="soft" label="Start over with $100" onPress={p.reset} style={{ alignSelf: 'flex-start' }} />}
    </View>
  );
}
