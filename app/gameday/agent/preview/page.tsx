import { notFound } from 'next/navigation';
import { Preview } from './Preview';

// Development only: the agent screens against fixed data, for checking layout without a wallet.
export default async function Page({ searchParams }: { searchParams: Promise<{ s?: string }> }) {
  if (process.env.NODE_ENV === 'production') notFound();
  const { s } = await searchParams;
  return <Preview s={s ?? 'controls'} />;
}
