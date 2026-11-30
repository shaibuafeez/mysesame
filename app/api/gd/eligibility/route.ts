import { tradingActive } from '@/lib/gd/venue';
import { NO_TRADE, countryOf, ok } from '../_shared';

export const preferredRegion = ['lhr1', 'fra1', 'cdg1'];
export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const country = countryOf(req);
  const active = await tradingActive().catch(() => null);
  return ok({ country, blocked: country ? NO_TRADE.has(country) : null, tradingActive: active });
}
