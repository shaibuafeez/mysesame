import { tradingActive } from '@/lib/gd/venue';
import { betsBlocked, countryOf, regionOf, ok } from '../_shared';
import { blockedRegion } from '@/lib/gd/geo';

export const preferredRegion = ['lhr1', 'fra1', 'cdg1'];
export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const country = countryOf(req);
  const active = await tradingActive().catch(() => null);
  return ok({ country, blocked: country ? betsBlocked(req) : null, region: blockedRegion(country, regionOf(req)), tradingActive: active });
}
