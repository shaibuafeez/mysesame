'use client';

// The betting agent on the website: setting limits, the one approval, its controls, connecting an
// AI app, the Ask sheet on a game, and its strip on the board. Few words by design: the limits
// speak for themselves, and the lock marks the two Solana enforces (the daily allowance, and that
// money only goes to the agent's own pocket).

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useAgent, AgentError, type Prepared } from '@/lib/gd/agentClient';
import {
  APPS, DAILY_CHOICES, DEFAULT_RULES, PER_BET_CHOICES, SPORTS, STOP_CHOICES, oddsWord, leftToday, losses, sideLabel, usd,
  type AgentEvent, type AgentRules, type AgentView,
} from '@/lib/gd/agent';
import type { Game } from '@/lib/gd/types';
import { openAddMoney, Sheet, SignInButton } from './Account';
import { Logo } from './parts';
import { dayMonth, useTz } from '@/lib/gd/time';

// ── small parts ─────────────────────────────────────────────────────────────────────────────────

export function Glyph({ size = 40, inverse = false }: { size?: number; inverse?: boolean }) {
  return (
    <svg className={`gd-ag-glyph${inverse ? ' inv' : ''}`} width={size} height={size} viewBox="0 0 28 28" aria-hidden>
      <rect width="28" height="28" rx="9" />
      <rect className="e" x="9" y="9.5" width="3.2" height="8" rx="1.6" />
      <rect className="e" x="15.8" y="9.5" width="3.2" height="8" rx="1.6" />
    </svg>
  );
}

const Lock = ({ size = 13, label }: { size?: number; label?: string }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"
    {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}>
    <rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" />
  </svg>
);
const Chev = () => <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M9 6l6 6-6 6" /></svg>;
const Check = () => <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>;
const Out = () => <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M8 16L16 8M9 8h7v7" /></svg>;
const Plug = () => <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M9 7V3M15 7V3" /><path d="M6 7h12v4a6 6 0 0 1-12 0z" /><path d="M12 17v4" /></svg>;
const Chat = () => <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M4 5h16v11H9l-5 4z" /></svg>;
const Clock = () => <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></svg>;

const solscanTx = (sig: string) => `https://solscan.io/tx/${sig}`;

// Sesame Limits, our Solana program that holds the agent's money and refuses any stake over the
// per-bet cap or the daily budget (onchain/programs/sesame-limits). Devnet until it is on mainnet.
const LIMITS_PROGRAM = process.env.NEXT_PUBLIC_LIMITS_PROGRAM_ID || '9kx41qBz6YGCNFrVMkLTEG5ge4Ea4wP2p6M2boauSrFq';
const LIMITS_CLUSTER = process.env.NEXT_PUBLIC_LIMITS_CLUSTER || 'mainnet-beta';
const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;

/** Where the limits live on Solana: this person's limits account once set up, else the program. */
function LimitsLink({ v }: { v?: AgentView | null }) {
  const e = v?.enforcer;
  const href = e ? e.accountUrl : `https://explorer.solana.com/address/${LIMITS_PROGRAM}${LIMITS_CLUSTER === 'mainnet-beta' ? '' : `?cluster=${LIMITS_CLUSTER}`}`;
  const label = e ? (e.kind === 'limits' ? 'Your limits on Solana' : 'Your limits on Solana (Swig)') : 'Limits program on Solana';
  const sub = e ? short(e.account) : `${short(LIMITS_PROGRAM)}${LIMITS_CLUSTER === 'mainnet-beta' ? '' : ` · ${LIMITS_CLUSTER}`}`;
  return (
    <a className="gd-ag-card row" href={href} target="_blank" rel="noreferrer">
      <Lock size={18} />
      <span className="t">{label}<small>{sub}</small></span>
      <Out />
    </a>
  );
}

function Meter({ used, of }: { used: number; of: number }) {
  const pct = of > 0 ? Math.min(100, (used / of) * 100) : 0;
  return <div className="gd-ag-meter" role="meter" aria-label="Today's limit used" aria-valuemin={0} aria-valuemax={of} aria-valuenow={used}><i style={{ width: `${pct}%` }} /></div>;
}

function Switch({ on, label, onChange, busy }: { on: boolean; label: string; onChange: (v: boolean) => void; busy?: boolean }) {
  return <button type="button" role="switch" aria-checked={on} aria-label={label} className={`gd-ag-switch${on ? ' on' : ''}`} disabled={busy} onClick={() => onChange(!on)}><i /></button>;
}

function Choice({ on, disabled, onClick, children }: { on: boolean; disabled?: boolean; onClick: () => void; children: ReactNode }) {
  return <button type="button" className={`gd-ag-choice${on ? ' on' : ''}`} aria-pressed={on} disabled={disabled} onClick={onClick}>{children}</button>;
}

function refillText(at: number | null, now: number) {
  if (!at) return null;
  const m = Math.max(0, Math.round((at - now) / 60_000));
  return m >= 60 ? `Refills in ${Math.floor(m / 60)}h ${m % 60}m` : `Refills in ${m}m`;
}

function ago(at: number, now: number) {
  const m = Math.round((now - at) / 60_000);
  if (m < 1) return 'now';
  if (m < 60) return `${m}m`;
  const h = Math.round(m / 60);
  return h < 24 ? `${h}h` : dayMonth(at);
}

const isSet = (v: AgentView | null) => v?.status === 'on' || v?.status === 'paused';

// ── limits ──────────────────────────────────────────────────────────────────────────────────────

