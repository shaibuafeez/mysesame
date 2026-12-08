'use client';

// Leaders. Rankings by profit, volume or win rate: a podium for the top three, then the table. Every
// row opens that bettor's public record and their open bets. With World as the venue there is no
// venue leaderboard, so the ranking is of the people betting on today's games, by their week on
// World (scope 'board'), and the page says so. A record is history, not a tip.

import { useState } from 'react';
import { useSolWallet } from '@/components/sol/Wallet';
import { compact, signed, useLeaders } from '@/lib/gd/client';
import type { Leader, LeaderMetric, LeaderPeriod } from '@/lib/gd/types';
import { openProfile } from './Crowd';
import { CountUp } from './parts';
import Character from './Character';
import { HumanBadge } from './Human';
import { PeopleTabs } from './People';
import { Updating } from './Loading';
import { nameOf } from '@/lib/gd/people';

const PERIODS: [LeaderPeriod, string][] = [['weekly', 'This week'], ['monthly', 'This month'], ['all_time', 'All time']];
// Ranked by what people put in and what came of it. No win-rate table: a rate reads like a promise.
const METRICS: [LeaderMetric, string][] = [['volume', 'Volume'], ['pnl', 'Profit']];

const value = (l: Leader, m: LeaderMetric) => (m === 'pnl' ? signed(l.pnlUsd).replace(/\.\d\d$/, '') : m === 'volume' ? compact(l.volumeUsd) : `${l.winRate != null ? Math.round(l.winRate) : '-'}%`);
const valueTone = (l: Leader, m: LeaderMetric) => (m === 'pnl' ? (l.pnlUsd > 0 ? 'up' : l.pnlUsd < 0 ? 'dn' : '') : '');
const rate = (l: Leader) => (l.correct + l.wrong > 0 ? l.correct / (l.correct + l.wrong) : null);

function Podium({ list, metric, me }: { list: Leader[]; metric: LeaderMetric; me: string | null }) {
  const order = [list[1], list[0], list[2]].filter(Boolean) as Leader[];
  return (
    <div className="gd-podium">
      {order.map((l) => (
        <button key={l.owner} type="button" className={`gd-card gd-pod p${l.rank}`} onClick={() => openProfile(l.owner)} aria-label={`Rank ${l.rank}, ${nameOf(l.owner)}, ${value(l, metric)}. Opens their record.`}>
          <span className="rk d">{l.rank}</span>
          <Character owner={l.owner} size={l.rank === 1 ? 96 : 76} ring />
          <b className="nm">{me === l.owner ? 'You' : nameOf(l.owner)}<HumanBadge owner={l.owner} size={13} /></b>
          <b className={`v d ${valueTone(l, metric)}`}><CountUp value={metric === 'pnl' ? l.pnlUsd : metric === 'volume' ? l.volumeUsd : (l.winRate ?? 0)} format={(n) => value({ ...l, pnlUsd: n, volumeUsd: n, winRate: n }, metric)} /></b>
          <span className="meta">{l.correct}-{l.wrong} · {rate(l) != null ? `${Math.round(rate(l)! * 100)}% right` : 'no results yet'}</span>
        </button>
      ))}
    </div>
  );
}

