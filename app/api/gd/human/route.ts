import { NextResponse } from 'next/server';
import { signRequest } from '@worldcoin/idkit/signing';
import { hashSignal } from '@worldcoin/idkit/hashing';
import { ownerOf } from '@/lib/agent/auth';
import { addHuman, isHuman } from '@/lib/gd/human';
import { WORLD, worldOn } from '@/lib/gd/world';
import { noStore } from '../_shared';

export const dynamic = 'force-dynamic';

const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: noStore });

/** GET: whether you are verified, and a freshly signed request for World ID if you are not.
 *  Needs the website's sign-in (Authorization: Bearer). */
export async function GET(req: Request) {
  if (!worldOn()) return json({ on: false });
  const who = await ownerOf(req);
  if (!who || who.kind !== 'web') return json({ error: 'Sign in first.' }, 401);
  if (await isHuman(who.owner)) return json({ on: true, human: true });
  const s = signRequest({ signingKeyHex: process.env.WORLD_RP_SIGNING_KEY!, action: WORLD.action, ttl: 300 });
  return json({
    on: true, human: false, appId: WORLD.appId, action: WORLD.action, environment: WORLD.environment, signal: who.owner,
    rpContext: { rp_id: WORLD.rpId, nonce: s.nonce, created_at: s.createdAt, expires_at: s.expiresAt, signature: s.sig },
  });
}

/** POST: the proof from World ID, checked by World's own verifier, then kept: one person, one wallet. */
export async function POST(req: Request) {
  if (!worldOn()) return json({ error: 'World ID is not set up here.' }, 404);
  const who = await ownerOf(req);
  if (!who || who.kind !== 'web') return json({ error: 'Sign in first.' }, 401);
  const proof = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!proof || typeof proof !== 'object') return json({ error: 'No proof.' }, 400);
  // The proof must be made for this wallet: its signal is the wallet address.
  const items = (Array.isArray(proof.responses) ? proof.responses : [proof]) as Record<string, unknown>[];
  const want = hashSignal(who.owner);
  if (items.some((r) => typeof r.signal_hash === 'string' && r.signal_hash.toLowerCase() !== want.toLowerCase())) return json({ error: 'That proof was made for another account.' }, 400);
  if (typeof proof.environment === 'string' && proof.environment !== WORLD.environment) return json({ error: 'That proof is from a test environment.' }, 400);

  const r = await fetch(`https://developer.world.org/api/v4/verify/${encodeURIComponent(WORLD.rpId)}`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(proof), signal: AbortSignal.timeout(15_000),
  }).catch(() => null);
  const j = (r ? await r.json().catch(() => null) : null) as { success?: boolean; nullifier?: string; detail?: string; code?: string } | null;
  if (!r || !r.ok || !j?.success || !j.nullifier) {
    console.error('[world] verify failed', r?.status, j?.code ?? j?.detail ?? '');
    return json({ error: 'World ID could not confirm that. Try again.' }, 400);
  }
  const level = String(items[0]?.identifier ?? items[0]?.verification_level ?? 'world_id');
  const saved = await addHuman(who.owner, String(j.nullifier).toLowerCase(), level);
  if (saved === 'taken') return json({ error: 'This person already verified another account.' }, 409);
  return json({ ok: true });
}