export function Limits({ initial, editing, onDone, onCancel, busy, signedOut }: { initial: AgentRules; editing?: boolean; onDone: (r: AgentRules) => void; onCancel?: () => void; busy?: boolean; signedOut?: boolean }) {
  const [r, setR] = useState<AgentRules>(initial);
  const toggle = (id: AgentRules['games'][number]) => {
    const on = r.games.includes(id);
    const next = on ? r.games.filter((g) => g !== id) : [...r.games, id];
    if (next.length) setR({ ...r, games: next });
  };
  // The app film's limits screen: the daily limit big on a light blue card, steps of the real choices.
  const di = DAILY_CHOICES.indexOf(r.daily as (typeof DAILY_CHOICES)[number]);
  const step = (d: number) => { const v = DAILY_CHOICES[Math.min(DAILY_CHOICES.length - 1, Math.max(0, di + d))]; setR({ ...r, daily: v, perBet: Math.min(r.perBet, v) }); };
  return (
    <section className="gd-ag-screen nb-lim">
      <header className="top">
        <span className="t"><Glyph size={28} />Agent</span>
        {onCancel && <button type="button" className="gd-ag-x" aria-label="Close" onClick={onCancel}>×</button>}
      </header>
      <h1>Set your limits.<span>Your agent stays inside.</span></h1>
      <div className="sky">
        <div className="lb">Each day, up to</div>
        <div className="big">
          <b className="d">${r.daily}</b>
          <span className="pm">
            <button type="button" aria-label="Lower the daily limit" disabled={di <= 0} onClick={() => step(-1)}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden><path d="M5 12h14" /></svg></button>
            <button type="button" aria-label="Raise the daily limit" disabled={di >= DAILY_CHOICES.length - 1} onClick={() => step(1)}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden><path d="M12 5v14M5 12h14" /></svg></button>
          </span>
        </div>
        <div className="two">
          <div><span>Each bet, up to</span><div className="seg">{PER_BET_CHOICES.map((v) => <button key={v} type="button" aria-pressed={r.perBet === v} disabled={v > r.daily} onClick={() => setR({ ...r, perBet: v })}>${v}</button>)}</div></div>
          <div><span>Stop after losses</span><div className="seg">{STOP_CHOICES.map((v) => <button key={v} type="button" aria-pressed={r.stopAfter === v} aria-label={losses(v)} onClick={() => setR({ ...r, stopAfter: v })}>{v}</button>)}</div></div>
        </div>
      </div>
      <div className="games" role="group" aria-label="Games">
        {SPORTS.map((x) => { const on = r.games.includes(x.id); return <button key={x.id} type="button" aria-pressed={on} onClick={() => toggle(x.id)}>{on && <Check />}{x.label}</button>; })}
      </div>
      <ul className="pts">
        <li><i><Lock size={15} /></i>Every bet stays inside these limits</li>
        <li><i><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 018 0v3" /></svg></i>Only you can withdraw</li>
        <li><i><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden><path d="M9 6v12M15 6v12" /></svg></i>Turn it off any time</li>
      </ul>
      <div className="gd-ag-end">
        {signedOut
          ? <><SignInButton label="Sign in to turn it on" className="gd-ag-cta" /><a href="#replay" className="gd-pill glass gd-ag-see">Watch a replay first</a></>
          : <button type="button" className="gd-ag-cta" disabled={busy} onClick={() => onDone(r)}>{editing ? 'Save' : 'Turn on'}</button>}
        {editing && r.daily !== initial.daily && <span className="gd-ag-foot"><Lock size={12} />Your wallet approves the new daily limit</span>}
      </div>
      <LimitsLink />
    </section>
  );
}

// ── the one approval ────────────────────────────────────────────────────────────────────────────

export function Approve({ rules, onClose, onDone }: { rules: AgentRules; onClose: () => void; onDone: () => void }) {
  const a = useAgent();
  const [prep, setPrep] = useState<Prepared | null>(null);
  const [phase, setPhase] = useState<'pricing' | 'ready' | 'signing' | 'error'>('pricing');
  const [err, setErr] = useState('');
  const [solUsd, setSolUsd] = useState<number | null>(null);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    fetch('/api/gd/solusd').then((r) => r.json()).then((j) => setSolUsd(typeof j?.usd === 'number' ? j.usd : null)).catch(() => {});
    a.quoteSetup(rules).then((p) => { setPrep(p); setPhase('ready'); }).catch((e) => { setErr(e instanceof Error ? e.message : String(e)); setPhase('error'); });
  }, [a, rules]);

  const approve = async () => {
    setPhase('signing'); setErr('');
    try { await a.turnOn(rules, prep); onDone(); }
    catch (e) { setErr(e instanceof AgentError || e instanceof Error ? e.message : String(e)); setPhase('ready'); }
  };

  const fee = prep ? (solUsd ? `≈ $${(prep.costSol * solUsd).toFixed(2)}` : `${prep.costSol.toFixed(3)} SOL`) : '…';
  const short = /USDC|SOL/.test(err);
  return (
    <Sheet label="Approve agent" onClose={onClose}>
      <div className="gd-ag-approve">
        <Glyph size={52} />
        <div className="gd-ag-amt"><b>${rules.daily}</b><span>a day</span></div>
        <ul className="gd-ag-list">
          <li><Lock size={18} />Only into its betting pocket</li>
          <li><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden><path d="M9 6v12M15 6v12" /></svg>Pause anytime</li>
        </ul>
        <div className="gd-ag-rows">
          <div><span>Moves now</span><b>{usd(rules.daily)}</b></div>
          <div><span>Setup fee</span><b>{fee}</b></div>
        </div>
        {err && <p className="gd-note err" role="alert">{err}</p>}
        {short
          ? <button type="button" className="gd-ag-cta" onClick={openAddMoney}>Add money</button>
          : <button type="button" className="gd-ag-cta" disabled={phase !== 'ready'} onClick={() => void approve()}>
              {phase === 'pricing' ? 'Preparing…' : phase === 'signing' ? 'Approving…' : 'Approve'}
            </button>}
        <button type="button" className="gd-ag-ghost" onClick={onClose}>Not now</button>
      </div>
    </Sheet>
  );
}

