import type { Metadata } from 'next';
import LivePage from '@/components/gd/LivePage';

export const metadata: Metadata = { title: 'Live · Sesame', description: 'Every game live right now, with its score and odds.' };

export default function Page() {
  return <LivePage />;
}
