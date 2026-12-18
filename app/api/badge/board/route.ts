import { badgeBoard } from '@/lib/badge';
import { board } from '@/lib/gd/venue';
import { fail, okShared } from '../../gd/_shared';

// The Sesame badge app's board (badge/sesame): live games and the next to start, small enough for
// the badge's 3.5 KB answers. Read only: the badge uses practice money, never a real bet.
export const preferredRegion = ['lhr1', 'fra1', 'cdg1'];
export const dynamic = 'force-dynamic';

export async function GET() {
  try { return okShared(badgeBoard(await board()), 5); } catch (e) { return fail(e); }
}
