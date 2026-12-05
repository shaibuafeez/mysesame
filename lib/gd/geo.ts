// Where betting and trading are off. Shared by the server routes (which refuse) and the browser
// (which says so before anyone taps). Read from the deploy's edge headers; absent in local dev.
//
// Bets go to World, whose terms bar the United States and every jurisdiction on its restricted
// list (https://docs.world.xyz/countries), and require apps built on it to geo-block them all.
// South Korea is Sesame's own rule. Perps venues have their own, shorter lists.

/** World's restricted jurisdictions, plus South Korea and the US territories. */
export const NO_TRADE = new Set([
  'US', 'UM', 'PR', 'GU', 'VI', 'AS', 'MP', // the United States and its territories
  'AU', 'BY', 'BE', 'BI', 'CF', 'CU', 'CD', 'ET', 'FR', 'DE', 'IR', 'IQ', 'IT', 'JP', 'LB', 'LY', 'MM', 'NL', 'NI',
  'KP', 'PL', 'RU', 'SG', 'SO', 'SS', 'SD', 'SY', 'TW', 'TH', 'GB', 'VE', 'YE', 'ZW',
  'KR',
]);

/** Places under comprehensive US sanctions inside otherwise open countries (ISO 3166-2 region codes):
 *  Crimea, Sevastopol, Donetsk and Luhansk. */
const BLOCKED_REGIONS: Record<string, Set<string>> = { UA: new Set(['43', '40', '14', '09']) };

export function blockedRegion(country: string | null | undefined, region: string | null | undefined): boolean {
  return !!country && !!region && !!BLOCKED_REGIONS[country.toUpperCase()]?.has(region.toUpperCase());
}

/** Is betting off here? */
export function isBlockedPlace(country: string | null | undefined, region?: string | null): boolean {
  if (!country) return false;
  return NO_TRADE.has(country.toUpperCase()) || blockedRegion(country, region);
}

/** Perps (Trade): the US, South Korea and the sanctioned countries. */
export const NO_PERPS = new Set(['US', 'UM', 'PR', 'GU', 'VI', 'AS', 'MP', 'KR', 'IR', 'SY', 'CU', 'KP', 'RU', 'BY']);
/** Phoenix's terms also bar Canada and the UK. */
export const NO_PHOENIX = new Set([...NO_PERPS, 'CA', 'GB']);
