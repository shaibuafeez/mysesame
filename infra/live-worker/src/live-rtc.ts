// The relay for a live room's picture and sound: Cloudflare Realtime (its "serverless SFU").
//
// The caller's browser sends their camera and microphone to the relay ONCE. Every viewer's browser
// pulls them from the relay. So the caller's upload does not grow with the audience, nobody's
// browser connects to anybody else's (no viewer and no caller learns another's network address),
// and a viewer behind a strict network still reaches a public server.
//
// This file is the worker's side of that: four calls to the relay's API, made with the app's
// secret, which never leaves the worker. Nothing here needs the worker's runtime, so the site's
// tests exercise it directly (lib/live/rtc-relay.test.ts).
//
//   publish      the caller's offer        -> a session, and the relay's answer
//   subscribe    the caller's session      -> a session for one viewer, and the relay's offer
//   answer       that viewer's answer      -> the picture flows
//   closeTracks  a session's tracks        -> nothing more flows from it or to it
//
// API: https://developers.cloudflare.com/realtime/sfu/https-api/

export interface RtcEnv {
  REALTIME_SFU_APP_ID?: string;
  REALTIME_SFU_APP_SECRET?: string;
  /** Optional: a TURN key, for viewers whose network blocks everything but web traffic. */
  REALTIME_TURN_KEY_ID?: string;
  REALTIME_TURN_KEY_TOKEN?: string;
}

export interface IceServer { urls: string | string[]; username?: string; credential?: string }
/** One thing the caller sends. `mid` is its slot in the caller's own session, which is how it is closed. */
export interface CastTrack { trackName: string; kind: 'audio' | 'video'; mid: string }
/** What a room is sending right now: the caller's session on the relay and the tracks in it. */
export interface Cast { sessionId: string; tracks: CastTrack[]; at: number }
type Sdp = { type: 'offer' | 'answer'; sdp: string };
type Fetch = typeof fetch;

const API = 'https://rtc.live.cloudflare.com/v1';
const STUN: IceServer = { urls: 'stun:stun.cloudflare.com:3478' };
const SDP_MAX = 60_000;

export const relayOn = (env: RtcEnv) => !!env.REALTIME_SFU_APP_ID && !!env.REALTIME_SFU_APP_SECRET;
export const isSessionId = (s: unknown): s is string => typeof s === 'string' && /^[0-9a-f]{16,64}$/i.test(s);
const isSdp = (s: unknown): s is string => typeof s === 'string' && s.startsWith('v=0') && s.length < SDP_MAX;
const isTrackName = (s: unknown): s is string => typeof s === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(s);
const isMid = (s: unknown): s is string => typeof s === 'string' && /^[0-9a-zA-Z]{1,16}$/.test(s);

/** What went wrong at the relay, in words safe to show. The relay's own text stays in the logs. */
export class RelayError extends Error {
  constructor(public code: 'off' | 'bad-request' | 'refused' | 'unreachable', detail = '') { super(detail || code); }
}

