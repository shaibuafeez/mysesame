import { NextResponse } from 'next/server';
import { newCode } from '@/lib/badgePair';
import { BADGE_ORIGIN } from '@/lib/badgeVerify';
import { ok, signed } from '../_badge';

// The badge asks for a pairing code and shows it as a QR code. The owner opens it on their phone,
// signed in to Sesame, and pairs there (/gameday/agent/badge, the agent route's badge-pair).
export const dynamic = 'force-dynamic';
export const preferredRegion = ['lhr1', 'fra1', 'cdg1'];

export async function POST(req: Request) {
  const s = await signed(req);
  if (s instanceof NextResponse) return s;
  const { code, until } = await newCode(s.who);
  return ok({ code, url: `${BADGE_ORIGIN}/gameday/agent/badge?c=${code}`, exp: Math.floor(until / 1000) });
}
