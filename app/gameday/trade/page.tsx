import type { Metadata } from 'next';
import TradeScreen from '@/components/gd/Trade';

export const metadata: Metadata = { title: 'Trade · Sesame', description: 'Long or short SOL, BTC and ETH from your balance, on Jupiter Perps.' };

export default function Page() {
  return <TradeScreen />;
}
