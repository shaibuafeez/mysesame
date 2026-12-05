import { rounds } from '@/lib/gd/venue';
import { fail, ok } from '../_shared';

export const preferredRegion = ['lhr1', 'fra1', 'cdg1'];
export const dynamic = 'force-dynamic';

/** Bitcoin's live up or down round of each length, the last results, and the price by the minute. */
export async function GET() {
  try { return ok(await rounds()); } catch (e) { return fail(e); }
}
