// Who is asking, for requests from the Sesame badge app. The badge server makes every request for a
// badge app and signs who sent it (docs: solana-os docs/LUA_API.md, "What your server receives"):
// the app, the badge, the badge owner's user id, the time and a fresh request id, over the method,
// the URL and the body's SHA-256. We check that signature with the badge server's published key,
// that the app is ours, that the time is within a minute, and that the request id is new.
//
// It proves which badge and owner sent the request through our app id, not that our exact code
// sent it: anyone can run a script under our app id on their own badge. So everything a badge may
// do is decided here, on the server.

import 'server-only';
import { createHash, createPublicKey, verify, type KeyObject } from 'node:crypto';
import { kvClaim } from '@/lib/x/kv';

export const BADGE_SERVER = 'https://badge-api.solana.com';
/** Our app's id in the badge App Store. */
export const BADGE_APP = process.env.BADGE_APP_ID || 'sesame';
/** The address the badge calls (the app's `hosts`): the signed URL is built on it, whatever host
 *  or proxy the request came through. */
export const BADGE_ORIGIN = 'https://mysesame.app';

const SPKI_ED25519 = Buffer.from('302a300506032b6570032100', 'hex');
export const keyFromRaw = (raw: Buffer): KeyObject => createPublicKey({ key: Buffer.concat([SPKI_ED25519, raw]), format: 'der', type: 'spki' });

const keys = new Map<string, KeyObject>();
let fetching: Promise<void> | null = null;
let fetchedAt = 0;

/** The badge server's signing key by id; fetched again (at most once a minute) for an id we lack. */
async function serverKey(id: string): Promise<KeyObject | null> {
  if (!keys.has(id) && !fetching && Date.now() - fetchedAt > 60_000) {
    fetchedAt = Date.now();
    fetching = (async () => {
      const r = await fetch(`${BADGE_SERVER}/api/http/key`, { signal: AbortSignal.timeout(5_000) });
      const k = (await r.json()) as { id?: string; alg?: string; key?: string };
      if (typeof k.id !== 'string' || k.alg !== 'Ed25519' || typeof k.key !== 'string') throw new Error('bad key answer');
      const raw = Buffer.from(k.key, 'base64');
      if (raw.length !== 32) throw new Error('bad key length');
      keys.set(k.id, keyFromRaw(raw));
    })()
      .catch((e) => { fetchedAt = 0; console.error('[badge] key fetch failed:', e instanceof Error ? e.message : e); })
      .finally(() => { fetching = null; });
  }
  if (!keys.has(id) && fetching) await fetching;
  return keys.get(id) ?? null;
}

export interface BadgeCaller { badge: string; user: string }
export interface VerifyDeps {
  key: (id: string) => Promise<KeyObject | null>;
  /** True the first time a request id is seen. */
  fresh: (requestId: string) => Promise<boolean>;
  now: () => number;
}
const realDeps: VerifyDeps = {
  key: serverKey,
  fresh: (id) => kvClaim(`badge:rq:${id}`, { at: Date.now() }),
  now: () => Date.now(),
};

/** The text the badge server signs: nine lines joined with "\n". */
export function signedText(method: string, url: string, body: string, h: (n: string) => string): string {
  const hash = createHash('sha256').update(body, 'utf8').digest('hex');
  return ['badge-http-v1', method, url, hash, h('x-badge-app'), h('x-badge-id'), h('x-badge-user'), h('x-badge-time'), h('x-badge-request')].join('\n');
}

/**
 * The badge and owner behind a request from our app, or null. `body` is the raw body as sent.
 * `once` also refuses a request id seen before: for requests that change something (a bet, a
 * pairing). Read-only polls skip it, so they do not leave a row each; the 60 s window still holds.
 */
export async function fromBadge(req: Request, body: string, deps: VerifyDeps = realDeps, once = true): Promise<BadgeCaller | null> {
  const h = (n: string) => req.headers.get(n) ?? '';
  const time = Number(h('x-badge-time'));
  const id = h('x-badge-request');
  const badge = h('x-badge-id'), user = h('x-badge-user');
  if (h('x-badge-app') !== BADGE_APP || !id || !badge || !user || !(Math.abs(deps.now() - time) < 60_000)) return null;
  const key = await deps.key(h('x-badge-key'));
  if (!key) return null;
  const u = new URL(req.url);
  const url = `${BADGE_ORIGIN}${u.pathname}${u.search}`;
  let ok = false;
  try { ok = verify(null, Buffer.from(signedText(req.method, url, body, h), 'utf8'), key, Buffer.from(h('x-badge-signature'), 'base64')); } catch { ok = false; }
  if (!ok) return null;
  if (once && !(await deps.fresh(id))) return null; // a replay
  return { badge, user };
}
