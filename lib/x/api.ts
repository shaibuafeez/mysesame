// X's API, as little of it as bet-from-X needs: sign-in (OAuth 2.0 with PKCE), who signed in, the
// relay account's mentions, and a reply. No library: five HTTPS calls.

import 'server-only';
import { createHash, randomBytes } from 'node:crypto';
import { CALLBACK, X } from './config';

const API = 'https://api.x.com/2';

export class XError extends Error { constructor(message: string, public status = 502) { super(message); } }

export const USER_SCOPES = 'users.read tweet.read';
// `media` lets the relay account attach a picture (the person's own card) to its replies.
export const RELAY_SCOPES = 'users.read tweet.read tweet.write offline.access media';

/** A sign-in attempt: the page to send the person to, and what to remember until they come back. */
export function startAuth(scopes: string) {
  const state = randomBytes(18).toString('base64url');
  const verifier = randomBytes(40).toString('base64url');
  const challenge = createHash('sha256').update(verifier).digest('base64url');
  const q = new URLSearchParams({ response_type: 'code', client_id: X.clientId, redirect_uri: CALLBACK, scope: scopes, state, code_challenge: challenge, code_challenge_method: 'S256' });
  return { state, verifier, url: `https://x.com/i/oauth2/authorize?${q}` };
}

interface Tokens { access_token: string; refresh_token?: string; expires_in?: number }
async function token(body: Record<string, string>): Promise<Tokens> {
  const headers: Record<string, string> = { 'content-type': 'application/x-www-form-urlencoded' };
  if (X.clientSecret) headers.authorization = `Basic ${Buffer.from(`${X.clientId}:${X.clientSecret}`).toString('base64')}`;
  const r = await fetch(`${API}/oauth2/token`, { method: 'POST', headers, body: new URLSearchParams({ client_id: X.clientId, ...body }), signal: AbortSignal.timeout(12_000) });
  if (!r.ok) throw new XError(`X did not accept the sign-in (${r.status}).`, 401);
  return (await r.json()) as Tokens;
}
export const exchangeCode = (code: string, verifier: string) => token({ grant_type: 'authorization_code', code, redirect_uri: CALLBACK, code_verifier: verifier });
export const refresh = (refreshToken: string) => token({ grant_type: 'refresh_token', refresh_token: refreshToken });

async function call<T>(access: string, path: string, init: RequestInit = {}): Promise<T> {
  const r = await fetch(`${API}${path}`, { ...init, headers: { authorization: `Bearer ${access}`, ...(init.body ? { 'content-type': 'application/json' } : {}) }, signal: AbortSignal.timeout(12_000) });
  if (!r.ok) throw new XError(`X answered ${r.status} for ${path.split('?')[0]}.`, r.status);
  return (await r.json()) as T;
}

export const me = async (access: string) => (await call<{ data: { id: string; username: string } }>(access, '/users/me')).data;

export interface Mention { id: string; text: string; authorId: string; createdAt: number; isRepost: boolean; conversationId?: string | null; urls?: string[]; handle?: string | null; avatar?: string | null }
/** Posts that mention the relay account, oldest first, after `sinceId` when there is one. */
export async function mentions(access: string, relayId: string, sinceId: string | null): Promise<Mention[]> {
  const q = new URLSearchParams({ max_results: '50', 'tweet.fields': 'created_at,author_id,referenced_tweets,conversation_id,entities', expansions: 'author_id', 'user.fields': 'username,profile_image_url' });
  if (sinceId) q.set('since_id', sinceId);
  const j = await call<{ data?: { id: string; text: string; author_id: string; created_at: string; referenced_tweets?: { type: string }[]; conversation_id?: string; entities?: { urls?: { expanded_url?: string; unwound_url?: string }[] } }[]; includes?: { users?: { id: string; username: string; profile_image_url?: string }[] } }>(access, `/users/${relayId}/mentions?${q}`);
  const people = new Map((j.includes?.users ?? []).map((u) => [u.id, u]));
  return (j.data ?? []).map((t) => ({ id: t.id, handle: people.get(t.author_id)?.username ?? null, avatar: people.get(t.author_id)?.profile_image_url ?? null, text: t.text, authorId: t.author_id, createdAt: Date.parse(t.created_at), isRepost: !!t.referenced_tweets?.some((x) => x.type === 'retweeted'), conversationId: t.conversation_id ?? null, urls: (t.entities?.urls ?? []).map((u) => u.unwound_url ?? u.expanded_url ?? '').filter(Boolean) }))
    .sort((a, b) => (BigInt(a.id) < BigInt(b.id) ? -1 : 1));
}

export const reply = (access: string, toId: string, text: string, mediaId?: string | null) =>
  call<{ data: { id: string } }>(access, '/tweets', { method: 'POST', body: JSON.stringify({ text: text.slice(0, 275), reply: { in_reply_to_tweet_id: toId }, ...(mediaId ? { media: { media_ids: [mediaId] } } : {}) }) });

/** Uploads one picture (PNG, under 5 MB) and gives back its id, to attach to a post. */
export async function upload(access: string, png: Buffer): Promise<string> {
  const j = await call<{ data?: { id?: string } }>(access, '/media/upload', { method: 'POST', body: JSON.stringify({ media: png.toString('base64'), media_category: 'tweet_image' }) });
  if (!j.data?.id) throw new XError('X took the picture but gave no id.');
  return j.data.id;
}

/** One post by its id: who wrote it and the links in it. Used to find the card a thread started from. */
export async function post(access: string, id: string): Promise<Mention | null> {
  const q = new URLSearchParams({ 'tweet.fields': 'created_at,author_id,conversation_id,entities' });
  const j = await call<{ data?: { id: string; text: string; author_id: string; created_at: string; conversation_id?: string; entities?: { urls?: { expanded_url?: string; unwound_url?: string }[] } } }>(access, `/tweets/${encodeURIComponent(id)}?${q}`).catch((e) => { console.error('[x] reading a post failed:', e instanceof Error ? e.message : e); return null; });
  const t = j?.data;
  return t ? { id: t.id, text: t.text, authorId: t.author_id, createdAt: Date.parse(t.created_at), isRepost: false, conversationId: t.conversation_id ?? null, urls: (t.entities?.urls ?? []).map((u) => u.unwound_url ?? u.expanded_url ?? '').filter(Boolean) } : null;
}
