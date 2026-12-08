'use client';

// The agent, shown working, with no sign-in and no money. A made-up football match plays minute by
// minute; at every minute the SAME function the real agent uses (evaluate, lib/gd/rule.ts) decides
// what to do about the rule, and the page shows its answer and its reason. Nothing here is a real
// game, a real price or a real bet, and nothing here reaches a feed, a book or a wallet: the events
// are the script below and the "bet" is a line in this component's state.

import { useEffect, useMemo, useRef, useState } from 'react';
import { ruleText, type Budget, type Rule } from '@/lib/gd/rule';
import { REPLAY_FLAG, runReplay, scriptAt } from '@/lib/gd/replay';

interface Scenario { id: string; tab: string; rule: Rule; budget: Budget; expect: string }
const BASE: Budget = { perBet: 5, daily: 20, usedToday: 0, lossesToday: 0, stopAfter: 2 };
const SCENARIOS: Scenario[] = [
  { id: 'bet', tab: 'It bets', rule: { below: 1 / 2, amount: 5, when: { kind: 'behind', side: 'left', beforeMinute: 70 } }, budget: BASE, expect: 'One $5 bet when Arsenal go behind in minute 24.' },
  { id: 'odds', tab: 'Odds too low', rule: { below: 1 / 3, amount: 5, when: { kind: 'behind', side: 'left', beforeMinute: 70 } }, budget: BASE, expect: 'No bet: the odds never reach 3.00.' },
  { id: 'budget', tab: 'Budget used', rule: { below: 1 / 2, amount: 5, when: { kind: 'behind', side: 'left', beforeMinute: 70 } }, budget: { ...BASE, usedToday: 20 }, expect: 'No bet: today’s $20 is already used.' },
];

const STEPS = ['Watching', 'Condition met', 'Checking', 'Placed'] as const;
const oddsOf = (p: number) => (1 / p).toFixed(2);

export default function AgentReplay() {
  const [sid, setSid] = useState('bet');
  const [minute, setMinute] = useState(0);
  const [playing, setPlaying] = useState(false);
  const sc = SCENARIOS.find((x) => x.id === sid)!;
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  useEffect(() => {
    if (!playing) return;
    timer.current = setInterval(() => setMinute((m) => { if (m >= 90) { setPlaying(false); return 90; } return m + 1; }), 160);
    return () => { if (timer.current) clearInterval(timer.current); };
  }, [playing]);
  const r = useMemo(() => runReplay(sc.rule, sc.budget, minute), [sc, minute]);
  const e = scriptAt(minute);
  const behind = e.left < e.right;
  const stage = r.placedAt != null ? 3 : r.verdict && r.verdict.act === 'wait' && (r.verdict.code === 'odds' || r.verdict.code === 'budget') ? 2 : behind && !r.over ? 1 : 0;
  const pick = (id: string) => { setSid(id); setMinute(0); setPlaying(false); };
  const done = minute >= 90;
  // One line says where the rule stands: the bet, or the reason there is none.
  const last = [...r.lines].reverse().find((l) => l.tone !== 'info');
  const status = last ? last.text.replace('Bet placed in the replay: ', 'Bet placed. ') : null;
  const w = sc.rule.when;
  return (
    <section className="gd-card gd-rp" id="replay" aria-label="Replay of a rule">
      <div className="gd-rp-top">
        <span className="gd-rp-flag">{REPLAY_FLAG}</span>
        <div className="gd-seg sm" role="group" aria-label="Example">
          {SCENARIOS.map((x) => <button key={x.id} type="button" aria-pressed={sid === x.id} onClick={() => pick(x.id)}>{x.tab}</button>)}
        </div>
      </div>
      <div className="gd-rp-match" aria-live="polite">
        <span className="tm">Arsenal</span>
        <b className="d">{e.left} - {e.right}</b>
        <span className="tm r">Chelsea</span>
      </div>
      <div className="gd-rp-clock">
        <span className="d">{done ? 'FT' : `${minute}'`}</span>
        <input className="gd-rp-bar" type="range" min={0} max={90} value={minute} aria-label="Minute of the match" onChange={(ev) => { setPlaying(false); setMinute(Number(ev.target.value)); }} />
        <span className="d od">{e.odds.toFixed(2)}</span>
      </div>
      <div className="gd-rp-chips" aria-label={ruleText(sc.rule, 'Arsenal')}>
        <span>${sc.rule.amount} on Arsenal</span>
        {w && <span>if behind</span>}
        <span>{oddsOf(sc.rule.below)} or better</span>
        {w?.beforeMinute != null && <span>before {w.beforeMinute}&apos;</span>}
      </div>
      <div className="gd-rp-step" aria-label={`Step: ${STEPS[stage]}`}>
        {STEPS.map((x, i) => <i key={x} className={i < stage ? 'done' : i === stage ? 'on' : ''} />)}
        <b>{STEPS[stage]}</b>
      </div>
      <p className={`gd-rp-status${last?.tone === 'bet' ? ' bet' : ''}`}>{status ?? '\u00a0'}</p>
      <div className="gd-rp-foot">
        <button type="button" className="gd-pill ink" onClick={() => { if (done) setMinute(0); setPlaying((p) => !p || done); }}>{playing ? 'Pause' : done ? 'Again' : 'Play'}</button>
        <span className="bud" aria-label={`$${r.used} of $${sc.budget.daily} used today`}><i><em style={{ width: `${Math.min(100, (r.used / sc.budget.daily) * 100)}%` }} /></i><b className="d">${r.used} of ${sc.budget.daily}</b></span>
      </div>
    </section>
  );
}
