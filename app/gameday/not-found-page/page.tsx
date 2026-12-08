import type { Metadata } from 'next';
import NotFound from '../not-found';

// Where proxy.ts sends an unknown address under /gameday, with a 404 status.
export const metadata: Metadata = { title: 'Not found · Sesame', robots: { index: false } };

export default function NotFoundPage() {
  return <NotFound />;
}
