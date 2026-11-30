import { orderStatus, VenueError } from '@/lib/gd/venue';
import { fail, isAddress, ok } from '../_shared';

export const preferredRegion = ['lhr1', 'fra1', 'cdg1'];
export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const order = new URL(req.url).searchParams.get('order');
  if (!isAddress(order)) return fail(new VenueError('Unknown order.', 'bad_order', 400));
  return ok(await orderStatus(order));
}
