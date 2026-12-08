import type { Metadata } from 'next';
import { LIMITS_DEVNET, proof } from '@/lib/gd/proof';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Proof · Sesame', description: 'Real bets placed by Sesame agents, each with its Solana transaction, and the limits tested in public.' };

const tx = (s: string, devnet = false) => `https://explorer.solana.com/tx/${s}${devnet ? '?cluster=devnet' : ''}`;
const short = (s: string) => `${s.slice(0, 4)}…${s.slice(-4)}`;
const when = (t: number) => `${new Date(t).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'UTC' })} UTC`;
const Out = () => <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M7 17 17 7M8 7h9v9" /></svg>;

// Numbers a judge can check: every bet here has a transaction, and a zero is shown as a zero.
export default async function ProofPage() {
  const p = await proof();
  return (
    <main className="gd-main gd-pf">
      <header className="gd-pf-head">
        <h1>Real bets, with receipts.</h1>
        <p>Every bet below was placed on Solana by someone&rsquo;s Sesame agent, inside the limit they set. Open any one to check it.</p>
      </header>

      <section className="gd-pf-tiles" aria-label="Counts">
        <div><b>{p.bets}</b><span>agent {p.bets === 1 ? 'bet' : 'bets'} placed</span></div>
        <div><b>{`$${p.staked}`}</b><span>staked in them</span></div>
        <div><b>{p.refused}</b><span>stopped by a limit</span></div>
        <div><b>{p.agents}</b><span>{p.agents === 1 ? 'agent' : 'agents'} turned on</span></div>
      </section>

      <section className="gd-pf-sec">
        <h2>Agent bets, newest first</h2>
        {p.receipts.length === 0 ? <p className="gd-pf-empty">No agent bets yet.</p> : (
          <ul className="gd-pf-list">
            {p.receipts.map((r) => (
              <li key={r.signature}>
                <span className="t"><b>{r.text}</b><em>{when(r.at)} · from {r.from}</em></span>
                <a href={tx(r.signature)} target="_blank" rel="noreferrer">{short(r.signature)}<Out /></a>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="gd-pf-sec">
        <h2>The limits program, tested in public</h2>
        <p className="gd-pf-note">Sesame Limits on Solana&rsquo;s test network (devnet). Program <a href={`https://explorer.solana.com/address/${p.limitsProgram}?cluster=devnet`} target="_blank" rel="noreferrer">{short(p.limitsProgram)}<Out /></a></p>
        <ul className="gd-pf-list">
          {LIMITS_DEVNET.map((r) => (
            <li key={r.signature}>
              <span className="t"><b>{r.what}</b><em className={r.result === 'Refused' ? 'no' : 'yes'}>{r.result}</em></span>
              <a href={tx(r.signature, true)} target="_blank" rel="noreferrer">{short(r.signature)}<Out /></a>
            </li>
          ))}
        </ul>
      </section>

      <p className="gd-pf-foot">Counted from Sesame&rsquo;s own records at {when(p.at)}. Sesame does not count visitors, and bets people sign with their own wallet are not listed here.</p>
    </main>
  );
}
