// Sesame live rooms: a bettor goes live on a game.
//
// One Durable Object per streamer (named by their wallet) holds the room: who is watching, the
// chat, the cheers, the bets the streamer announced on this stream, and what they are sending to
// the video relay. The picture and the sound never pass through here: the streamer's browser sends
// them once to Cloudflare's relay and each viewer's browser pulls them from it (src/live-rtc.ts).
// A second object, the lobby, keeps the short list of who is live right now and who may not be.
//
//   GET  /l/list                     -> { rooms: [...] }      who is live
//   GET  /l/room?w=<wallet>          -> { meta, watching }    one room, without joining it
//   GET  /l/ws?w=<wallet>[&t=<pass>] -> WebSocket             join the room
//
//   With the header x-live-admin: <LIVE_ADMIN_KEY> (the routes do not exist when no key is set):
//   GET  /l/admin/reported, GET /l/admin/reports?w=, POST /l/admin/end|block|unblock|clear?w=
//
// Settings (secrets on the deployed worker, .dev.vars locally):
//   LIVE_KEY                  the same value the Sesame site has, so this worker can read its passes
//   REALTIME_SFU_APP_ID       Cloudflare dashboard > Realtime > Serverless SFU > the app's id and
//   REALTIME_SFU_APP_SECRET   secret. Without both, rooms run with no picture and no sound.
//   REALTIME_TURN_KEY_ID / REALTIME_TURN_KEY_TOKEN   optional TURN key for strict networks
//   LIVE_ADMIN_KEY            optional: switches the /l/admin routes on
//   LIVE_MAX_PICTURE          optional: viewers per room who get the picture (300 when unset)
//
// Without a pass a person can watch and cheer, but not chat. The streamer's pass carries role
// "host" and must match the room's wallet.

import { clean, isVenueId, isWallet, readLiveToken } from './live-token';
import { answer, closeTracks, iceServers, publish, relayOn, RelayError, subscribe, type Cast, type IceServer, type RtcEnv } from './live-rtc';

export interface LiveEnv extends RtcEnv {
  LIVE: DurableObjectNamespace; LOBBY: DurableObjectNamespace; LIVE_KEY: string; LIVE_ADMIN_KEY?: string;
  LIVE_MAX_PICTURE?: string;
}

type Role = 'host' | 'viewer';
interface Who { id: string; role: Role; name: string; wallet: string | null }
interface Game { id: string; title: string }
interface Meta { key: string; title: string; game: Game | null; live: boolean; startedAt: number; endedAt: number | null; peak?: number }
interface Chat { id: string; name: string; wallet: string | null; text: string; ts: number }
/** A bet the streamer placed during the stream, announced the moment their wallet confirmed it.
 *  Jupiter stays the record; this only lets everyone see it at once. */
interface Bet { id: string; eventId: string; marketId: string; isYes: boolean; pick: string; usd: number; price: number; signature: string; ts: number }
interface Report { name: string; wallet: string | null; why: string; ts: number; startedAt: number }
interface Seat extends Who { chatAt: number; cheerAt: number; cheerN: number; subAt: number; sid: string | null; mids: string[]; reported: number }
interface Air extends Cast { camOff?: boolean; micOff?: boolean; ready?: boolean }
const shown = (c: Air | null | undefined) => (c && c.ready ? { at: c.at, video: !c.camOff && c.tracks.some((t) => t.kind === 'video'), audio: !c.micOff && c.tracks.some((t) => t.kind === 'audio') } : null);

const MAX_SOCKETS = 2000;
const CHAT_KEEP = 40;
const CHAT_GAP_MS = 1200;
const CHAT_MAX = 140;
const SUB_GAP_MS = 2500;
const MAX_PICTURE = 300;
const HOST_GRACE_MS = 75_000;
const BEAT_MS = 25_000;
const STALE_MS = 80_000;
const ICE_KEEP_MS = 30 * 60_000;

