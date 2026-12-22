'use client';

// Pairing a Solana Breakpoint badge with your agent (lib/badgePair.ts). The badge shows a QR code
// that opens this page; you set a 4-digit PIN here, on your own phone, and the badge can then ask
// your agent for real bets for 24 hours, inside the agent's limits. The badge holds no key.

import Link from 'next/link';
import { useState } from 'react';
import { useAgent } from '@/lib/gd/agentClient';
import { AGENTS_OFF, REAL_AGENTS, usd } from '@/lib/gd/agent';
import { SignInButton } from './Account';

const clock = (ms: number) => new Date(ms).toLocaleString(undefined, { weekday: 'short', hour: '2-digit', minute: '2-digit' });

export function BadgePair({ code }: { code: string | null }) {
  const a = useAgent();
  const v = a.view;
  const [badge, setBadge] = useState<string | null>(null);
  const [pin, setPin] = useState('');
  const [again, setAgain] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [done, setDone] = useState(false);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true); setErr('');
    try { await fn(); } catch (e) { setErr(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  };
  const check = () => run(async () => { if (code) setBadge((await a.act<{ badge: string }>('badge-check', { code })).badge); });
  const pair = () => run(async () => {
    if (!/^\d{4}$/.test(pin)) throw new Error('Pick a 4-digit PIN.');
    if (pin !== again) throw new Error('The two PINs are not the same.');
    await a.act('badge-pair', { code, pin });
    setDone(true);
  });
  const unpair = () => run(async () => { await a.act('badge-unpair', {}); setDone(false); });

  const head = (title: string, sub?: string) => (
    <div className="gd-ag-hello"><h1>{title}</h1>{sub && <p className="gd-bp-sub">{sub}</p>}</div>
  );

  // No new pairings while real-money agents are off (REAL_AGENTS); a pairing made before can still be undone.
  const off = (
    <main className="gd-main gd-ag-main"><section className="gd-ag-screen">
      {head('Badge pairing is off', `${AGENTS_OFF} Practice on the badge still works.`)}
    </section></main>
  );
  if (!REAL_AGENTS && !a.address) return off;

  if (!a.address) {
    return (
      <main className="gd-main gd-ag-main"><section className="gd-ag-screen">
        {head('Pair your badge', 'Sign in with the account your agent is on.')}
        <div className="gd-ag-end"><SignInButton label="Sign in" className="gd-bp-wide" /></div>
      </section></main>
    );
  }
  if (!v) return <main className="gd-main gd-ag-main"><section className="gd-ag-screen"><div className="gd-ag-sk" /><div className="gd-ag-sk tall" /></section></main>;
  if (!REAL_AGENTS && !(v.badge && v.badge.until > v.now)) return off;

  if (v.status !== 'on' && v.status !== 'paused') {
    return (
      <main className="gd-main gd-ag-main"><section className="gd-ag-screen">
        {head('Turn your agent on first', 'The badge bets from your agent, inside the limits you set for it.')}
        <div className="gd-ag-end"><Link className="gd-ag-cta" href="/gameday/agent">Set up your agent</Link></div>
      </section></main>
    );
  }

  const paired = v.badge && v.badge.until > v.now ? v.badge : null;
  const limits = (
    <div className="gd-ag-row card">
      <span className="t">Up to {usd(v.rules.perBet)} a bet, {usd(v.rules.daily)} a day<small className="gd-bp-small">Solana refuses anything over the daily limit</small></span>
    </div>
  );

  if (done || (paired && !code)) {
    return (
      <main className="gd-main gd-ag-main"><section className="gd-ag-screen">
        {head(paired ? `Badge ${paired.id} is paired` : 'Paired', paired ? `Until ${clock(paired.until)}. After that, pair again from the badge.` : undefined)}
        {limits}
        <p className="gd-bp-sub">On the badge, open the Agent tab and switch to real money. Every bet asks for your PIN.</p>
        {err && <p className="gd-note err" role="alert">{err}</p>}
        <div className="gd-ag-end"><button type="button" className="gd-ag-ghost danger" disabled={busy} onClick={() => void unpair()}>Unpair badge</button></div>
      </section></main>
    );
  }

  if (!code) {
    return (
      <main className="gd-main gd-ag-main"><section className="gd-ag-screen">
        {head('Pair your badge', 'Open Sesame on the badge, go to the Agent tab and scan its code.')}
      </section></main>
    );
  }

  if (!badge) {
    return (
      <main className="gd-main gd-ag-main"><section className="gd-ag-screen">
        {head('Pair your badge', 'Your badge will be able to ask your agent for real bets for 24 hours.')}
        {limits}
        {err && <p className="gd-note err" role="alert">{err}</p>}
        <div className="gd-ag-end"><button type="button" className="gd-ag-cta" disabled={busy} onClick={() => void check()}>Continue</button></div>
      </section></main>
    );
  }

  return (
    <main className="gd-main gd-ag-main"><section className="gd-ag-screen">
      {head(`Pair badge ${badge}`, 'Pick a PIN. The badge asks for it on every real bet, and five wrong tries end the pairing.')}
      <label className="gd-bp-field">PIN
        <input inputMode="numeric" type="password" autoComplete="new-password" maxLength={4} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} />
      </label>
      <label className="gd-bp-field">PIN again
        <input inputMode="numeric" type="password" autoComplete="new-password" maxLength={4} value={again} onChange={(e) => setAgain(e.target.value.replace(/\D/g, ''))} />
      </label>
      {limits}
      {err && <p className="gd-note err" role="alert">{err}</p>}
      <div className="gd-ag-end"><button type="button" className="gd-ag-cta" disabled={busy || pin.length !== 4 || again.length !== 4} onClick={() => void pair()}>Pair for 24 hours</button></div>
    </section></main>
  );
}
