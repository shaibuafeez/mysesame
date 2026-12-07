import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import BoardScreen from '@/components/gd/Board';
import { TopicsScreen } from '@/components/gd/Topics';
import { board } from '@/lib/gd/venue';

const NAMES: Record<string, string> = {
  esports: 'Esports', politics: 'Politics', crypto: 'Crypto', economics: 'Economy', culture: 'Culture', finance: 'Finance', weather: 'Weather',
};

export async function generateMetadata({ params }: { params: Promise<{ cat: string }> }): Promise<Metadata> {
  const { cat } = await params;
  const name = NAMES[cat] ?? 'Markets';
  return { title: `${name} · Sesame`, description: `${name} predictions on Solana: every answer has live odds.` };
}

export default async function CategoryPage({ params }: { params: Promise<{ cat: string }> }) {
  const { cat } = await params;
  // Sports live on the board itself, and no venue lists tech: old links land on the board.
  if (cat === 'sports' || cat === 'tech') redirect('/gameday');
  // Esports is a board of its own, with the matches in the first paint when they come quickly.
  if (cat === 'esports') {
    const initial = await Promise.race([board().catch(() => null), new Promise<null>((r) => setTimeout(() => r(null), 3500))]);
    return <BoardScreen initial={initial} only="Esports" />;
  }
  if (!NAMES[cat]) notFound();
  return <TopicsScreen cat={cat} />;
}
