import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { EsportsScreen, TopicsScreen } from '@/components/gd/Topics';

const NAMES: Record<string, string> = {
  esports: 'Esports', politics: 'Politics', crypto: 'Crypto', economics: 'Economy', culture: 'Culture', tech: 'Tech', finance: 'Finance', weather: 'Weather',
};

export async function generateMetadata({ params }: { params: Promise<{ cat: string }> }): Promise<Metadata> {
  const { cat } = await params;
  const name = NAMES[cat] ?? 'Markets';
  return { title: `${name} · Sesame`, description: `${name} predictions on Solana: every answer has a price, and the price is the chance.` };
}

export default async function CategoryPage({ params }: { params: Promise<{ cat: string }> }) {
  const { cat } = await params;
  // Sports live on the board itself.
  if (cat === 'sports') redirect('/gameday');
  if (!NAMES[cat]) notFound();
  return cat === 'esports' ? <EsportsScreen /> : <TopicsScreen cat={cat} />;
}
