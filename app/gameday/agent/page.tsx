import type { Metadata } from 'next';
import { AgentPage } from '@/components/gd/Agent';
import AgentReplay from '@/components/gd/AgentReplay';

export const metadata: Metadata = { title: 'Your agent · Sesame', description: 'An agent that bets for you inside limits you set. Watch a rule work in a replay, with no account and no money.' };

// The replay sits on the page itself, outside the signed-in state, so it is in the first HTML for
// everyone: people with no account, and readers that do not run scripts.
export default function Page() {
  return (
    <>
      <AgentPage />
      <div className="gd-rp-wrap"><AgentReplay /></div>
    </>
  );
}
