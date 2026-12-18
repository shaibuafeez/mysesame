// Shared by the routes the Sesame badge app calls with a signed request (lib/badgeVerify.ts).
import { NextResponse } from 'next/server';
import { fromBadge, type BadgeCaller } from '@/lib/badgeVerify';
import { noStore } from '../gd/_shared';

export const say = (error: string, status = 400, extra: Record<string, unknown> = {}) => NextResponse.json({ error, ...extra }, { status, headers: noStore });
export const ok = (data: unknown) => NextResponse.json(data, { headers: noStore });

/**
 * The badge and owner behind a signed request, and its JSON body; or the answer to send back.
 * `readOnly` for polls that change nothing: they are not checked for replays (see fromBadge).
 */
export async function signed(req: Request, readOnly = false): Promise<{ who: BadgeCaller; body: Record<string, unknown> } | NextResponse> {
  const raw = await req.text();
  if (raw.length > 2048) return say('Too big.', 413);
  const who = await fromBadge(req, raw, undefined, !readOnly);
  if (!who) return say('Open Sesame from the badge App Store.', 401);
  let body: unknown = {};
  try { body = raw ? JSON.parse(raw) : {}; } catch { return say('Bad request.'); }
  return { who, body: body && typeof body === 'object' ? (body as Record<string, unknown>) : {} };
}
