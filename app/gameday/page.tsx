import BoardScreen from '@/components/gd/Board';
import { board } from '@/lib/gd/venue';

// The board comes with the page: live games and prices are in the first paint. If the venue is slow
// or busy (over 1.2 seconds), the page renders at once with skeletons and the browser fetches the
// board from Vercel's edge, where it is kept for a few seconds (app/api/gd/board).
export default async function GameDayBoard() {
  const initial = await Promise.race([board().catch(() => null), new Promise<null>((r) => setTimeout(() => r(null), 1200))]);
  return <BoardScreen initial={initial} />;
}
