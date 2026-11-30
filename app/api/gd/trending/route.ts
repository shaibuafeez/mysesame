import { trending } from '@/lib/gd/venue';
import { fail, ok } from '../_shared';

export const preferredRegion = ['lhr1', 'fra1', 'cdg1'];
export const dynamic = 'force-dynamic';

export async function GET() {
  try { return ok({ topics: await trending(), now: Date.now() }); } catch (e) { return fail(e); }
}