async function sfu(env: RtcEnv, path: string, method: 'POST' | 'PUT', body: unknown, f: Fetch, perTrackErrorsAreFine = false): Promise<Record<string, unknown>> {
  if (!relayOn(env)) throw new RelayError('off');
  let r: Response;
  try {
    r = await f(`${API}/apps/${env.REALTIME_SFU_APP_ID}${path}`, {
      method, headers: { authorization: `Bearer ${env.REALTIME_SFU_APP_SECRET}`, 'content-type': 'application/json' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  } catch (e) { throw new RelayError('unreachable', String(e).slice(0, 160)); }
  const j = (await r.json().catch(() => null)) as Record<string, unknown> | null;
  if (!r.ok || !j) throw new RelayError(r.status >= 500 ? 'unreachable' : 'refused', `${r.status} ${String(j?.errorDescription ?? j?.errorCode ?? '').slice(0, 160)}`);
  if (j.errorCode) throw new RelayError('refused', `${String(j.errorCode)} ${String(j.errorDescription ?? '').slice(0, 160)}`);
  // A track can be refused on its own while the call as a whole answers 200.
  const bad = !perTrackErrorsAreFine && Array.isArray(j.tracks) ? (j.tracks as Record<string, unknown>[]).find((t) => t.errorCode) : null;
  if (bad) throw new RelayError('refused', `${String(bad.errorCode)} ${String(bad.errorDescription ?? '').slice(0, 160)}`);
  return j;
}

/** The caller sends their camera and microphone: a new session on the relay, and its answer. */
export async function publish(env: RtcEnv, offerSdp: unknown, tracks: unknown, f: Fetch = fetch): Promise<{ cast: Cast; answer: Sdp }> {
  if (!relayOn(env)) throw new RelayError('off');
  const list = Array.isArray(tracks) ? (tracks as Record<string, unknown>[]) : [];
  if (!isSdp(offerSdp) || list.length < 1 || list.length > 2) throw new RelayError('bad-request');
  const local = list.map((t) => ({ mid: String(t.mid ?? ''), trackName: t.trackName, kind: t.kind === 'audio' ? 'audio' as const : 'video' as const }));
  if (local.some((t) => !isMid(t.mid) || !isTrackName(t.trackName))) throw new RelayError('bad-request');
  const s = await sfu(env, '/sessions/new', 'POST', undefined, f);
  if (!isSessionId(s.sessionId)) throw new RelayError('refused', 'no session id');
  const r = await sfu(env, `/sessions/${s.sessionId}/tracks/new`, 'POST', {
    sessionDescription: { type: 'offer', sdp: offerSdp },
    tracks: local.map((t) => ({ location: 'local', mid: t.mid, trackName: t.trackName })),
  }, f);
  const ans = r.sessionDescription as Sdp | undefined;
  if (!ans || ans.type !== 'answer' || !isSdp(ans.sdp)) throw new RelayError('refused', 'no answer');
  return { cast: { sessionId: s.sessionId, tracks: local.map((t) => ({ trackName: t.trackName as string, kind: t.kind, mid: t.mid })), at: Date.now() }, answer: ans };
}

/** One viewer pulls what the caller is sending: a session of their own, and the relay's offer. */
export async function subscribe(env: RtcEnv, cast: Cast, f: Fetch = fetch): Promise<{ sessionId: string; offer: Sdp; mids: string[] }> {
  if (!relayOn(env)) throw new RelayError('off');
  if (!isSessionId(cast.sessionId) || !cast.tracks.length) throw new RelayError('bad-request');
  const s = await sfu(env, '/sessions/new', 'POST', undefined, f);
  if (!isSessionId(s.sessionId)) throw new RelayError('refused', 'no session id');
  const r = await sfu(env, `/sessions/${s.sessionId}/tracks/new`, 'POST', {
    tracks: cast.tracks.map((t) => ({ location: 'remote', sessionId: cast.sessionId, trackName: t.trackName })),
  }, f);
  const offer = r.sessionDescription as Sdp | undefined;
  if (!offer || offer.type !== 'offer' || !isSdp(offer.sdp)) throw new RelayError('refused', 'no offer');
  // The slots the relay gave this viewer, kept so the room can close them when the viewer leaves.
  const mids = (Array.isArray(r.tracks) ? (r.tracks as Record<string, unknown>[]) : []).map((t) => t.mid).filter(isMid);
  return { sessionId: s.sessionId, offer, mids };
}

/** The viewer's answer to the relay's offer. After this the picture flows. */
export async function answer(env: RtcEnv, sessionId: unknown, sdp: unknown, f: Fetch = fetch): Promise<void> {
  if (!relayOn(env)) throw new RelayError('off');
  if (!isSessionId(sessionId) || !isSdp(sdp)) throw new RelayError('bad-request');
  await sfu(env, `/sessions/${sessionId}/renegotiate`, 'PUT', { sessionDescription: { type: 'answer', sdp } }, f);
}

/** Stops tracks at the relay itself, whatever the browser at the other end goes on doing: a
 *  viewer's when they leave the room, the caller's when a stream ends or is stopped. A track that
 *  is already gone is not an error. */
export async function closeTracks(env: RtcEnv, sessionId: unknown, mids: unknown, f: Fetch = fetch): Promise<void> {
  if (!relayOn(env)) throw new RelayError('off');
  const list = Array.isArray(mids) ? mids.filter(isMid) : [];
  if (!isSessionId(sessionId) || !list.length) throw new RelayError('bad-request');
  await sfu(env, `/sessions/${sessionId}/tracks/close`, 'PUT', { tracks: list.map((mid) => ({ mid })), force: true }, f, true);
}

/** Where a browser should look for a way out of its network. With a TURN key set this includes
 *  short-lived relay addresses for networks that only let web traffic through; without one it is
 *  the public address finder alone, which is enough for most phones and homes. */
export async function iceServers(env: RtcEnv, f: Fetch = fetch): Promise<IceServer[]> {
  if (!env.REALTIME_TURN_KEY_ID || !env.REALTIME_TURN_KEY_TOKEN) return [STUN];
  try {
    const r = await f(`${API}/turn/keys/${env.REALTIME_TURN_KEY_ID}/credentials/generate-ice-servers`, {
      method: 'POST', headers: { authorization: `Bearer ${env.REALTIME_TURN_KEY_TOKEN}`, 'content-type': 'application/json' },
      body: JSON.stringify({ ttl: 6 * 3600 }),
    });
    const j = (await r.json().catch(() => null)) as { iceServers?: IceServer[] } | null;
    if (!r.ok || !Array.isArray(j?.iceServers) || !j.iceServers.length) return [STUN];
    // Browsers often block port 53, and a blocked address only slows the connection down.
    return j.iceServers.map((s) => ({ ...s, urls: (Array.isArray(s.urls) ? s.urls : [s.urls]).filter((u) => !/:53(\?|$)/.test(u)) })).filter((s) => s.urls.length);
  } catch { return [STUN]; }
}
