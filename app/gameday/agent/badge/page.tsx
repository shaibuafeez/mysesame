import type { Metadata } from 'next';
import { BadgePair } from '@/components/gd/BadgePair';

export const metadata: Metadata = { title: 'Pair your badge · Sesame', robots: { index: false } };

export default async function Page({ searchParams }: { searchParams: Promise<{ c?: string }> }) {
  const { c } = await searchParams;
  return <BadgePair code={typeof c === 'string' && /^[A-Z2-9]{8}$/.test(c) ? c : null} />;
}
