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

const STATES = ['Watching', 'Condition met', 'Checking odds and budget', 'Placed'] as const;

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
  const result = r.placedAt != null ? `One $${sc.rule.amount} bet in minute ${r.placedAt}.` : done || r.over ? 'No bet.' : null;
  return (
    <section className="gd-card gd-rp" id="replay" aria-labelledby="rp-h">
      <p className="gd-rp-flag">{REPLAY_FLAG}</p>
      <h2 id="rp-h">Watch a rule work</h2>
      <div className="gd-seg sm" role="group" aria-label="Example">
        {SCENARIOS.map((x) => <button key={x.id} type="button" aria-pressed={sid === x.id} onClick={() => pick(x.id)}>{x.tab}</button>)}
      </div>
      <div className="gd-rp-rule">
        <small>The rule</small>
        <b>{ruleText(sc.rule, 'Arsenal')}</b>
        <span>Budget: ${sc.budget.daily} a day, ${sc.budget.perBet} a bet. Used today: ${r.used}.</span>
      </div>
      <div className="gd-rp-match" aria-live="polite">
        <span className="tm">Arsenal</span>
        <b className="d">{e.left} - {e.right}</b>
        <span className="tm r">Chelsea</span>
        <span className="min d">{done ? 'Full time' : `${minute}'`}</span>
        <span className="od">Arsenal odds <b className="d">{e.odds.toFixed(2)}</b></span>
      </div>
      <input className="gd-rp-bar" type="range" min={0} max={90} value={minute} aria-label="Minute of the match" onChange={(ev) => { setPlaying(false); setMinute(Number(ev.target.value)); }} />
      <ol className="gd-rp-states" aria-label="Where the rule is">
        {STATES.map((s, i) => <li key={s} className={i < stage ? 'done' : i === stage ? 'on' : ''}>{s}</li>)}
      </ol>
      <ul className="gd-rp-log">
        {r.lines.length ? r.lines.map((l, i) => <li key={i} className={l.tone}><span className="d">{l.minute}&apos;</span>{l.text}</li>) : <li className="info"><span className="d">0&apos;</span>Press play. The agent checks the rule every minute.</li>}
      </ul>
      <div className="gd-rp-foot">
        <button type="button" className="gd-pill ink" onClick={() => { if (done) setMinute(0); setPlaying((p) => !p || done); }}>{playing ? 'Pause' : done ? 'Play again' : minute ? 'Resume' : 'Play'}</button>
        <div className="exp">
          <span><small>Expected</small>{sc.expect}</span>
          {result && <span><small>What happened</small>{result}</span>}
        </div>
      </div>
      <p className="gd-rp-fine">The match and its odds are made up. The decisions are not: every minute runs the same rule check the real agent runs. A real agent bets real money, only after you sign in and set its limits.</p>
    </section>
  );
}
