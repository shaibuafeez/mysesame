import { lastLeaders, leaders, VenueError } from '@/lib/gd/venue';
import type { LeaderMetric, LeaderPeriod } from '@/lib/gd/types';
import { fail, ok } from '../_shared';

export const preferredRegion = ['lhr1', 'fra1', 'cdg1'];
export const dynamic = 'force-dynamic';

const PERIODS: LeaderPeriod[] = ['weekly', 'monthly', 'all_time'];
const METRICS: LeaderMetric[] = ['pnl', 'volume', 'win_rate'];

export async function GET(req: Request) {
  const u = new URL(req.url).searchParams;
  const period = PERIODS.find((p) => p === u.get('period')) ?? 'weekly';
  const metric = METRICS.find((m) => m === u.get('metric')) ?? 'pnl';
  // leaders() already answers from the last good board when Jupiter is busy; this is the last word
  // when even that is missing, so the page never sees Jupiter's 429 as its own.
  try { return ok(await leaders(period, metric)); } catch (e) {
    const last = await lastLeaders(period, metric).catch(() => null);
    if (last) return ok(last);
    return fail(e instanceof VenueError && e.status === 429 ? new VenueError(e.message, 'busy', 503) : e);
  }
}
