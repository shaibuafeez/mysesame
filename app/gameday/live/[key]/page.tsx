import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { WatchScreen } from '@/components/gd/GoLive';

export const metadata: Metadata = { title: 'Live · Sesame', description: 'Watch a bettor live, and place the same bet or the other side.' };

export default async function Page({ params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(key)) notFound();
  return <WatchScreen room={key} />;
}
