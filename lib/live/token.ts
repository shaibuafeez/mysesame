// Passes for live rooms: who somebody is, signed by this site after a wallet sign-in. The room worker
// (infra/live-worker/src/live-token.ts) checks the signature with the same LIVE_KEY and never takes
// a name or a wallet from anything a browser sends it.
import { createHmac } from 'node:crypto';

export interface LiveClaim { r: 'host' | 'viewer'; w: string; n: string }

const SIX_HOURS = 6 * 3_600_000;

export const liveOn = () => !!process.env.LIVE_KEY && !!process.env.NEXT_PUBLIC_LIVE_URL;

/** A signed pass for this claim, or null when live rooms are not switched on here. */
export function signLiveToken(claim: LiveClaim, ttlMs = SIX_HOURS): string | null {
  const key = process.env.LIVE_KEY;
  if (!key) return null;
  const body = Buffer.from(JSON.stringify({ ...claim, x: Date.now() + ttlMs })).toString('base64url');
  return `${body}.${createHmac('sha256', key).update(body).digest('hex')}`;
}
