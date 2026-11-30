import type { Metadata } from 'next';
import { AgentConnect } from '@/components/gd/Agent';

export const metadata: Metadata = { title: 'Connect AI app · Sesame', description: 'Use your Sesame agent from Claude, ChatGPT or Grok, with the same limits.' };

export default function Page() {
  return <AgentConnect />;
}
