import { trending } from '@/lib/gd/venue';
import { fail, okShared } from '../_shared';

export const preferredRegion = ['lhr1', 'fra1', 'cdg1'];
export const dynamic = 'force-dynamic';

export async function GET() {
  try { return okShared({ topics: await trending(), now: Date.now() }, 20); } catch (e) { return fail(e); }
}
