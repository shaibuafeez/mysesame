import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { LiveRoomScreen } from '@/components/gd/Live';

export const metadata: Metadata = { title: 'Live · Sesame', description: 'Watch a bettor live and copy their bets.' };

export default async function Page({ params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(key)) notFound();
  return <LiveRoomScreen room={key} />;
}
