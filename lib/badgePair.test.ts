import { generateKeyPairSync, sign } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
vi.mock('server-only', () => ({}));
vi.mock('@/lib/x/kv', () => ({ kvGet: vi.fn(), kvSet: vi.fn(), kvDel: vi.fn(), kvClaim: vi.fn() }));
import { checkPin, linkOf, MAX_FAILS, newCode, pair, PAIR_MS, readCode, validCode, type PairStore } from './badgePair';
import { BADGE_APP, fromBadge, signedText, type VerifyDeps } from './badgeVerify';

function memStore(): PairStore & { all: Map<string, unknown> } {
  const all = new Map<string, unknown>();
  return {
    all,
    get: async <T,>(k: string) => (all.has(k) ? (structuredClone(all.get(k)) as T) : null),
    set: async (k, v) => { all.set(k, structuredClone(v)); },
    del: async (k) => { all.delete(k); },
    claim: async (k, v) => { if (all.has(k)) return false; all.set(k, v); return true; },
  };
}

const ME = { badge: '7K2Q9M', user: 'user-1' };
const NOW = Date.UTC(2026, 11, 18, 12);

describe('badge pairing', () => {
  it('pairs once with a fresh code, for 24 hours, on that badge only', async () => {
    const st = memStore();
    const { code } = await newCode(ME, st, NOW);
    expect(validCode(code)).toBe(true);
    expect(await readCode(code, st, NOW)).toMatchObject(ME);

    const link = await pair(code, 'OwnerWallet', '4821', 'GB', st, NOW + 60_000);
    expect(link).toMatchObject({ owner: 'OwnerWallet', badge: ME.badge, user: ME.user, country: 'GB' });
    expect(JSON.stringify(st.all.get(`badge:link:${ME.user}`))).not.toContain('4821'); // only a hash is kept
    expect(await pair(code, 'SomeoneElse', '0000', 'GB', st, NOW + 61_000)).toBeNull(); // a code works once

    expect(await linkOf(ME, st, NOW + 60_000 + PAIR_MS - 1)).not.toBeNull();
    expect(await linkOf({ ...ME, badge: 'OTHER1' }, st, NOW + 120_000)).toBeNull();
    expect(await linkOf(ME, st, NOW + 60_000 + PAIR_MS)).toBeNull(); // ran out
  });

  it('refuses a code after 10 minutes', async () => {
    const st = memStore();
    const { code } = await newCode(ME, st, NOW);
    expect(await pair(code, 'OwnerWallet', '4821', null, st, NOW + 10 * 60_000)).toBeNull();
  });

  it('ends the pairing after five wrong PINs, and a right PIN resets the count', async () => {
    const st = memStore();
    const { code } = await newCode(ME, st, NOW);
    await pair(code, 'OwnerWallet', '4821', 'GB', st, NOW);
    expect(await checkPin(ME, '1111', st, NOW)).toMatchObject({ ok: false, why: 'Wrong PIN. 4 tries left.' });
    expect(await checkPin(ME, '4821', st, NOW)).toMatchObject({ ok: true });
    for (let i = 1; i < MAX_FAILS; i++) expect((await checkPin(ME, '0000', st, NOW)).ok).toBe(false);
    const last = await checkPin(ME, 1234, st, NOW);
    expect(last).toMatchObject({ ok: false, ended: true });
    expect(await checkPin(ME, '4821', st, NOW)).toMatchObject({ ok: false, ended: true });
  });
});

describe('signed badge requests', () => {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const deps = (seen = new Set<string>()): VerifyDeps => ({
    key: async (id) => (id === 'k1' ? publicKey : null),
    fresh: async (id) => { if (seen.has(id)) return false; seen.add(id); return true; },
    now: () => NOW,
  });
  function request(body: string, over: Record<string, string> = {}, url = 'https://sesame-abc.vercel.app/api/badge/me') {
    const h: Record<string, string> = {
      'x-badge-app': BADGE_APP, 'x-badge-id': ME.badge, 'x-badge-user': ME.user, 'x-badge-time': String(NOW - 2000),
      'x-badge-request': 'r1', 'x-badge-key': 'k1', ...over,
    };
    // The badge called mysesame.app; the request may reach us under another host.
    const text = signedText('POST', 'https://mysesame.app/api/badge/me', body, (n) => h[n] ?? '');
    h['x-badge-signature'] = sign(null, Buffer.from(text), privateKey).toString('base64');
    return new Request(url, { method: 'POST', headers: h, body });
  }

  it('accepts a request the badge server signed, once', async () => {
    const seen = new Set<string>();
    expect(await fromBadge(request('{}'), '{}', deps(seen))).toEqual(ME);
    expect(await fromBadge(request('{}'), '{}', deps(seen))).toBeNull(); // the same request again
    expect(await fromBadge(request('{}'), '{}', deps(seen), false)).toEqual(ME); // a read-only poll skips the replay check
  });

  it('refuses a changed body, another app, an old time or an unknown key', async () => {
    expect(await fromBadge(request('{"a":5}'), '{"a":50}', deps())).toBeNull();
    expect(await fromBadge(request('{}', { 'x-badge-app': 'snake' }), '{}', deps())).toBeNull();
    expect(await fromBadge(request('{}', { 'x-badge-time': String(NOW - 61_000) }), '{}', deps())).toBeNull();
    expect(await fromBadge(request('{}', { 'x-badge-key': 'k2' }), '{}', deps())).toBeNull();
  });

  it('refuses a request whose headers were changed after signing', async () => {
    const r = request('{}');
    const h = new Headers(r.headers);
    h.set('x-badge-user', 'someone-else');
    expect(await fromBadge(new Request(r.url, { method: 'POST', headers: h, body: '{}' }), '{}', deps())).toBeNull();
  });
});