const num = (v: unknown, lo: number, hi: number) => { const n = Number(v); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : lo; };
const rid = () => crypto.randomUUID().replace(/-/g, '').slice(0, 12);
const isSig = (s: unknown): s is string => typeof s === 'string' && /^[1-9A-HJ-NP-Za-km-z]{64,90}$/.test(s);
const game = (g: unknown): Game | null => {
  const o = g as { id?: unknown; title?: unknown } | null;
  return o && isVenueId(o.id) ? { id: o.id, title: clean(o.title, 80) } : null;
};

export const liveStub = (env: LiveEnv, key: string) => env.LIVE.get(env.LIVE.idFromName(key));
export const lobbyStub = (env: LiveEnv) => env.LOBBY.get(env.LOBBY.idFromName('lobby'));

async function sameKey(a: string, b: string): Promise<boolean> {
  const enc = new TextEncoder();
  const [x, y] = await Promise.all([crypto.subtle.digest('SHA-256', enc.encode(a)), crypto.subtle.digest('SHA-256', enc.encode(b))]);
  const p = new Uint8Array(x), q = new Uint8Array(y);
  let d = 0;
  for (let i = 0; i < p.length; i++) d |= p[i] ^ q[i];
  return d === 0;
}

export async function handleLive(req: Request, env: LiveEnv, cors: Record<string, string>): Promise<Response> {
  const url = new URL(req.url);
  const json = (r: Response) => new Response(r.body, { status: r.status, headers: { ...cors, 'content-type': 'application/json', 'cache-control': 'no-store' } });
  if (url.pathname === '/l/list' && req.method === 'GET') return json(await lobbyStub(env).fetch('https://lobby/list'));
  const key = url.searchParams.get('w') ?? '';

  if (url.pathname.startsWith('/l/admin/')) {
    if (!env.LIVE_ADMIN_KEY || !(await sameKey(req.headers.get('x-live-admin') ?? '', env.LIVE_ADMIN_KEY))) return new Response('not found', { status: 404, headers: cors });
    const what = url.pathname.slice('/l/admin/'.length);
    if (what === 'reported' && req.method === 'GET') return json(await lobbyStub(env).fetch('https://lobby/reported'));
    if (!isWallet(key)) return Response.json({ error: 'bad request' }, { status: 400, headers: cors });
    if (what === 'reports' && req.method === 'GET') return json(await liveStub(env, key).fetch(`https://live/reports?w=${key}`));
    if (req.method !== 'POST') return new Response('not found', { status: 404, headers: cors });
    const lobby = (body: Record<string, string>) => lobbyStub(env).fetch('https://lobby/set', { method: 'POST', body: JSON.stringify(body) });
    if (what === 'block' || what === 'unblock') await lobby(what === 'block' ? { block: key } : { unblock: key });
    if (what === 'end' || what === 'block') return json(await liveStub(env, key).fetch(`https://live/end?w=${key}`, { method: 'POST' }));
    if (what === 'clear') await lobby({ cleared: key });
    if (what === 'unblock' || what === 'clear') return Response.json({ ok: true }, { headers: cors });
    return new Response('not found', { status: 404, headers: cors });
  }
  if (!isWallet(key)) return Response.json({ error: 'bad request' }, { status: 400, headers: cors });
  if (url.pathname === '/l/room' && req.method === 'GET') return json(await liveStub(env, key).fetch(`https://live/state?w=${key}`));
  if (url.pathname === '/l/ws') {
    if (req.headers.get('upgrade')?.toLowerCase() !== 'websocket') return new Response('expected a websocket', { status: 426, headers: cors });
    const who = await readLiveToken(env.LIVE_KEY, url.searchParams.get('t'));
    // A host pass only opens its own room.
    const role: Role = who?.role === 'host' && who.wallet === key ? 'host' : 'viewer';
    const seat = { role, name: who?.name ?? 'guest', wallet: who?.wallet ?? null };
    const headers = new Headers(req.headers);
    headers.set('x-live-who', encodeURIComponent(JSON.stringify(seat)));
    return liveStub(env, key).fetch(new Request(`https://live/ws?w=${key}`, { headers }));
  }
  return new Response('not found', { status: 404, headers: cors });
}

