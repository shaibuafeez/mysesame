import { SkHero, SkRows } from '@/components/gd/Loading';

// Shown the instant a link inside Sesame is tapped, while the next page comes from the server, so a
// click always answers at once instead of seeming to do nothing.
export default function Loading() {
  return (
    <main className="gd-main" aria-busy="true">
      <SkHero board />
      <SkRows n={4} />
    </main>
  );
}
