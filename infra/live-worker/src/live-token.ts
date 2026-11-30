// Who somebody is in a live room: a pass the Sesame website signs (lib/live/token.ts there) after a
// wallet sign-in, and this worker checks with the same key. Nothing a browser sends is taken as a
// name or a wallet without it.
//
//   token = base64url(json { r, w, n, x }) + "." + hex(hmac-sha256(LIVE_KEY, that base64url text))
//   r role ("host" | "viewer"), w Solana wallet, n the name shown, x when it stops being good (ms)

export type Role = 'host' | 'viewer';
export interface Claim { role: Role; name: string; wallet: string }

/** A Solana wallet address (base58). Rooms are named by their streamer's wallet. */
export const isWallet = (s: unknown): s is string => typeof s === 'string' && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(s);
/** A Jupiter Predict event or market id. */
export const isVenueId = (s: unknown): s is string => typeof s === 'string' && /^[A-Za-z0-9_-]{3,100}$/.test(s);
/** One line of plain text: no control characters, single spaces, cut to `max`. */
export const clean = (s: unknown, max: number) => String(s ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

async function hmac(key: string, msg: string): Promise<string> {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(msg)));
  return [...sig].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function unb64(s: string): string {
  const t = s.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(t + '='.repeat((4 - (t.length % 4)) % 4));
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}

/** Who a token says its bearer is, or null when it is missing, forged or out of date. */
export async function readLiveToken(key: string | undefined, token: string | null): Promise<Claim | null> {
  if (!key || !token) return null;
  const [body, mac] = token.split('.');
  if (!body || !mac || (await hmac(key, body)) !== mac) return null;
  try {
    const p = JSON.parse(unb64(body)) as { r?: string; w?: string; n?: string; x?: number };
    if (!p.x || p.x < Date.now() || !isWallet(p.w)) return null;
    return { role: p.r === 'host' ? 'host' : 'viewer', name: clean(p.n, 24) || `${p.w.slice(0, 4)}…${p.w.slice(-4)}`, wallet: p.w };
  } catch { return null; }
}