// ── just turned on ──────────────────────────────────────────────────────────────────────────────

export function Ready({ v, onDone }: { v: AgentView; onDone: () => void }) {
  return (
    <section className="gd-ag-screen">
      <div className="gd-ag-hello">
        <span className="gd-ag-on"><Glyph size={72} /><i /></span>
        <h1>Agent on</h1>
      </div>
      <div className="gd-ag-card">
        <div className="gd-ag-split"><span><b>{usd(v.usedToday)}</b> <em>/ {usd(v.rules.daily)} today</em></span><Lock size={14} label="Enforced on Solana" /></div>
        <Meter used={v.usedToday} of={v.rules.daily} />
      </div>
      <div className="gd-ag-card list">
        <Link href="/gameday" className="gd-ag-row"><Chat /><span className="t">Ask in Sesame</span><Chev /></Link>
        <Link href="/gameday/agent/connect" className="gd-ag-row"><Plug /><span className="t">Connect AI app<small>Claude, ChatGPT, Grok</small></span><Chev /></Link>
      </div>
      <div className="gd-ag-end"><button type="button" className="gd-ag-cta" onClick={onDone}>Done</button></div>
    </section>
  );
}

// ── when a limit says no ────────────────────────────────────────────────────────────────────────

export function LimitReached({ v, e, onClose }: { v: AgentView; e: AgentEvent; onClose: () => void }) {
  return (
    <Sheet label="Limit reached" onClose={onClose}>
      <div className="gd-ag-approve">
        <span className="gd-ag-lockball"><Lock size={30} /></span>
        <h2 className="gd-ag-h2">Limit reached</h2>
        <p className="gd-ag-sub">{e.text}</p>
        <div className="gd-ag-card flat">
          <div className="gd-ag-split"><span><b>{usd(v.usedToday)}</b> <em>/ {usd(v.rules.daily)} today</em></span><em>{refillText(v.refillsAt, v.now)}</em></div>
          <Meter used={v.usedToday} of={v.rules.daily} />
        </div>
        {e.signature && <a className="gd-ag-row card" href={solscanTx(e.signature)} target="_blank" rel="noreferrer"><span className="t">View on Solana</span><Out /></a>}
        <button type="button" className="gd-ag-cta" onClick={onClose}>OK</button>
      </div>
    </Sheet>
  );
}

// ── money in and out ────────────────────────────────────────────────────────────────────────────

function AddMoney({ v, onClose }: { v: AgentView; onClose: () => void }) {
  const a = useAgent();
  const [amt, setAmt] = useState<number>(v.rules.daily);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const go = async () => {
    setBusy(true); setErr('');
    try { await a.fund(amt); onClose(); } catch (e) { setErr(e instanceof Error ? e.message : String(e)); setBusy(false); }
  };
  return (
    <Sheet label="Add money" onClose={onClose}>
      <div className="gd-ag-approve">
        <h2 className="gd-ag-h2">Add money</h2>
        <div className="gd-ag-grid three">
          {DAILY_CHOICES.map((x) => <Choice key={x} on={amt === x} onClick={() => setAmt(x)}>${x}</Choice>)}
        </div>
        {err && <p className="gd-note err" role="alert">{err}</p>}
        {/USDC/.test(err)
          ? <button type="button" className="gd-ag-cta" onClick={openAddMoney}>Add USDC first</button>
          : <button type="button" className="gd-ag-cta" disabled={busy} onClick={() => void go()}>{busy ? 'Approving…' : `Add ${usd(amt)}`}</button>}
        <button type="button" className="gd-ag-ghost" onClick={onClose}>Not now</button>
      </div>
    </Sheet>
  );
}

function Withdraw({ v, onClose }: { v: AgentView; onClose: () => void }) {
  const a = useAgent();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const go = async () => {
    setBusy(true); setErr('');
    try { await a.withdraw(); onClose(); } catch (e) { setErr(e instanceof Error ? e.message : String(e)); setBusy(false); }
  };
  return (
    <Sheet label="Withdraw" onClose={onClose}>
      <div className="gd-ag-approve">
        <div className="gd-ag-amt"><b>${(v.pocketUsd ?? 0).toFixed(2)}</b></div>
        <p className="gd-ag-sub">Back to your balance</p>
        {err && <p className="gd-note err" role="alert">{err}</p>}
        <button type="button" className="gd-ag-cta" disabled={busy} onClick={() => void go()}>{busy ? 'Approving…' : 'Withdraw'}</button>
        <button type="button" className="gd-ag-ghost" onClick={onClose}>Not now</button>
      </div>
    </Sheet>
  );
}

// ── controls ────────────────────────────────────────────────────────────────────────────────────

