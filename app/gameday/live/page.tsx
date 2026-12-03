import type { Metadata } from 'next';
import { LiveFeed } from '@/components/gd/Room';

export const metadata: Metadata = { title: 'Live · Sesame', description: 'Every game live right now. Swipe through, jump in.' };

export default function Page() {
  return <LiveFeed />;
}
