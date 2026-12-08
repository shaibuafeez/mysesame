// Signs the relay account in, once. Open /api/x/relay-auth?key=<X_ADMIN_KEY> while logged in to X
// as the relay account (X_RELAY_HANDLE) and approve. The key keeps anyone else from doing it.

import { timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';
import { RELAY_SCOPES, startAuth } from '@/lib/x/api';
import { X, xOn } from '@/lib/x/config';
import { kvSet } from '@/lib/x/kv';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const key = new URL(req.url).searchParams.get('key') ?? '';
  const a = Buffer.from(key), b = Buffer.from(X.adminKey);
  if (!xOn() || X.adminKey.length < 16 || a.length !== b.length || !timingSafeEqual(a, b)) return new NextResponse('Not found.', { status: 404 });
  const { state, verifier, url } = startAuth(RELAY_SCOPES);
  await kvSet(`x:auth:${state}`, { kind: 'relay', verifier, at: Date.now() });
  return NextResponse.redirect(url);
}
