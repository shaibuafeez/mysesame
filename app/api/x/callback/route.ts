// Where X sends people back after they approve. Two kinds of sign-in end here:
//   a person linking their own X account to their Sesame agent (started from the Agent page), and
//   the relay account itself being signed in (started with the admin key, once).
// The attempt is looked up by its one-time state; an unknown or old state gets nothing.

import { NextResponse } from 'next/server';
import { exchangeCode, me } from '@/lib/x/api';
import { SITE, X, xOn } from '@/lib/x/config';
import { kvDel, kvGet, kvSet } from '@/lib/x/kv';
import { getAgent, logEvent, seal, updateAgent } from '@/lib/agent/store';
import type { Relay } from '@/lib/x/run';

export const dynamic = 'force-dynamic';

interface Attempt { kind: 'user' | 'relay'; owner?: string; verifier: string; at: number; ret?: string }
// Back to where the person started: a game page when they linked from one, the agent page otherwise.
const RET = /^\/gameday\/[A-Za-z0-9_-]{1,120}$/;
const back = (q: string, ret?: string) => NextResponse.redirect(`${SITE}${ret && RET.test(ret) ? ret : '/gameday/agent/connect'}?x=${q}`);
const text = (s: string, status = 200) => new NextResponse(s, { status, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' } });

export async function GET(req: Request) {
  const u = new URL(req.url);
  const state = u.searchParams.get('state') ?? '', code = u.searchParams.get('code') ?? '';
  if (!xOn() || !/^[\w-]{10,60}$/.test(state)) return back('failed');
  const key = `x:auth:${state}`;
  const a = await kvGet<Attempt>(key);
  await kvDel(key);                                                     // one use only
  if (!a || Date.now() - a.at > 10 * 60_000) return back('expired');
  if (!code) return a.kind === 'relay' ? text('X sign-in was cancelled.', 400) : back('cancelled', a.ret);

  try {
    const t = await exchangeCode(code, a.verifier);
    const who = await me(t.access_token);

    if (a.kind === 'relay') {
      if (who.username.toLowerCase() !== X.relayHandle.toLowerCase()) return text(`Signed in as @${who.username}. Sign in as @${X.relayHandle} instead.`, 400);
      if (!t.refresh_token) return text('X gave no refresh token. The app needs the offline.access scope.', 400);
      const prev = await kvGet<Relay>('x:relay');
      await kvSet('x:relay', { id: who.id, handle: who.username, refresh: await seal(Buffer.from(t.refresh_token, 'utf8')), sinceId: prev?.id === who.id ? prev.sinceId : null } satisfies Relay);
      return text(`Bet from X is on. Sesame reads posts at @${who.username}.`);
    }

    const owner = a.owner!;
    // One X account, one agent: linking it here unlinks it anywhere else.
    const prev = await kvGet<{ owner: string }>(`x:user:${who.id}`);
    if (prev && prev.owner !== owner) await updateAgent(prev.owner, (r) => { if (r.x?.id === who.id) r.x = null; });
    const mine = await getAgent(owner);
    if (mine.x && mine.x.id !== who.id) await kvDel(`x:user:${mine.x.id}`);
    await kvSet(`x:user:${who.id}`, { owner, handle: who.username });
    await updateAgent(owner, (r) => { r.x = { id: who.id, handle: who.username, at: Date.now() }; logEvent(r, 'app', `X linked: @${who.username}`); });
    return back('linked', a.ret);
  } catch (e) {
    console.error('[x] callback', e instanceof Error ? e.message : e);
    return a.kind === 'relay' ? text('X sign-in failed. Check the client id, the callback address and the scopes.', 502) : back('failed', a.ret);
  }
}
