import type { Metadata } from 'next';
import { NotFoundView } from '@/components/gd/NotFound';
import '@/components/gd/gd.css';

// Any address that matches no page. It used to redirect from here, which rendered an empty page:
// now it is the real thing, outside the app's header, with links back to live games and practice.
export const metadata: Metadata = { title: 'Not found · Sesame', robots: { index: false } };

export default function NotFound() {
  return <NotFoundView bare />;
}
