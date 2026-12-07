// Shared by the server and the browser. World writes answers the way its order books need them
// ("Above $119,999.99", "25 bps increase", "27,500 to 27,999.99"); people read round numbers.
// Nothing here changes what a bet is on, only how its name reads.

const fmt = (n: number, commas: boolean) => (commas || n >= 10_000 ? n.toLocaleString('en-US') : String(n));

/** An answer as a person would say it. */
export function tidyLabel(s: string): string {
  let t = s.trim();
  // The Fed in plain words: "25 bps increase" is "Up 0.25%", "50+ bps decrease" is "Down 0.5% or more".
  const bps = /^(\d+)(\+)?\s*bps\s+(increase|decrease|hike|cut)s?$/i.exec(t);
  if (bps) {
    const pts = Number(bps[1]) / 100;
    return `${/increase|hike/i.test(bps[3]) ? 'Up' : 'Down'} ${pts}%${bps[2] ? ' or more' : ''}`;
  }
  // Order-book edges: 119,999.99 reads as 120,000 and 115.01 as 115.
  t = t.replace(/(\d[\d,]*)\.99\b/g, (_, a: string) => fmt(Number(a.replace(/,/g, '')) + 1, a.includes(',')));
  t = t.replace(/(\d[\d,]*)\.01\b/g, (_, a: string) => fmt(Number(a.replace(/,/g, '')), a.includes(',')));
  return t;
}

/** A question's title without trailing shorthand only analysts use: "(CPI YoY)", "(U3)". */
export function tidyTitle(s: string): string {
  return s.replace(/\s*\((?:[A-Z][A-Z0-9]+)(?:\s+[A-Za-z0-9]+)*\)\s*$/, '').trim();
}

/** The first number in a label, for putting a ladder of levels in order. */
const level = (s: string): number | null => {
  const m = /(-?\d[\d,]*(?:\.\d+)?)/.exec(s);
  return m ? Number(m[1].replace(/,/g, '')) : null;
};

/** Answers that are levels of one thing ("Above 4.5%", "Above 6%") read best low to high; anything
 *  else stays likeliest first. */
export function inOrder<T extends { label: string }>(xs: T[]): T[] {
  if (xs.length < 2) return xs;
  const lv = xs.map((x) => level(x.label));
  if (lv.some((v) => v == null)) return xs;
  const shape = (s: string) => s.replace(/-?\d[\d,]*(?:\.\d+)?/g, '#').replace(/[$°%]/g, '').replace(/s\b/g, '').toLowerCase();
  const first = shape(xs[0].label);
  if (!xs.every((x) => shape(x.label) === first)) return xs;
  return xs.map((x, i) => [x, lv[i] as number] as const).sort((a, b) => a[1] - b[1]).map(([x]) => x);
}

/** World's stock category pictures (one green chart for every economy question). Specific ones, a
 *  party logo or Bitcoin's mark, are real art. */
export const isStock = (u: string | null | undefined) => !u || /\/img\/(economics|politics|finance|weather|culture|movie|music|crypto|tech|sports|science|world)\.png$/i.test(u);
