import type { Metadata } from 'next';
import { PeopleScreen } from '@/components/gd/People';

export const metadata: Metadata = { title: 'People · Sesame', description: 'Follow bettors and copy their bets in a tap.' };

export default function Page() {
  return <PeopleScreen />;
}
