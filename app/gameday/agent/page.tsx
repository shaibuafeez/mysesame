import type { Metadata } from 'next';
import { AgentPage } from '@/components/gd/Agent';

export const metadata: Metadata = { title: 'Your agent · Sesame', description: 'An agent that bets for you inside limits you set. Solana enforces the daily limit.' };

export default function Page() {
  return <AgentPage />;
}
