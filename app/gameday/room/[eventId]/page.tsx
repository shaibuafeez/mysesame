import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { GameRoom } from '@/components/gd/Room';

export const metadata: Metadata = { title: 'Live room · Sesame', description: 'Everyone betting on this game, live.' };

export default async function Page({ params }: { params: Promise<{ eventId: string }> }) {
  const { eventId } = await params;
  const id = decodeURIComponent(eventId);
  if (!/^[A-Za-z0-9_-]{3,80}$/.test(id)) notFound();
  return <GameRoom id={id} />;
}
