import { NextResponse } from 'next/server';
import { badgeHeld, type BBets } from '@/lib/badge';
import { eventView } from '@/lib/gd/venue';
import { fail, isMarketId, okShared } from '../../gd/_shared';

// Live value and results for the badge app's practice bets: ?g=<game>:<market>,<game>:<market>,...
// Up to 6 games. Read only: practice money never touches a venue.
export const preferredRegion = ['lhr1', 'fra1', 'cdg1'];
export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const want = new Map<string, Set<string>>();
  for (const pair of (new URL(req.url).searchParams.get('g') ?? '').split(',').filter(Boolean)) {
    const [g, m] = pair.split(':');
    if (!isMarketId(g) || !isMarketId(m)) return NextResponse.json({ error: 'Bad id.' }, { status: 400 });
    if (!want.has(g)) want.set(g, new Set());
    want.get(g)!.add(m);
  }
  if (want.size === 0 || want.size > 6) return NextResponse.json({ error: 'Ask for 1 to 6 games.' }, { status: 400 });
  try {
    const out: BBets = { t: Math.floor(Date.now() / 1000), g: {} };
    const views = await Promise.allSettled([...want.keys()].map((g) => eventView(g)));
    [...want.entries()].forEach(([g, ids], i) => {
      const v = views[i];
      if (v.status === 'fulfilled') out.g[g] = badgeHeld(v.value, ids);
    });
    return okShared(out, 3);
  } catch (e) { return fail(e); }
}
