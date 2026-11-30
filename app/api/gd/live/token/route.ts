import { NextResponse } from 'next/server';
import { ownerOf } from '@/lib/agent/auth';
import { liveOn, signLiveToken } from '@/lib/live/token';
import { isAddress, noStore } from '../../_shared';

export const dynamic = 'force-dynamic';

/** GET /api/gd/live/token?room=<wallet> with the website's sign-in token (Authorization: Bearer):
 *  a pass for that room, as its host when the room is your own wallet. Without a sign-in: no pass,
 *  so you can watch and cheer but not chat. `on: false` when live rooms are not set up here. */
export async function GET(req: Request) {
  if (!liveOn()) return NextResponse.json({ on: false, token: null }, { headers: noStore });
  const room = new URL(req.url).searchParams.get('room');
  if (!isAddress(room)) return NextResponse.json({ error: 'Which room?' }, { status: 400, headers: noStore });
  const who = await ownerOf(req);
  if (!who || who.kind !== 'web') return NextResponse.json({ on: true, token: null, role: 'guest' }, { headers: noStore });
  const role = who.owner === room ? 'host' : 'viewer';
  const token = signLiveToken({ r: role, w: who.owner, n: `${who.owner.slice(0, 4)}…${who.owner.slice(-4)}` });
  return NextResponse.json({ on: true, token, role }, { headers: noStore });
}
