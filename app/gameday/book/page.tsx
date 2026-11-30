import type { Metadata } from 'next';
import BookView from '@/components/gd/BookView';

export const metadata: Metadata = {
  title: 'Your book · Sesame',
  description: 'Every bet you have on one page: what is in play, what it is worth now, the best and worst result, by game and by sport.',
};

export default function GameDayBook() {
  return <BookView />;
}
