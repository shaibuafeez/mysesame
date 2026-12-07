import { phxTrader } from '@/lib/perps/phoenix';
import { fail, isAddress, ok } from '../_shared';

export const preferredRegion = ['lhr1', 'fra1', 'cdg1'];
export const dynamic = 'force-dynamic';

/** GET /api/gd/perpsof?owners=a,b,c : the open Phoenix positions of these wallets. Public on-chain
 *  data, read only: what anyone can see of anyone's account. A wallet that does not answer in time
 *  is simply left out. */
export async function GET(req: Request) {
  const owners = [...new Set((new URL(req.url).searchParams.get('owners') ?? '').split(',').filter(isAddress))].slice(0, 16);
  if (!owners.length) return ok({ items: [], now: Date.now() });
  try {
    const rows = await Promise.allSettled(owners.map((o) => Promise.race([phxTrader(o), new Promise<never>((_, r) => setTimeout(() => r(new Error('slow')), 6_000))])));
    const items = rows.flatMap((r, i) => (r.status === 'fulfilled'
      ? r.value.positions.map((p) => ({ owner: owners[i], sym: p.sym, side: p.side, leverage: p.leverage, entry: p.entry, mark: p.mark, marginUsd: p.marginUsd, valueUsd: p.valueUsd, pnlUsd: p.pnlUsd }))
      : []));
    items.sort((a, b) => b.valueUsd - a.valueUsd);
    return ok({ items, now: Date.now() });
  } catch (e) { return fail(e); }
}
