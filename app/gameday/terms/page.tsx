import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Terms · Sesame' };

export default function Terms() {
  return (
    <main className="gd-main gd-doc">
      <h1 className="d">Terms</h1>
      <p className="gd-doc-k">Last updated 29 November 2026</p>
      <section>
        <h2>What Sesame is</h2>
        <p>Sesame is a way to follow live sports and bet on them. It is built by Quill Labs. The markets are World&rsquo;s (world.xyz), self-custodial prediction markets on Solana, and every bet settles on Solana. Your money stays in your own wallet: only you can withdraw. Sesame is not a bookmaker, a broker or a bank, and it does not set prices.</p>
      </section>
      <section>
        <h2>Your account and your money</h2>
        <p>Signing in with email, Google or Apple creates a Solana account that you control, through our sign-in partner Privy. Bets are placed from that account and only with your approval. If you turn on the agent, it bets only inside the limits you set, from a separate pocket you fund, and you can switch it off or take the money back at any time.</p>
      </section>
      <section>
        <h2>Who can bet</h2>
        <p>You must be 18 or older and allowed to bet where you live. Betting is not available in the United States, South Korea, and countries under sanctions (including Iran, Syria, Cuba and North Korea). You are responsible for following your local laws and for any taxes.</p>
      </section>
      <section>
        <h2>Odds and risk</h2>
        <p>Odds show what a winning bet returns, stake included: at odds of 1.43, $10 returns $14.30 if you are right and nothing if you are wrong. Odds come from the market&rsquo;s price and move during play, and you can lose everything you put into a bet. Nothing on Sesame is advice.</p>
      </section>
      <section>
        <h2>No guarantees</h2>
        <p>Sesame is an early product. Scores, odds and markets come from other services and can be late or wrong. Markets settle on the official result, not the live score. Sesame is provided as is.</p>
      </section>
    </main>
  );
}
