import { board } from '@/lib/gd/venue';
import { fail, okShared } from '../_shared';

export const preferredRegion = ['lhr1', 'fra1', 'cdg1'];
export const dynamic = 'force-dynamic';

export async function GET() {
  try { return okShared(await board(), 4); } catch (e) { return fail(e); }
}
