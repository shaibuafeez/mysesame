import type { Metadata } from 'next';
import { GoLiveScreen } from '@/components/gd/Live';

export const metadata: Metadata = { title: 'Go live · Sesame', description: 'Go live on a game. People watch and copy your bets.' };

export default function Page() {
  return <GoLiveScreen />;
}
