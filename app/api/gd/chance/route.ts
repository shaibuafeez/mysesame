import { chance } from '@/lib/gd/chance';
import { fail, ok } from '../_shared';

export const preferredRegion = ['lhr1', 'fra1', 'cdg1'];
export const dynamic = 'force-dynamic';

/** How each side's chance moved through one game (?event=). Read only. */
export async function GET(req: Request) {
  const ev = new URL(req.url).searchParams.get('event');
  if (!ev || !/^[A-Za-z0-9_-]{3,80}$/.test(ev)) return fail(new Error('bad event'));
  try { return ok(await chance(ev)); } catch (e) { return fail(e); }
}
