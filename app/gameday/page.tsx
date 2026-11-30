import { cookies } from 'next/headers';
import BoardScreen from '@/components/gd/Board';
import { board } from '@/lib/gd/venue';

// The board comes with the page: live games and prices are in the first paint. If the venue is slow
// or busy, the page renders without them and the browser fetches as before. The intro shows until
// it is dismissed (a cookie, so the server knows and nothing flashes).
export default async function GameDayBoard() {
  const [initial, jar] = await Promise.all([
    Promise.race([board().catch(() => null), new Promise<null>((r) => setTimeout(() => r(null), 3500))]),
    cookies(),
  ]);
  return <BoardScreen initial={initial} intro={jar.get('sesame_intro')?.value !== '0'} />;
}
