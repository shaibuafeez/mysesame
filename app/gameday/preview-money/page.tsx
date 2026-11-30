import { notFound } from 'next/navigation';
import { AddMoneyDemo } from '@/components/gd/Account';

// Development only: the add-money sheet in each state, for checking layout without an account.
export default async function Page({ searchParams }: { searchParams: Promise<{ v?: string; card?: string }> }) {
  if (process.env.NODE_ENV === 'production') notFound();
  const { v, card } = await searchParams;
  const view = v === 'crypto' || v === 'waiting' || v === 'done' ? v : 'amount';
  return <AddMoneyDemo address="AbbdhhZ888arkSnVp652SoitzR78UCXXvFpN9JeuR19c" usdc={view === 'done' ? 50 : 0} card={card !== '0'} view={view} />;
}
