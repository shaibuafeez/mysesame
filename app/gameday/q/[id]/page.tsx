import type { Metadata } from 'next';
import { TopicScreen } from '@/components/gd/Topics';

export const metadata: Metadata = { title: 'Question · Sesame', description: 'Every answer with its price. The price is the market’s chance; a share pays $1 if it happens.' };

export default async function QuestionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <TopicScreen id={decodeURIComponent(id)} />;
}
