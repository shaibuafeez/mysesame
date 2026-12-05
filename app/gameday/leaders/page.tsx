import type { Metadata } from 'next';
import LeadersScreen from '@/components/gd/Leaders';

export const metadata: Metadata = {
  title: 'Leaders · Sesame',
  description: 'The best bettors this week, this month and all time, by profit, volume and win rate. Tap anyone for their record and open bets.',
};

export default function GameDayLeaders() {
  return <LeadersScreen />;
}
