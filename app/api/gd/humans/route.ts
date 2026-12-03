import { humansAmong } from '@/lib/gd/human';
import { fail, isAddress, ok } from '../_shared';

export const dynamic = 'force-dynamic';

/** GET /api/gd/humans?owners=a,b,c → which of those wallets are verified humans (World ID). */
export async function GET(req: Request) {
  const owners = (new URL(req.url).searchParams.get('owners') ?? '').split(',').filter(isAddress).slice(0, 200);
  try { return ok({ humans: owners.length ? [...await humansAmong(owners)] : [] }); } catch (e) { return fail(e); }
}
