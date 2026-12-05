// Which venue an id belongs to, from its shape alone. World's tickers start "WX" (WXNBA-25DEC05LALBOS);
// Jupiter Predict's mirror Polymarket and start "POLY-" (event POLY-1496344, market POLY-7539468-0).
// World is the default: anything that is not plainly Jupiter's goes to World. No secrets, so the
// browser can use it too.
export type VenueName = 'world' | 'jupiter';

export const venueOf = (id: string | null | undefined): VenueName => (id && /^POLY-\d/.test(id) ? 'jupiter' : 'world');
export const isJupiterId = (id: string | null | undefined) => venueOf(id) === 'jupiter';