export default function LeadersScreen() {
  const [period, setPeriod] = useState<LeaderPeriod>('weekly');
  const [metric, setMetric] = useState<LeaderMetric>('volume');
  const { data, err } = useLeaders(period, metric);
  const { address } = useSolWallet();
  // People with a settled bet rank above people with none, so a podium of $0 and "no results yet"
  // never tops the board when everyone else is down. The metric's order holds within each group.
  const raw = data && data.period === period && data.metric === metric ? data.leaders : null;
  const settled = (l: Leader) => l.correct + l.wrong > 0;
  const list = raw ? [...raw.filter(settled), ...raw.filter((l) => !settled(l))].map((l, i) => ({ ...l, rank: i + 1 })) : null;
  const onPodium = list ? Math.min(3, list.filter(settled).length) : 0;
  const mine = list?.find((l) => l.owner === address) ?? null;
  const pLabel = PERIODS.find((p) => p[0] === period)![1].toLowerCase();
  const board = data?.scope === 'board';
  const maxVol = Math.max(1, ...(list ?? []).map((l) => l.volumeUsd));
  return (
    <main className="gd-main" id="top">
      <h1 className="gd-pp-h1">Feed</h1>
      <PeopleTabs current="top" />
      <section className="gd-mast" style={{ alignItems: 'center' }}>
        <div />
        <div className="gd-mast-r gd-lead-ctl" style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
          {!board && <div className="gd-seg" role="group" aria-label="Period">
            {PERIODS.map(([k, l]) => <button key={k} type="button" aria-pressed={period === k} onClick={() => setPeriod(k)}>{l}</button>)}
          </div>}
          <div className="gd-seg" role="group" aria-label="Ranked by">
            {METRICS.map(([k, l]) => <button key={k} type="button" aria-pressed={metric === k} onClick={() => setMetric(k)}>{l}</button>)}
          </div>
        </div>
      </section>
      {board && <p className="gd-fine" style={{ marginTop: -8 }}>People betting on today&rsquo;s games, ranked by their week on World.</p>}

      {err && !list ? <Updating /> : !list ? (
        <div className="gd-podium" aria-hidden>{[0, 1, 2].map((i) => <span key={i} className="gd-sk" style={{ height: 260, borderRadius: 28 }} />)}</div>
      ) : !list.length ? <p className="gd-empty">Nobody is ranked here yet.</p> : (
        <>
          <div className="gd-lead-stats">
            <div><small>Ranked</small><b className="d"><CountUp value={list.length} format={(n) => String(Math.round(n))} /></b><span>bettors {board ? 'today' : pLabel === 'all time' ? 'all time' : pLabel}</span></div>
            <div><small>Traded by them</small><b className="d"><CountUp value={list.reduce((a, l) => a + l.volumeUsd, 0)} format={compact} /></b><span>across every market</span></div>
            {(() => { const b = [...list].sort((x, y) => y.correct - x.correct || x.wrong - y.wrong)[0]; return b ? <div><small>Most right calls</small><b className="d">{b.correct}-{b.wrong}</b><span>{nameOf(b.owner)}</span></div> : null; })()}
            {metric === 'pnl'
              ? (() => { const net = list.reduce((a, l) => a + l.pnlUsd, 0); return <div><small>Net between them</small><b className={`d ${net > 0 ? 'up' : net < 0 ? 'dn' : ''}`}><CountUp value={net} format={(n) => `${n < 0 ? '\u2212' : '+'}${compact(Math.abs(n))}`} /></b><span>realized</span></div>; })()
              : metric === 'volume'
                ? (() => { const n = list.filter((l) => l.pnlUsd > 0).length; return <div><small>In profit</small><b className="d">{Math.round((n / list.length) * 100)}%</b><span>of the biggest traders</span></div>; })()
                : <div><small>Settled calls</small><b className="d"><CountUp value={list.reduce((a, l) => a + l.correct + l.wrong, 0)} format={(n) => Math.round(n).toLocaleString('en-US')} /></b><span>between them</span></div>}
          </div>
          {onPodium > 0 && <Podium key={`${period}:${metric}`} list={list.slice(0, onPodium)} metric={metric} me={address} />}
          {mine && mine.rank > onPodium && (
            <button type="button" className="gd-card gd-lead-me" onClick={() => openProfile(mine.owner)}>
              <span className="d">#{mine.rank}</span><Character owner={mine.owner} size={36} /><b>You&rsquo;re on the board</b><b className={`d ${valueTone(mine, metric)}`}>{value(mine, metric)}</b>
            </button>
          )}
          <section className="gd-card gd-lead" aria-label="Rankings">
            <div className="gd-lead-row hd" aria-hidden>
              <span>#</span><span>Bettor</span><span className="hide-s">Record</span><span className="hide-s">Volume</span><span className="r">{METRICS.find((m) => m[0] === metric)![1]}</span>
            </div>
            {list.slice(onPodium).map((l) => (
              <button key={l.owner} type="button" className={`gd-lead-row${l.owner === address ? ' me' : ''}`} onClick={() => openProfile(l.owner)}>
                <span className="rk d">{l.rank}</span>
                <span className="who"><Character owner={l.owner} size={40} /><b>{l.owner === address ? 'You' : nameOf(l.owner)}<HumanBadge owner={l.owner} size={13} /></b></span>
                <span className="hide-s rec"><b className="d">{l.correct}-{l.wrong}</b>{rate(l) != null && <span className="gd-bar"><span style={{ width: `${rate(l)! * 100}%`, background: 'var(--ink)' }} /><span style={{ flex: 1, background: 'var(--track)' }} /></span>}</span>
                <span className="hide-s vol"><span className="gd-vol"><i style={{ width: `${Math.max(2, (l.volumeUsd / maxVol) * 100)}%` }} /></span><small>{compact(l.volumeUsd)}</small></span>
                <b className={`r v d ${valueTone(l, metric)}`}>{value(l, metric)}</b>
              </button>
            ))}
          </section>
          <p className="gd-fine">Characters: &ldquo;Adventurer&rdquo; by Lisa Wischofsky, CC BY 4.0, via DiceBear.</p>
        </>
      )}
    </main>
  );
}
