// Pairing a Solana Breakpoint badge with a Sesame agent, so the badge can ask the agent for real
// bets. The badge never holds a key: it asks, Sesame's server places the bet with the agent's key,
// and the agent's Swig wallet refuses anything over the daily budget on Solana. (No new pairings while REAL_AGENTS is off.)
//
//   1. The badge asks for a code (a signed badge request) and shows it as a QR code.
//   2. The owner opens it on their phone, signed in to Sesame, sets a 4-digit PIN and pairs. The
//      country is checked here, from the phone's own connection.
//   3. Each bet from the badge carries the PIN. Five wrong PINs end the pairing.
//   4. A pairing lasts 24 hours. The badge's requests reach us from the badge server, not from
//      where the person is, so pairing again each day is how the country check stays current.

import 'server-only';
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { kvClaim, kvDel, kvGet, kvSet } from '@/lib/x/kv';

export const CODE_MS = 10 * 60_000;
export const PAIR_MS = 24 * 3_600_000;
export const MAX_FAILS = 5;
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export interface PairCode { user: string; badge: string; until: number }
export interface BadgeLink {
  owner: string; badge: string; user: string; at: number; until: number;
  country: string | null; pin: { salt: string; hash: string }; fails: number;
}

export interface PairStore {
  get: <T>(key: string) => Promise<T | null>;
  set: (key: string, v: unknown) => Promise<void>;
  del: (key: string) => Promise<void>;
  claim: (key: string, v: unknown) => Promise<boolean>;
}
export const kvStore: PairStore = { get: kvGet, set: kvSet, del: kvDel, claim: kvClaim };

const codeKey = (c: string) => `badge:code:${c}`;
const linkKey = (user: string) => `badge:link:${user}`;

export const validPin = (p: unknown): p is string => typeof p === 'string' && /^\d{4}$/.test(p);
export const validCode = (c: unknown): c is string => typeof c === 'string' && new RegExp(`^[${ALPHABET}]{8}$`).test(c);

function hashPin(pin: string, salt = randomBytes(16).toString('base64')) {
  return { salt, hash: scryptSync(pin, Buffer.from(salt, 'base64'), 32).toString('base64') };
}
function pinMatches(pin: string, p: BadgeLink['pin']): boolean {
  const a = Buffer.from(hashPin(pin, p.salt).hash, 'base64'), b = Buffer.from(p.hash, 'base64');
  return a.length === b.length && timingSafeEqual(a, b);
}

/** A new pairing code for this badge, good for 10 minutes. */
export async function newCode(caller: { badge: string; user: string }, store = kvStore, now = Date.now()): Promise<{ code: string; until: number }> {
  for (let i = 0; i < 5; i++) {
    const bytes = randomBytes(8);
    const code = Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join('');
    const rec: PairCode = { user: caller.user, badge: caller.badge, until: now + CODE_MS };
    if (await store.claim(codeKey(code), rec)) return { code, until: rec.until };
  }
  throw new Error('no free code');
}

/** What a code points at, while it is still good. */
export async function readCode(code: string, store = kvStore, now = Date.now()): Promise<PairCode | null> {
  const c = await store.get<PairCode>(codeKey(code));
  return c && c.until > now ? c : null;
}

/** Pairs the badge behind `code` with `owner`'s agent. The code is used up either way. */
export async function pair(code: string, owner: string, pin: string, country: string | null, store = kvStore, now = Date.now()): Promise<BadgeLink | null> {
  const c = await readCode(code, store, now);
  if (!c || !(await store.claim(`badge:used:${code}`, { at: now }))) return null;
  await store.del(codeKey(code));
  const link: BadgeLink = { owner, badge: c.badge, user: c.user, at: now, until: now + PAIR_MS, country, pin: hashPin(pin), fails: 0 };
  await store.set(linkKey(c.user), link);
  return link;
}

/** The badge owner's pairing, while it is good and for this badge. */
export async function linkOf(caller: { badge: string; user: string }, store = kvStore, now = Date.now()): Promise<BadgeLink | null> {
  const l = await store.get<BadgeLink>(linkKey(caller.user));
  if (!l) return null;
  if (l.until <= now) { await store.del(linkKey(caller.user)); return null; }
  return l.badge === caller.badge ? l : null;
}

export type PinCheck = { ok: true; link: BadgeLink } | { ok: false; why: string; ended?: boolean };

/** Checks a bet's PIN. Five wrong in a row end the pairing. */
export async function checkPin(caller: { badge: string; user: string }, pin: unknown, store = kvStore, now = Date.now()): Promise<PinCheck> {
  const l = await linkOf(caller, store, now);
  if (!l) return { ok: false, why: 'This badge is not paired. Pair it again from the Agent tab.', ended: true };
  if (validPin(pin) && pinMatches(pin, l.pin)) {
    if (l.fails) await store.set(linkKey(caller.user), { ...l, fails: 0 });
    return { ok: true, link: l };
  }
  const fails = l.fails + 1;
  if (fails >= MAX_FAILS) {
    await store.del(linkKey(caller.user));
    return { ok: false, why: 'Wrong PIN five times. The pairing has ended.', ended: true };
  }
  await store.set(linkKey(caller.user), { ...l, fails });
  return { ok: false, why: `Wrong PIN. ${MAX_FAILS - fails} tries left.` };
}

export async function unpair(user: string, store = kvStore): Promise<void> {
  await store.del(linkKey(user));
}