export function Controls({ v, onEdit }: { v: AgentView; onEdit: () => void }) {
  useTz();
  const a = useAgent();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [money, setMoney] = useState<'add' | 'out' | null>(null);
  const on = v.status === 'on';
  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true); setErr('');
    try { await fn(); } catch (e) { setErr(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  };
  const waiting = v.orders.filter((o) => o.status === 'waiting');
  const connected = v.apps.filter((x) => x.connectedAt).map((x) => APPS.find((p) => p.id === x.id)?.name).filter(Boolean);
  const games = SPORTS.filter((s) => v.rules.games.includes(s.id)).map((s) => s.label).join(', ');

  return (
    <section className="gd-ag-screen wide">
      <header className="gd-ag-head">
        <Glyph size={44} />
        <div className="gd-ag-title">
          <h1>Agent</h1>
          <span className={`gd-ag-status${on ? ' on' : ''}`}><i />{on ? 'On' : 'Paused'}</span>
        </div>
        <Switch on={on} label="Agent on" busy={busy} onChange={(x) => void run(() => a.act('power', { on: x }))} />
      </header>
      {err && <p className="gd-note err" role="alert">{err}</p>}

      <div className={`gd-ag-card${on ? '' : ' dim'}`}>
        <div className="gd-ag-split"><span><b>{usd(v.usedToday)}</b> <em>/ {usd(v.rules.daily)} today</em></span><Lock size={14} label="Enforced on Solana" /></div>
        <Meter used={v.usedToday} of={v.rules.daily} />
        {v.refillsAt && <em className="gd-ag-mini">{refillText(v.refillsAt, v.now)}</em>}
      </div>

      {waiting.length > 0 && (
        <div className="gd-ag-card list">
          {waiting.map((o) => (
            <div key={o.id} className="gd-ag-row">
              <Clock />
              <span className="t">{o.pick} at {oddsWord(o.below)} or better<small>{usd(o.amount)} · {o.gameTitle}</small></span>
              <button type="button" className="gd-ag-small" disabled={busy} onClick={() => void run(() => a.act('cancel', { orderId: o.id }))}>Cancel</button>
            </div>
          ))}
        </div>
      )}

      <div className={`gd-ag-card list${on ? '' : ' dim'}`}>
        <div className="gd-ag-kv"><span>Daily limit <Lock size={12} label="Enforced on Solana" /></span><b>{usd(v.rules.daily)}</b></div>
        <div className="gd-ag-kv"><span>Per bet{v.enforcer?.kind === 'limits' && <> <Lock size={12} label="Enforced on Solana" /></>}</span><b>{usd(v.rules.perBet)}</b></div>
        <div className="gd-ag-kv"><span>Games</span><b>{games}</b></div>
        <div className="gd-ag-kv"><span>Stop after</span><b>{losses(v.rules.stopAfter)}</b></div>
        <button type="button" className="gd-ag-kv edit" onClick={onEdit}>Edit</button>
      </div>

      <LimitsLink v={v} />

      <div className="gd-ag-card pocket">
        <span className="t"><small>Pocket</small><b>{v.pocketUsd == null ? '-' : `$${v.pocketUsd.toFixed(2)}`}</b></span>
        <button type="button" className="gd-ag-small" onClick={() => setMoney('add')}>Add</button>
        <button type="button" className="gd-ag-small" disabled={!v.pocketUsd} onClick={() => setMoney('out')}>Withdraw</button>
      </div>
      {money === 'add' && <AddMoney v={v} onClose={() => setMoney(null)} />}
      {money === 'out' && <Withdraw v={v} onClose={() => setMoney(null)} />}

      <Link href="/gameday/agent/connect" className="gd-ag-card row"><Plug /><span className="t">AI apps</span><em>{connected.length ? connected.join(', ') : 'None'}</em><Chev /></Link>

      {v.events.length > 0 && (
        <div className="gd-ag-card list">
          {v.events.slice(0, 8).map((e) => (
            <div key={e.id} className="gd-ag-row ev">
              <span className="t">{e.text}</span>
              <em>{ago(e.at, v.now)}</em>
              {e.signature && <a href={solscanTx(e.signature)} target="_blank" rel="noreferrer" aria-label="View on Solana"><Out /></a>}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

// ── the page ────────────────────────────────────────────────────────────────────────────────────

export function AgentPage() {
  const a = useAgent();
  const v = a.view;
  const [rules, setRules] = useState<AgentRules | null>(null);
  const [ready, setReady] = useState(false);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  // The limit sheet shows once per refusal. The view is fetched in the browser, so reading storage
  // here cannot cause a server/client mismatch.
  const [seen, setSeen] = useState<string | null>(() => { try { return typeof window === 'undefined' ? null : localStorage.getItem('sesame.agent.seenBlock'); } catch { return null; } });

  if (!a.address) {
    return (
      <main className="gd-main gd-ag-main">
        <Limits initial={DEFAULT_RULES} onDone={() => {}} signedOut />
      </main>
    );
  }
  if (!v) return <main className="gd-main gd-ag-main"><section className="gd-ag-screen"><div className="gd-ag-sk" /><div className="gd-ag-sk" /><div className="gd-ag-sk tall" /></section></main>;

  if (isSet(v) && !a.token) {
    return (
      <main className="gd-main gd-ag-main">
        <section className="gd-ag-screen">
          <div className="gd-ag-hello"><Glyph size={72} /><h1>Your agent</h1></div>
          {err && <p className="gd-note err" role="alert">{err}</p>}
          <div className="gd-ag-end"><button type="button" className="gd-ag-cta" onClick={() => a.signIn().catch((e) => setErr(e.message))}>Open</button></div>
        </section>
      </main>
    );
  }

  const blocked = v.events.find((e) => e.kind === 'blocked');
  const showBlock = blocked && blocked.id !== seen && v.now - blocked.at < 6 * 3600_000;
  const saveRules = async (r: AgentRules) => {
    setBusy(true); setErr('');
    try {
      // A new daily allowance changes the agent's role on Solana first (one wallet approval).
      if (r.daily !== v.rules.daily) await a.changeDaily(r.daily);
      await a.act('rules', { rules: r });
      setEditing(false);
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  };

  return (
    <main className="gd-main gd-ag-main">
      {err && <p className="gd-note err" role="alert">{err}</p>}
      {ready && isSet(v) ? <Ready v={v} onDone={() => setReady(false)} />
        : isSet(v) && editing ? <Limits initial={v.rules} editing busy={busy} onDone={(r) => void saveRules(r)} onCancel={() => setEditing(false)} />
        : isSet(v) ? <Controls v={v} onEdit={() => setEditing(true)} />
        : <Limits initial={v.status === 'setup' ? v.rules : DEFAULT_RULES} onDone={setRules} />}
      {rules && <Approve rules={rules} onClose={() => setRules(null)} onDone={() => { setRules(null); setReady(true); }} />}
      {showBlock && blocked && isSet(v) && <LimitReached v={v} e={blocked} onClose={() => { setSeen(blocked.id); try { localStorage.setItem('sesame.agent.seenBlock', blocked.id); } catch { /* private */ } }} />}
    </main>
  );
}

// ── connect an AI app ───────────────────────────────────────────────────────────────────────────

export function AgentConnect() {
  const a = useAgent();
  const v = a.view;
  const [token, setToken] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [err, setErr] = useState('');
  const url = token && typeof window !== 'undefined' ? `${window.location.origin}/api/mcp/${token}` : null;

  const getLink = async (reset = false) => {
    setErr('');
    try { const { token: t } = await a.act<{ token: string }>('link', reset ? { reset: true } : {}); setToken(t); return t; }
    catch (e) { setErr(e instanceof Error ? e.message : String(e)); return null; }
  };
  const xLink = async () => {
    setErr('');
    try { const { url: to } = await a.act<{ url: string }>('x-connect', {}); window.location.assign(to); }
    catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
  };
  const xUnlink = async () => {
    setErr('');
    try { await a.act('x-disconnect', {}); await a.reload(); }
    catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
  };
  const copy = async () => {
    const t = token ?? await getLink();
    if (!t) return;
    await navigator.clipboard.writeText(`${window.location.origin}/api/mcp/${t}`).catch(() => {});
    setCopied(true); setTimeout(() => setCopied(false), 1600);
  };

  if (!a.address || !v || !isSet(v)) {
    return (
      <main className="gd-main gd-ag-main">
        <section className="gd-ag-screen">
          <Link href="/gameday/agent" className="gd-ag-back" aria-label="Back"><Chev /></Link>
          <h1 className="gd-ag-h1">Connect AI app</h1>
          <div className="gd-ag-end"><Link href="/gameday/agent" className="gd-ag-cta">Turn on your agent</Link></div>
        </section>
      </main>
    );
  }
  const tail = token ? token.slice(-4) : v.linkTail;
  return (
    <main className="gd-main gd-ag-main">
      <section className="gd-ag-screen">
        <Link href="/gameday/agent" className="gd-ag-back" aria-label="Back"><Chev /></Link>
        <h1 className="gd-ag-h1">{v.x ? 'Connect apps' : 'Connect AI app'}</h1>
        <div className="gd-ag-card link">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" /><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" /></svg>
          <span className="t">{tail ? `…/mcp/••••••${tail}` : 'Your private link'}</span>
          <button type="button" className="gd-ag-cta sm" onClick={() => void copy()}>{copied ? 'Copied' : 'Copy'}</button>
        </div>
        {err && <p className="gd-note err" role="alert">{err}</p>}
        <div className="gd-ag-card list">
          {APPS.map((p) => {
            const c = v.apps.find((x) => x.id === p.id)?.connectedAt;
            return (
              <div key={p.id} className="gd-ag-app">
                <div className="gd-ag-row">
                  <span className="gd-ag-mono" aria-hidden>{p.name[0]}</span>
                  <span className="t">{p.name}</span>
                  {c ? <span className="gd-ag-ok"><i />Connected</span>
                    : <button type="button" className="gd-ag-small" aria-expanded={open === p.id} onClick={() => setOpen(open === p.id ? null : p.id)}>Add</button>}
                </div>
                {open === p.id && !c && <p className="gd-ag-how">Copy the link, then paste it in {p.name} where it asks for a connector or MCP server URL.</p>}
              </div>
            );
          })}
          {v.x && (
            <div className="gd-ag-app">
              <div className="gd-ag-row">
                <span className="gd-ag-mono" aria-hidden><svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor"><path d="M17.5 3h3.1l-6.8 7.8L21.8 21h-6.2l-4.9-6.4L5.1 21H2l7.3-8.3L1.6 3h6.4l4.4 5.8L17.5 3Zm-1.1 16.2h1.7L7.1 4.7H5.3l11.1 14.5Z" /></svg></span>
                <span className="t">{v.x.handle ? `@${v.x.handle}` : 'X'}</span>
                {v.x.handle
                  ? <button type="button" className="gd-ag-small" onClick={() => void xUnlink()}>Unlink</button>
                  : <button type="button" className="gd-ag-small" onClick={() => void xLink()}>Link</button>}
              </div>
              <p className="gd-ag-how">{v.x.handle ? <>Post <b>@{v.x.relay} $5 on Arsenal if they go behind</b></> : <>Bet by posting at @{v.x.relay}.</>}</p>
              {v.x.handle && <XPlay act={a.act} />}
            </div>
          )}
          {url && <a className="gd-ag-row" href={`sesame://agent?t=${encodeURIComponent(token!)}`}><span className="gd-ag-mono" aria-hidden>S</span><span className="t">Sesame iPhone app</span><span className="gd-ag-small">Open</span></a>}
          {v.badge && <Link className="gd-ag-row" href="/gameday/agent/badge"><span className="gd-ag-mono" aria-hidden>B</span><span className="t">Badge {v.badge.id}</span><span className="gd-ag-small">Manage</span></Link>}
        </div>
        <span className="gd-ag-foot left"><Lock size={14} />Same {usd(v.rules.daily)} daily limit</span>
        <div className="gd-ag-end"><button type="button" className="gd-ag-ghost danger" onClick={() => void getLink(true)}>Reset link</button></div>
      </section>
    </main>
  );
}

// ── on the board ────────────────────────────────────────────────────────────────────────────────

export function AgentStrip() {
  const { view: v } = useAgent();
  // No agent yet: the way in to the replay, where anyone can watch a rule work without signing in.
  if (!isSet(v) || !v) {
    return (
      <Link href="/gameday/agent#replay" className="gd-ag-strip promo">
        <Glyph size={34} />
        <span className="m"><b>An agent that bets inside your limits</b><em>&ldquo;Back Arsenal if they go a goal behind.&rdquo;</em></span>
        <span className="go">Watch a replay</span>
      </Link>
    );
  }
  return (
    <Link href="/gameday/agent" className="gd-ag-strip">
      <Glyph size={34} />
      <span className="m">
        <span className="gd-ag-split"><b>Agent{v.status === 'paused' ? ' · paused' : ''}</b><span><b>{usd(leftToday(v))}</b> <em>left</em></span></span>
        <Meter used={v.usedToday} of={v.rules.daily} />
      </span>
    </Link>
  );
}

/** "$5 on" when the agent has a bet on this game today, "Watching" while one waits. */
export function AgentBadge({ gameId }: { gameId: string }) {
  const { view: v } = useAgent();
  if (!v || !isSet(v)) return null;
  const mine = v.orders.filter((o) => o.gameId === gameId);
  const placed = mine.filter((o) => o.status === 'placed' && v.now - (o.placedAt ?? 0) < 24 * 3600_000).reduce((a, o) => a + o.amount, 0);
  if (placed > 0) return <span className="gd-ag-badge fill"><Glyph size={18} inverse />{usd(placed)} on</span>;
  if (mine.some((o) => o.status === 'waiting')) return <span className="gd-ag-badge"><Glyph size={18} />Watching</span>;
  return null;
}

/** A toast when the agent places a bet or Solana stops one. */
export function AgentToast() {
  const { view: v } = useAgent();
  const last = useRef<string | null>(null);
  const [show, setShow] = useState<AgentEvent | null>(null);
  const top = useMemo(() => v?.events.find((e) => e.kind === 'placed' || e.kind === 'blocked') ?? null, [v]);
  useEffect(() => {
    if (!top) return;
    if (last.current === null) { last.current = top.id; return; }
    if (top.id === last.current) return;
    last.current = top.id;
    setShow(top);
    const t = setTimeout(() => setShow(null), 6000);
    return () => clearTimeout(t);
  }, [top]);
  if (!show) return null;
  return (
    <div className="gd-ag-toast" role="status">
      <Glyph size={30} inverse />
      <span>{show.text}</span>
      <Link href={show.kind === 'placed' ? '/gameday/book' : '/gameday/agent'}>View</Link>
    </div>
  );
}

// ── asking, on a game ───────────────────────────────────────────────────────────────────────────

const XGlyph = ({ size = 16 }: { size?: number }) => <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden><path d="M17.5 3h3.1l-6.8 7.8L21.8 21h-6.2l-4.9-6.4L5.1 21H2l7.3-8.3L1.6 3h6.4l4.4 5.8L17.5 3Zm-1.1 16.2h1.7L7.1 4.7H5.3l11.1 14.5Z" /></svg>;
// A team's badge on a white disc, drawn by the same Logo the rest of the app uses.
const Crest = ({ t, size }: { t: Game['left'] | null | undefined; size: number }) => (
  <span className="gd-xp-crest" style={{ width: size, height: size, fontSize: size * 0.4 }}>
    {t && !t.bare && t.logo ? <Logo t={t} size={Math.round(size * 0.76)} /> : (t?.name ?? '?')[0]}
  </span>
);

/** The card as X will show it, small: white half with the pick, black half with the odds. */
function MiniCard({ game, pick, odds, practice, dim }: { game: Game; pick: string; odds: string | null; practice: boolean; dim?: boolean }) {
  return (
    <div className={dim ? 'gd-xp-card dim' : 'gd-xp-card'} aria-hidden>
      <div className="l">
        <span className="brand">sesame</span>
        <div className="mid">
          <span className="crests"><Crest t={game.left} size={28} /><Crest t={game.right} size={28} /></span>
          <b>{pick}</b>
          <em>to win?</em>
        </div>
        <small>{practice ? 'Practice money. No real money.' : 'Your bet, your own limit.'}</small>
      </div>
      <div className="r">
        <span className="yes"><i />Yes</span>
        <strong>{odds ?? '...'}</strong>
        <span className="pill">Comment “yes $5”</span>
      </div>
    </div>
  );
}

type CardNow = { id: string; pick: string; practice: boolean; yes: number; no: number; tweetId: string | null; text: string; caption: string };

/** Post a bet card on X, from the game page: one row that opens a sheet. The sheet links X, shows the
 *  card as it will look while the side and the money are chosen, and afterwards shows how the card
 *  is doing. A practice card needs no agent and no money; a real-money card is offered only once the
 *  agent is set up, because those bets come from each commenter's own agent. */
export function XCard({ game }: { game: Game }) {
  const a = useAgent();
  const v = a.view;
  const sides = useMemo(() => game.winner.filter((m) => sideLabel(m) !== 'Draw'), [game.winner]);
  const [open, setOpen] = useState(false);
  const [sideId, setSideId] = useState<string | null>(null);
  const [practice, setPractice] = useState(true);
  const [card, setCard] = useState<CardNow | null>(null);
  const [copied, setCopied] = useState<'' | 'link' | 'post' | 'image'>('');
  const [err, setErr] = useState('');
  const act = a.act;
  const key = `sesame.xcard.${game.id}`;

  // Back from linking X: open the sheet where they left off.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const u = new URL(window.location.href);
    if (!u.searchParams.has('x')) return;
    if (u.searchParams.get('x') === 'linked') setOpen(true);
    u.searchParams.delete('x');
    window.history.replaceState(null, '', u.pathname + u.search);
  }, []);
  // The card they already made for this game, and how it is doing, refreshed while the sheet is open.
  useEffect(() => {
    if (!open || !a.address) return;
    let on = true;
    const id = card?.id ?? (() => { try { return window.localStorage.getItem(key); } catch { return null; } })();
    if (!id) return;
    const load = () => void act<{ card: CardNow | null }>('x-card-get', { id }).then((r) => { if (on && r.card) setCard(r.card); }).catch(() => {});
    load();
    const t = setInterval(load, 15_000);
    return () => { on = false; clearInterval(t); };
  }, [open, a.address, act, key, card?.id]);

  if (!a.address || !v?.x || game.active === false || !sides.length) return null;
  const side = sides.find((m) => m.id === sideId) ?? [...sides].sort((x, y) => (y.price.buyYes ?? 0) - (x.price.buyYes ?? 0))[0];
  const oddsOf = (m: typeof side) => (m.price.buyYes != null && m.price.buyYes > 0 && m.price.buyYes < 1 ? oddsWord(m.price.buyYes) : null);
  const real = isSet(v);
  const isPractice = practice || !real;

  const link = async () => {
    setErr('');
    try { const { url } = await act<{ url: string }>('x-connect', { returnTo: `/gameday/${game.id}` }); window.location.assign(url); }
    catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
  };
  // The tab is opened at the tap, so the browser does not block it, then pointed at X with the post ready.
  const post = async () => {
    setErr('');
    const tab = window.open('', '_blank');
    try {
      const r = await act<{ id: string; text: string; caption: string; postUrl: string }>('x-card', { gameId: game.id, marketId: side.id, practice: isPractice });
      try { window.localStorage.setItem(key, r.id); } catch { /* kept for this visit */ }
      setCard({ id: r.id, pick: sideLabel(side), practice: isPractice, yes: 0, no: 0, tweetId: null, text: r.text, caption: r.caption });
      if (tab) tab.location.href = r.postUrl; else window.location.assign(r.postUrl);
    } catch (e) { tab?.close(); setErr(e instanceof Error ? e.message : String(e)); }
  };
  const done = (what: 'link' | 'post' | 'image') => { setCopied(what); setTimeout(() => setCopied(''), 1600); };
  const copy = async (what: 'link' | 'post') => {
    if (!card) return;
    await navigator.clipboard.writeText(what === 'post' ? card.caption : `https://mysesame.app/x/${card.id}`).catch(() => {});
    done(what);
  };
  // The picture itself on the clipboard, ready to paste into a post. Browsers that cannot do that save it instead.
  const copyImage = async () => {
    if (!card) return;
    setErr('');
    try {
      const png = fetch(`/x/${card.id}/opengraph-image`).then((r) => r.blob()).then((b) => new Blob([b], { type: 'image/png' }));
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]);
      done('image');
    } catch { await save(); }
  };
  const save = async () => {
    if (!card) return;
    try {
      const blob = await (await fetch(`/x/${card.id}/opengraph-image`)).blob();
      const url = URL.createObjectURL(blob);
      const el = document.createElement('a');
      el.href = url; el.download = `sesame-${card.pick.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.png`;
      document.body.appendChild(el); el.click(); el.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
    } catch { setErr('Could not save the image. Try again.'); }
  };
  const again = () => { try { window.localStorage.removeItem(key); } catch { /* nothing kept */ } setCard(null); };
  const step = !v.x.handle ? 1 : card ? 3 : 2;
  const bets = card ? card.yes + card.no : 0;

  return (
    <>
      <button type="button" className="gd-xp-row" onClick={() => setOpen(true)}>
        <span className="thumb"><span className="w" /><span className="k"><b>{oddsOf(side) ?? ''}</b></span></span>
        <span className="t"><b>Post on <XGlyph size={14} /></b><small>Friends bet under your post</small></span>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M9 6l6 6-6 6" /></svg>
      </button>
      {open && (
        <Sheet label="Post a card on X" onClose={() => setOpen(false)}>
          <div className="gd-xp">
            <div className="steps" role="img" aria-label={`Step ${step} of 3`}>{[1, 2, 3].map((n) => <i key={n} className={n <= step ? 'on' : ''} />)}</div>
            {card ? (
              <>
                <div className="head"><h2>Your card</h2><span className="chip">{card.tweetId && <i />}{card.tweetId ? 'Live on X' : 'Waiting for your post'}</span></div>
                {/* The real picture, the one X shows: tap to open the card, or save it to attach to a post. */}
                <a className="gd-xp-pic" href={`/x/${card.id}`} target="_blank" rel="noreferrer" aria-label="Open the card">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={`/x/${card.id}/opengraph-image`} alt={`${card.pick} to win`} />
                </a>
                <div className="pair">
                  <button type="button" onClick={() => void copyImage()}>{copied === 'image' ? 'Copied' : 'Copy image'}</button>
                  <button type="button" onClick={() => void save()}>Save image</button>
                </div>
                <div className="post">
                  <p>{card.caption}</p>
                  <button type="button" onClick={() => void copy('post')}>{copied === 'post' ? 'Copied' : 'Copy post'}</button>
                </div>
                <div className="acts">
                  {card.tweetId
                    ? <a className="go" href={`https://x.com/i/status/${card.tweetId}`} target="_blank" rel="noreferrer"><XGlyph />Open</a>
                    : <a className="go" href={`https://x.com/intent/post?text=${encodeURIComponent(card.text)}`} target="_blank" rel="noreferrer"><XGlyph />Post on X</a>}
                  <button type="button" className="ghost" onClick={() => void copy('link')}>{copied === 'link' ? 'Copied' : 'Copy link'}</button>
                </div>
                <div className="more"><span>{bets} {bets === 1 ? 'bet' : 'bets'} so far</span><button type="button" className="quiet" onClick={again}>Make another card</button></div>
              </>
            ) : !v.x.handle ? (
              <>
                <h2>Post a card on X</h2>
                <MiniCard game={game} pick={sideLabel(side)} odds={oddsOf(side)} practice dim />
                <button type="button" className="go" onClick={() => void link()}><XGlyph />Link X</button>
                <p className="note">Sesame never posts for you.</p>
              </>
            ) : (
              <>
                <div className="head"><h2>Post a card on X</h2><span className="chip"><XGlyph size={12} />@{v.x.handle}</span></div>
                <MiniCard game={game} pick={sideLabel(side)} odds={oddsOf(side)} practice={isPractice} />
                <div className="sides">
                  {sides.map((m) => (
                    <button key={m.id} type="button" aria-pressed={m.id === side.id} onClick={() => setSideId(m.id)}>
                      <Crest t={m.team} size={36} />
                      <span><small>{sideLabel(m)}</small><b>{oddsOf(m) ?? 'Few offers'}</b></span>
                    </button>
                  ))}
                </div>
                {real && (
                  <div className="seg" role="group" aria-label="Money">
                    <button type="button" aria-pressed={isPractice} onClick={() => setPractice(true)}>Practice money</button>
                    <button type="button" aria-pressed={!isPractice} onClick={() => setPractice(false)}>Real money</button>
                  </div>
                )}
                <p className="note">{isPractice ? '$100 of practice money each. Anyone can join.' : 'Each bet comes from that person’s own limit.'}</p>
                <button type="button" className="go" onClick={() => void post()}><XGlyph />Post on X</button>
              </>
            )}
            {err && <p className="err" role="alert">{err}</p>}
          </div>
        </Sheet>
      )}
    </>
  );
}

export function AskAgent({ game }: { game: Game }) {
  const a = useAgent();
  const [open, setOpen] = useState(false);
  if (!a.address) return null;
  if (!isSet(a.view)) return <Link href="/gameday/agent" className="gd-ag-askbtn"><Glyph size={22} inverse />Ask your agent</Link>;
  return (
    <>
      <button type="button" className="gd-ag-askbtn" onClick={() => setOpen(true)}><Glyph size={22} inverse />Ask your agent</button>
      {open && <AskSheet game={game} onClose={() => setOpen(false)} />}
    </>
  );
}

export function AskSheet({ game, onClose }: { game: Game; onClose: () => void }) {
  const a = useAgent();
  const v = a.view!;
  const [text, setText] = useState('');
  const [chat, setChat] = useState<{ me: boolean; text: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const waiting = v.orders.filter((o) => o.gameId === game.id && o.status === 'waiting');
  const lead = game.winner.find((m) => sideLabel(m) !== 'Draw');
  const example = lead ? `Back ${sideLabel(lead)} at ${oddsWord(Math.max(0.05, (lead.price.buyYes ?? 0.5) - 0.05))} or better` : '';

  const send = async (t = text) => {
    const q = t.trim();
    if (!q || busy) return;
    setChat((c) => [...c, { me: true, text: q }]); setText(''); setBusy(true);
    try { const r = await a.ask(game.id, q); setChat((c) => [...c, { me: false, text: r.reply }]); }
    catch (e) { setChat((c) => [...c, { me: false, text: e instanceof Error ? e.message : String(e) }]); }
    finally { setBusy(false); }
  };

  return (
    <Sheet label="Ask your agent" onClose={onClose}>
      <div className="gd-ag-ask">
        <div className="gd-ag-askhead"><Glyph size={30} /><b>Agent</b><em>{usd(leftToday(v))} left</em></div>
        <div className="gd-ag-chat" aria-live="polite">
          {chat.length === 0 && example && <button type="button" className="gd-ag-hint" onClick={() => void send(example)}>{example}</button>}
          {chat.map((m, i) => <p key={i} className={m.me ? 'me' : 'it'}>{m.text}</p>)}
        </div>
        {waiting.map((o) => (
          <div key={o.id} className="gd-ag-order">
            <Clock />
            <span className="t">{o.pick} at {oddsWord(o.below)} or better<small>{usd(o.amount)}{(() => { const m = game.winner.find((x) => x.id === o.marketId); return m?.price.buyYes != null ? `, now ${oddsWord(m.price.buyYes)}` : ''; })()}</small></span>
            <button type="button" className="gd-ag-small" onClick={() => void a.act('cancel', { orderId: o.id })}>Cancel</button>
          </div>
        ))}
        <form className="gd-ag-input" onSubmit={(e) => { e.preventDefault(); void send(); }}>
          <label htmlFor="ask-agent" className="gd-sr">Message your agent</label>
          <input id="ask-agent" value={text} onChange={(e) => setText(e.target.value)} placeholder="Ask your agent" autoComplete="off" />
          <button type="submit" aria-label="Send" disabled={busy || !text.trim()}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M12 19V5M6 11l6-6 6 6" /></svg></button>
        </form>
      </div>
    </Sheet>
  );
}

/** Practice money from commenting on X: the balance and the bets, won and lost. Shown once the X
 *  account is linked, which is what proves it is theirs. It is never real money. */
function XPlay({ act }: { act: <T>(action: string, body?: unknown) => Promise<T> }) {
  const [play, setPlay] = useState<{ cash: number; bets: { pick: string; gameTitle: string; amount: number; price: number; at: number; status?: 'open' | 'won' | 'lost'; paid?: number }[] } | null>(null);
  useEffect(() => { let on = true; void act<{ play: typeof play }>('x-play').then((r) => { if (on) setPlay(r.play); }).catch(() => {}); return () => { on = false; }; }, [act]);
  if (!play) return null;
  const money = (n: number) => `$${Number.isInteger(n) ? n : n.toFixed(2)}`;
  return (
    <div className="gd-ag-play">
      <div className="top"><span>Practice money from X</span><b>{money(play.cash)}</b></div>
      {play.bets.slice(0, 6).map((b) => (
        <div key={`${b.at}-${b.pick}`} className="bet">
          <span className="t">{b.pick}<small>{b.gameTitle}</small></span>
          <span className={`r ${b.status ?? 'open'}`}>{b.status === 'won' ? `Won ${money(b.paid ?? 0)}` : b.status === 'lost' ? `Lost ${money(b.amount)}` : `${money(b.amount)} at ${oddsWord(b.price)}`}</span>
        </div>
      ))}
      <small className="note">Not real money.</small>
    </div>
  );
}
