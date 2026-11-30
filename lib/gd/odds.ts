// Shared by the server and the browser.

/** The market's chance: the middle of buying YES and selling YES (1 - buying NO), so the sides of a
 *  game or question add up to about 100% instead of 100% plus the spread. Buy prices stay what the
 *  price buttons and the ticket show. */
export function chanceOf(p: { buyYes: number | null; buyNo: number | null }): number | null {
  if (p.buyYes == null) return null;
  if (p.buyNo == null) return p.buyYes;
  return Math.min(1, Math.max(0, (p.buyYes + (1 - p.buyNo)) / 2));
}

/** A book too thin to quote: buying YES and buying NO together cost 15¢ or more above $1 (or YES
 *  sells 15¢ under its buy price on a one-sided market). Its prices mislead more than they inform,
 *  so screens say "Few offers right now" instead of showing them. */
export const THIN_SPREAD = 0.15;
export function isThin(p: { buyYes: number | null; buyNo: number | null; sellYes?: number | null }): boolean {
  if (p.buyYes == null) return true;
  if (p.buyNo != null) return p.buyYes + p.buyNo - 1 >= THIN_SPREAD;
  return p.sellYes != null && p.buyYes - p.sellYes >= THIN_SPREAD;
}
