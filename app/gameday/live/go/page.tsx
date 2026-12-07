import type { Metadata } from 'next';
import { GoLiveScreen } from '@/components/gd/GoLive';

export const metadata: Metadata = { title: 'Go live · Sesame', description: 'Go live on a game or on Bitcoin. People watch your bets land and can place the same bet.' };

export default function Page() {
  return <GoLiveScreen />;
}