export class Live {
  private meta: Meta | null = null;
  private chat: Chat[] | null = null;
  private bets: Bet[] | null = null;
  private cheers: number | null = null;
  private cast: Air | null | undefined = undefined;
  private pubSeq = 0;
  private ice: { at: number; list: IceServer[] } | null = null;
  private watchTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(private state: DurableObjectState, private env: LiveEnv) {
    try { this.state.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong')); } catch { /* older runtime */ }
  }

  private async load(key: string) {
    if (!this.meta) this.meta = ((await this.state.storage.get('meta')) as Meta | undefined) ?? { key, title: '', game: null, live: false, startedAt: 0, endedAt: null };
    if (!this.chat) this.chat = ((await this.state.storage.get('chat')) as Chat[] | undefined) ?? [];
    if (!this.bets) this.bets = ((await this.state.storage.get('bets')) as Bet[] | undefined) ?? [];
    if (this.cheers == null) this.cheers = ((await this.state.storage.get('cheers')) as number | undefined) ?? 0;
    if (this.cast === undefined) this.cast = ((await this.state.storage.get('cast')) as Air | undefined) ?? null;
  }
  private seat(ws: WebSocket): Seat | null { try { return ws.deserializeAttachment() as Seat | null; } catch { return null; } }
  private keep(ws: WebSocket, seat: Seat) { try { ws.serializeAttachment(seat); } catch { /* gone */ } }
  private sockets(tag?: string) { return this.state.getWebSockets(tag); }
  private send(ws: WebSocket, m: unknown) { try { ws.send(JSON.stringify(m)); } catch { /* gone */ } }
  private all(m: unknown, except?: WebSocket) { const s = JSON.stringify(m); for (const ws of this.sockets()) if (ws !== except) { try { ws.send(s); } catch { /* gone */ } } }
  private host(): WebSocket | null { return this.sockets('host')[0] ?? null; }

  private watching() {
    const viewers = this.sockets('viewer');
    const faces: string[] = [];
    for (let i = viewers.length - 1; i >= 0 && faces.length < 3; i--) {
      const w = this.seat(viewers[i])?.wallet;
      if (w && !faces.includes(w)) faces.push(w);
    }
    return { n: viewers.length, faces };
  }
  private tellWatching() {
    if (this.watchTimer) return;
    this.watchTimer = setTimeout(() => {
      this.watchTimer = null;
      const w = this.watching();
      this.all({ t: 'watching', ...w });
      const m = this.meta;
      if (m?.live && w.n > (m.peak ?? 0)) { m.peak = w.n; void this.state.storage.put('meta', m); }
    }, 900);
  }
  private async iceList(): Promise<IceServer[]> {
    if (this.ice && Date.now() - this.ice.at < ICE_KEEP_MS) return this.ice.list;
    this.ice = { at: Date.now(), list: await iceServers(this.env) };
    return this.ice.list;
  }
  private stopAtRelay(sessionId: string | null | undefined, mids: string[] | undefined) {
    if (!sessionId || !mids?.length || !relayOn(this.env)) return;
    this.state.waitUntil(closeTracks(this.env, sessionId, mids).catch(() => {}));
  }
  private async setCast(cast: Air | null) {
    const old = this.cast;
    if (old && old.sessionId !== cast?.sessionId) this.stopAtRelay(old.sessionId, old.tracks.map((t) => t.mid));
    this.cast = cast;
    if (cast) await this.state.storage.put('cast', cast); else await this.state.storage.delete('cast');
    this.all({ t: 'cast', cast: shown(cast) });
  }
  private async tellLobby() {
    const m = this.meta;
    if (!m) return;
    const last = this.bets?.length ? this.bets[this.bets.length - 1] : null;
    const body = m.live
      ? { set: { key: m.key, title: m.title, game: m.game, startedAt: m.startedAt, watching: this.sockets('viewer').length, bet: last ? { pick: last.pick, usd: last.usd, price: last.price } : null } }
      : { drop: m.key };
    await lobbyStub(this.env).fetch('https://lobby/set', { method: 'POST', body: JSON.stringify(body) }).catch(() => {});
  }
  private async endRoom(why: 'host' | 'gone' | 'stopped') {
    const m = this.meta;
    if (!m || !m.live) return;
    m.live = false; m.endedAt = Date.now();
    await this.state.storage.put('meta', m);
    await this.setCast(null);
    this.all({ t: 'meta', meta: m, why });
    await this.tellLobby();
  }

  async fetch(req: Request): Promise<Response> {
    const url = new URL(req.url);
    const key = url.searchParams.get('w') ?? '';
    await this.load(key);
    if (url.pathname === '/state') return Response.json({ meta: this.meta, watching: this.sockets('viewer').length });
    if (url.pathname === '/reports') return Response.json({ reports: ((await this.state.storage.get('reports')) as Report[] | undefined) ?? [] });
    if (url.pathname === '/end' && req.method === 'POST') { const was = !!this.meta?.live; await this.endRoom('stopped'); return Response.json({ ok: true, wasLive: was }); }
    if (url.pathname !== '/ws') return new Response('not found', { status: 404 });
    if (this.sockets().length >= MAX_SOCKETS) return new Response('room is full', { status: 503 });
    let who: Omit<Who, 'id'>;
    try { who = JSON.parse(decodeURIComponent(req.headers.get('x-live-who') ?? '')) as Omit<Who, 'id'>; } catch { return new Response('bad request', { status: 400 }); }
    const rtc = { relay: relayOn(this.env), iceServers: relayOn(this.env) ? await this.iceList() : [] };
    const pair = new WebSocketPair();
    const [client, server] = [pair[0], pair[1]];
    const seat: Seat = { ...who, id: rid(), chatAt: 0, cheerAt: 0, cheerN: 0, subAt: 0, sid: null, mids: [], reported: 0 };
    if (seat.role === 'host') {
      for (const old of this.sockets('host')) { this.send(old, { t: 'replaced' }); try { old.close(4001, 'replaced'); } catch { /* gone */ } }
    }
    this.state.acceptWebSocket(server, [seat.role, `id:${seat.id}`]);
    server.serializeAttachment(seat);
    const m = this.meta!;
    if (!m.key && isWallet(key)) m.key = key;
    this.send(server, {
      t: 'hello', you: { id: seat.id, role: seat.role, name: seat.name, wallet: seat.wallet },
      meta: m, watching: this.watching(), cheers: this.cheers ?? 0,
      chat: (this.chat ?? []).slice(-CHAT_KEEP), bets: (this.bets ?? []).slice(-40),
      hostHere: !!this.host() || seat.role === 'host', rtc, cast: shown(this.cast),
      ...(seat.role === 'host' ? { casting: !!this.cast } : {}),
    });
    if (seat.role === 'host') {
      this.all({ t: 'host', here: true }, server);
      await this.state.storage.delete('hostGoneAt');
    }
    this.tellWatching();
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer) {
    if (typeof raw !== 'string' || raw.length > 80_000) return;
    let m: Record<string, unknown>;
    try { m = JSON.parse(raw) as Record<string, unknown>; } catch { return; }
    const seat = this.seat(ws);
    if (!seat) return;
    await this.load(this.meta?.key ?? '');
    const meta = this.meta!;
    const now = Date.now();
    const isHost = seat.role === 'host';

    switch (m.t) {
      case 'go': {
        if (!isHost || !seat.wallet) return;
        meta.key = seat.wallet;
        const lobby = (await lobbyStub(this.env).fetch(`https://lobby/blocked?w=${meta.key}`).then((r) => r.json()).catch(() => null)) as { blocked?: boolean } | null;
        if (lobby?.blocked) { this.send(ws, { t: 'blocked' }); return; }
        if (meta.live) return;
        meta.live = true;
        meta.title = clean(m.title, 48);
        meta.game = game(m.game);
        meta.startedAt = now; meta.endedAt = null; meta.peak = 0;
        this.chat = []; this.bets = []; this.cheers = 0;
        await this.state.storage.put({ meta, chat: [], bets: [], cheers: 0 });
        await this.setCast(null);
        this.all({ t: 'meta', meta });
        this.all({ t: 'reset' });
        await this.tellLobby();
        await this.state.storage.setAlarm(now + BEAT_MS);
        return;
      }
      case 'title':
      case 'game': {
        if (!isHost || !meta.live) return;
        if (m.t === 'title') meta.title = clean(m.title, 48);
        else meta.game = game(m.game) ?? meta.game;
        await this.state.storage.put('meta', meta);
        this.all({ t: 'meta', meta });
        await this.tellLobby();
        return;
      }
      case 'end': { if (isHost) await this.endRoom('host'); return; }
      case 'bet': {
        if (!isHost || !meta.live || !isVenueId(m.eventId) || !isVenueId(m.marketId) || !isSig(m.signature)) return;
        const bets = this.bets ?? [];
        if (bets.some((b) => b.signature === m.signature)) return;
        const b: Bet = { id: rid(), eventId: m.eventId, marketId: m.marketId, isYes: m.isYes !== false, pick: clean(m.pick, 60), usd: num(m.usd, 0, 1e6), price: num(m.price, 0, 1), signature: m.signature, ts: now };
        this.bets = [...bets, b].slice(-80);
        await this.state.storage.put('bets', this.bets);
        this.all({ t: 'bet', bet: b });
        await this.tellLobby();
        return;
      }
      case 'chat': {
        if (!seat.wallet) { this.send(ws, { t: 'need', what: 'signin' }); return; }
        if (now - seat.chatAt < CHAT_GAP_MS) return;
        const text = clean(m.text, CHAT_MAX);
        if (!text) return;
        seat.chatAt = now; this.keep(ws, seat);
        const c: Chat = { id: rid(), name: seat.name, wallet: seat.wallet, text, ts: now };
        this.chat = [...(this.chat ?? []), c].slice(-CHAT_KEEP);
        await this.state.storage.put('chat', this.chat);
        this.all({ t: 'chat', chat: c });
        return;
      }
      case 'cheer': {
        if (now - seat.cheerAt > 1000) { seat.cheerAt = now; seat.cheerN = 0; }
        if (seat.cheerN >= 6) return;
        seat.cheerN += 1; this.keep(ws, seat);
        this.cheers = (this.cheers ?? 0) + 1;
        if (this.cheers % 5 === 0) await this.state.storage.put('cheers', this.cheers);
        this.all({ t: 'cheers', n: this.cheers });
        return;
      }
      case 'pub': {
        if (!isHost || !meta.live) return;
        const n = num(m.n, 0, 1e9), mine = ++this.pubSeq;
        try {
          const r = await publish(this.env, m.sdp, m.tracks);
          if (mine !== this.pubSeq || !this.meta?.live) {
            this.stopAtRelay(r.cast.sessionId, r.cast.tracks.map((t) => t.mid));
            this.send(ws, { t: 'pub-err', n, code: 'stale' });
            return;
          }
          this.send(ws, { t: 'pub-ok', n, at: r.cast.at, sdp: r.answer.sdp });
          await this.setCast(r.cast);
        } catch (e) {
          const code = e instanceof RelayError ? e.code : 'unreachable';
          console.error('live relay: publish failed', code, e instanceof Error ? e.message : '');
          this.send(ws, { t: 'pub-err', n, code });
        }
        return;
      }
      case 'pub-live': {
        if (!isHost || !this.cast || this.cast.ready || this.cast.at !== m.at) return;
        await this.setCast({ ...this.cast, ready: true });
        return;
      }
      case 'air': {
        if (!isHost || !this.cast) return;
        const camOff = m.cam === false, micOff = m.mic === false;
        if (!!this.cast.camOff === camOff && !!this.cast.micOff === micOff) return;
        await this.setCast({ ...this.cast, camOff, micOff });
        return;
      }
      case 'sub': {
        if (isHost) return;
        if (!relayOn(this.env)) { this.send(ws, { t: 'sub-err', code: 'off' }); return; }
        let cast = this.cast;
        if (cast && !cast.ready && meta.live && now - cast.at > 6_000) { cast = { ...cast, ready: true }; await this.setCast(cast); }
        if (!cast || !cast.ready || !meta.live) { this.send(ws, { t: 'sub-err', code: 'none' }); return; }
        if (now - seat.subAt < SUB_GAP_MS) { this.send(ws, { t: 'sub-err', code: 'wait' }); return; }
        const cap = Math.max(1, Math.min(MAX_SOCKETS, Number(this.env.LIVE_MAX_PICTURE) || MAX_PICTURE));
        if (!seat.sid && this.sockets('viewer').filter((s) => this.seat(s)?.sid).length >= cap) { this.send(ws, { t: 'sub-err', code: 'full' }); return; }
        const last = { sid: seat.sid, mids: seat.mids };
        seat.subAt = now; seat.sid = 'pending'; seat.mids = []; this.keep(ws, seat);
        this.stopAtRelay(last.sid, last.mids);
        try {
          const r = await subscribe(this.env, cast);
          seat.sid = r.sessionId; seat.mids = r.mids; this.keep(ws, seat);
          this.send(ws, { t: 'sub-offer', at: cast.at, sdp: r.offer.sdp });
        } catch (e) {
          seat.sid = null; this.keep(ws, seat);
          const code = e instanceof RelayError ? e.code : 'unreachable';
          console.error('live relay: subscribe failed', code, e instanceof Error ? e.message : '');
          this.send(ws, { t: 'sub-err', code });
        }
        return;
      }
      case 'sub-ans': {
        if (isHost || !seat.sid) return;
        try { await answer(this.env, seat.sid, m.sdp); this.send(ws, { t: 'sub-ok' }); } catch (e) {
          const code = e instanceof RelayError ? e.code : 'unreachable';
          console.error('live relay: answer failed', code, e instanceof Error ? e.message : '');
          this.send(ws, { t: 'sub-err', code });
        }
        return;
      }
      case 'report': {
        if (isHost || !meta.live || seat.reported >= meta.startedAt) return;
        seat.reported = now; this.keep(ws, seat);
        const list = ((await this.state.storage.get('reports')) as Report[] | undefined) ?? [];
        list.push({ name: seat.name, wallet: seat.wallet, why: clean(m.why, 200), ts: now, startedAt: meta.startedAt });
        await this.state.storage.put('reports', list.slice(-200));
        await lobbyStub(this.env).fetch('https://lobby/set', { method: 'POST', body: JSON.stringify({ reported: meta.key }) }).catch(() => {});
        this.send(ws, { t: 'reported' });
        return;
      }
    }
  }

  async webSocketClose(ws: WebSocket, code: number) {
    const seat = this.seat(ws);
    try { ws.close(code === 1006 || code === 1005 ? 1000 : code, 'bye'); } catch { /* already closed */ }
    if (!seat) return;
    await this.load(this.meta?.key ?? '');
    if (seat.role === 'host') {
      if (this.sockets('host').filter((s) => s !== ws).length) return;
      this.all({ t: 'host', here: false });
      if (this.meta?.live) {
        await this.state.storage.put('hostGoneAt', Date.now());
        await this.state.storage.setAlarm(Date.now() + HOST_GRACE_MS);
      }
    } else {
      this.stopAtRelay(seat.sid, seat.mids);
      this.tellWatching();
    }
  }
  async webSocketError(ws: WebSocket) { await this.webSocketClose(ws, 1011); }

  async alarm() {
    await this.load(this.meta?.key ?? '');
    const m = this.meta;
    if (!m?.live) return;
    const goneAt = (await this.state.storage.get('hostGoneAt')) as number | undefined;
    if (!this.host() && goneAt && Date.now() - goneAt >= HOST_GRACE_MS - 500) { await this.endRoom('gone'); return; }
    await this.tellLobby();
    await this.state.storage.setAlarm(Date.now() + BEAT_MS);
  }
}

/** Who is live right now, and who may not go live. */
export class Lobby {
  constructor(private state: DurableObjectState) {}
  async fetch(req: Request): Promise<Response> {
    const url = new URL(req.url);
    type Row = { key: string; title: string; game: Game | null; startedAt: number; watching: number; bet: { pick: string; usd: number; price: number } | null; at: number };
    type Reported = { key: string; n: number; first: number; last: number };
    const now = Date.now();
    if (url.pathname === '/blocked') {
      const blocked = ((await this.state.storage.get('blocked')) as string[] | undefined) ?? [];
      return Response.json({ blocked: blocked.includes(url.searchParams.get('w') ?? '') });
    }
    if (url.pathname === '/reported') {
      const rep = ((await this.state.storage.get('reported')) as Record<string, Reported> | undefined) ?? {};
      return Response.json({ reported: Object.values(rep).sort((a, b) => b.last - a.last) });
    }
    const rooms = ((await this.state.storage.get('rooms')) as Record<string, Row> | undefined) ?? {};
    if (url.pathname === '/set' && req.method === 'POST') {
      const b = (await req.json().catch(() => ({}))) as { set?: Omit<Row, 'at'>; drop?: string; block?: string; unblock?: string; reported?: string; cleared?: string };
      if (b.reported || b.cleared) {
        const k = String(b.reported ?? b.cleared);
        if (!isWallet(k)) return Response.json({ ok: false }, { status: 400 });
        const rep = ((await this.state.storage.get('reported')) as Record<string, Reported> | undefined) ?? {};
        if (b.cleared) delete rep[k];
        else rep[k] = { key: k, n: (rep[k]?.n ?? 0) + 1, first: rep[k]?.first ?? now, last: now };
        const keys = Object.keys(rep);
        if (keys.length > 500) for (const old of keys.sort((x, y) => rep[x].last - rep[y].last).slice(0, keys.length - 500)) delete rep[old];
        await this.state.storage.put('reported', rep);
        return Response.json({ ok: true });
      }
      if (b.block || b.unblock) {
        const k = String(b.block ?? b.unblock);
        if (!isWallet(k)) return Response.json({ ok: false }, { status: 400 });
        const blocked = new Set(((await this.state.storage.get('blocked')) as string[] | undefined) ?? []);
        if (b.block) { blocked.add(k); delete rooms[k]; } else blocked.delete(k);
        await this.state.storage.put({ blocked: [...blocked], rooms });
        return Response.json({ ok: true });
      }
      if (b.set && isWallet(b.set.key)) rooms[b.set.key] = { ...b.set, at: now };
      if (b.drop && isWallet(b.drop)) delete rooms[b.drop];
      for (const k of Object.keys(rooms)) if (now - rooms[k].at > STALE_MS) delete rooms[k];
      await this.state.storage.put('rooms', rooms);
      return Response.json({ ok: true });
    }
    const list = Object.values(rooms).filter((r) => now - r.at <= STALE_MS).sort((a, b) => b.watching - a.watching || a.startedAt - b.startedAt).map(({ at: _at, ...r }) => r);
    return Response.json({ rooms: list });
  }
}
