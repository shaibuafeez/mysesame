import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Privacy · Sesame' };

export default function Privacy() {
  return (
    <main className="gd-main gd-doc">
      <h1 className="d">Privacy</h1>
      <p className="gd-doc-k">Last updated 29 November 2026</p>
      <section>
        <h2>What we keep</h2>
        <p>Your Solana account address, and, if you turn on the agent, its limits and the bets it places. Your sign-in email stays with Privy, our sign-in partner. Games you follow, people you follow and your settings stay in your own browser.</p>
      </section>
      <section>
        <h2>What is public</h2>
        <p>Bets on Solana are public: anyone can see an account&rsquo;s trades. Sesame shows public accounts&rsquo; bets the same way any block explorer does.</p>
      </section>
      <section>
        <h2>Services we use</h2>
        <p>Privy for sign-in, World for markets, Jupiter for the small swaps that keep network-fee money topped up, Vercel for hosting and anonymous page analytics, and card partners (Stripe, MoonPay) if you add money by card. Each handles your data under its own policy.</p>
      </section>
      <section>
        <h2>What we never do</h2>
        <p>We do not sell your data, and we never hold your sign-in or card details.</p>
      </section>
    </main>
  );
}
