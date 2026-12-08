import { notFound } from 'next/navigation';
import MatchScreen from '@/components/gd/Match';
import { eventView, VenueError } from '@/lib/gd/venue';

// The game comes with the page: the score, the teams and the Winner prices are in the first paint,
// instead of waiting for the browser to load the app and then ask for them. If the venue is slow or
// busy, the page still renders and the browser fetches as before. A game that does not exist gets
// the branded "not found" page.
export default async function GameDayMatch({ params }: { params: Promise<{ eventId: string }> }) {
  const { eventId } = await params;
  const id = decodeURIComponent(eventId);
  // World's ids start "WX" and Jupiter's start "POLY-"; anything else was never a game.
  if (!/^(WX[A-Z0-9]|POLY-\d)[A-Za-z0-9_-]{2,100}$/.test(id)) notFound();
  const got = await Promise.race([
    eventView(id).then((v) => ({ v, gone: false }), (e) => ({ v: null, gone: e instanceof VenueError && e.status === 404 })),
    new Promise<{ v: null; gone: false }>((r) => setTimeout(() => r({ v: null, gone: false }), 3500)),
  ]);
  if (got.gone) notFound();
  return <MatchScreen id={id} initial={got.v} />;
}
