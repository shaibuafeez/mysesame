import BoardScreen from '@/components/gd/Board';
import { board } from '@/lib/gd/venue';

// The board comes with the page: live games and prices are in the first paint. If the venue is slow
// or busy, the page renders without them and the browser fetches as before.
export default async function GameDayBoard() {
  const initial = await Promise.race([board().catch(() => null), new Promise<null>((r) => setTimeout(() => r(null), 3500))]);
  return <BoardScreen initial={initial} />;
}
