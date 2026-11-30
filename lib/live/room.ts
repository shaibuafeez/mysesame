'use client';

// The browser's side of a live room (infra/live-worker): one WebSocket, the room's state as it
// changes, and a way to send. Rooms are named by wallet.

import { useCallback, useEffect, useRef, useState } from 'react';

export const LIVE_URL = (process.env.NEXT_PUBLIC_LIVE_URL || '').replace(/\/$/, '');
export const liveConfigured = !!LIVE_URL;

export interface LiveGame { id: string; title: string }
export interface LiveMeta { key: string; title: string; game: LiveGame | null; live: boolean; startedAt: number; endedAt: number | null; peak?: number }
export interface LiveYou { id: string; role: 'host' | 'viewer'; name: string; wallet: string | null }
export interface LiveChatLine { id: string; name: string; wallet: string | null; text: string; ts: number }
export interface LiveBet { id: string; eventId: string; marketId: string; isYes: boolean; pick: string; usd: number; price: number; signature: string; ts: number }
export interface LiveListed { key: string; title: string; game: LiveGame | null; startedAt: number; watching: number; bet: { pick: string; usd: number; price: number } | null }

export interface LiveRoomState {
  status: 'connecting' | 'open' | 'off';
  you: LiveYou | null;
  meta: LiveMeta | null;
  hostHere: boolean;
  watching: number;
  faces: string[];
  cheers: number;
  chat: LiveChatLine[];
  bets: LiveBet[];
  relay: boolean | null;
  ice: RTCIceServer[];
  cast: { at: number; video: boolean; audio: boolean } | null;
  pictureFull: boolean;
  blocked: boolean;
  reported: boolean;
  replaced: boolean;
  askSignIn: number;
  ended: 'host' | 'gone' | 'stopped' | null;
}

type Raw = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
export type LiveListener = (m: Raw) => void;

const START: LiveRoomState = { status: 'connecting', you: null, meta: null, hostHere: false, watching: 0, faces: [], cheers: 0, chat: [], bets: [], relay: null, ice: [], cast: null, pictureFull: false, blocked: false, reported: false, replaced: false, askSignIn: 0, ended: null };

/** Joins `room` (a wallet). `bearer` is the website's sign-in token: with it the room knows who you
 *  are (and that you are its host if it is your wallet); without it you watch as a guest. */
export function useLiveRoom(room: string, bearer: string | null) {
  const [state, setState] = useState<LiveRoomState>(START);
  const sock = useRef<WebSocket | null>(null);
  const listeners = useRef(new Set<LiveListener>());

  const send = useCallback((m: Raw) => {
    const s = sock.current;
    if (!s || s.readyState !== WebSocket.OPEN) return false;
    try { s.send(JSON.stringify(m)); return true; } catch { return false; }
  }, []);
  const subscribe = useCallback((fn: LiveListener) => { listeners.current.add(fn); return () => { listeners.current.delete(fn); }; }, []);

  useEffect(() => {
    if (!room) return;
    let stop = false, tries = 0, replaced = false;
    let retry: ReturnType<typeof setTimeout> | null = null, ping: ReturnType<typeof setInterval> | null = null;

    const apply = (m: Raw) => setState((s) => {
      switch (m.t) {
        case 'hello': return { ...s, status: 'open', you: m.you, meta: m.meta, hostHere: !!m.hostHere, watching: m.watching?.n ?? 0, faces: m.watching?.faces ?? [], cheers: m.cheers ?? 0, chat: m.chat ?? [], bets: m.bets ?? [], relay: !!m.rtc?.relay, ice: Array.isArray(m.rtc?.iceServers) ? m.rtc.iceServers : [], cast: m.cast ?? null, pictureFull: false, ended: m.meta?.live ? null : s.ended };
        case 'meta': return { ...s, meta: m.meta, ended: m.meta?.live ? null : (m.why ?? 'host') };
        case 'reset': return { ...s, chat: [], bets: [], cheers: 0 };
        case 'watching': return { ...s, watching: m.n ?? 0, faces: m.faces ?? [] };
        case 'chat': return { ...s, chat: [...s.chat, m.chat].slice(-60) };
        case 'cheers': return { ...s, cheers: m.n ?? s.cheers };
        case 'bet': return { ...s, bets: [...s.bets, m.bet].slice(-80) };
        case 'host': return { ...s, hostHere: !!m.here };
        case 'cast': return { ...s, cast: m.cast ?? null, pictureFull: false };
        case 'sub-err': return m.code === 'full' ? { ...s, pictureFull: true } : s;
        case 'sub-offer': return s.pictureFull ? { ...s, pictureFull: false } : s;
        case 'blocked': return { ...s, blocked: true };
        case 'reported': return { ...s, reported: true };
        case 'replaced': return { ...s, replaced: true };
        case 'need': return { ...s, askSignIn: s.askSignIn + 1 };
        default: return s;
      }
    });

    const connect = async () => {
      if (stop) return;
      if (!LIVE_URL) { setState((s) => ({ ...s, status: 'off' })); return; }
      const t = await fetch(`/api/gd/live/token?room=${encodeURIComponent(room)}`, { cache: 'no-store', headers: bearer ? { authorization: `Bearer ${bearer}` } : {} }).then((r) => r.json()).catch(() => null);
      if (stop) return;
      if (t && t.on === false) { setState((s) => ({ ...s, status: 'off' })); return; }
      let ws: WebSocket;
      try { ws = new WebSocket(`${LIVE_URL.replace(/^http/, 'ws')}/l/ws?w=${encodeURIComponent(room)}${t?.token ? `&t=${encodeURIComponent(t.token)}` : ''}`); } catch { retry = setTimeout(connect, 3000); return; }
      sock.current = ws;
      ws.onopen = () => { tries = 0; ping = setInterval(() => { try { ws.send('ping'); } catch { /* closing */ } }, 20_000); };
      ws.onmessage = (e) => {
        if (typeof e.data !== 'string' || e.data === 'pong') return;
        let m: Raw;
        try { m = JSON.parse(e.data) as Raw; } catch { return; }
        if (m.t === 'replaced') replaced = true;
        apply(m);
        listeners.current.forEach((l) => { try { l(m); } catch { /* one listener must not stop the rest */ } });
      };
      ws.onclose = () => {
        if (ping) { clearInterval(ping); ping = null; }
        if (sock.current === ws) sock.current = null;
        if (stop || replaced) return;
        setState((s) => ({ ...s, status: 'connecting', hostHere: false }));
        listeners.current.forEach((l) => { try { l({ t: 'down' }); } catch { /* ignore */ } });
        retry = setTimeout(connect, Math.min(5000, 700 * 2 ** tries++));
      };
      ws.onerror = () => { try { ws.close(); } catch { /* already closing */ } };
    };
    const first = setTimeout(() => { setState(START); void connect(); }, 0);
    return () => {
      stop = true;
      clearTimeout(first);
      if (retry) clearTimeout(retry);
      if (ping) clearInterval(ping);
      const ws = sock.current; sock.current = null;
      try { ws?.close(); } catch { /* already closed */ }
    };
  }, [room, bearer]);

  return { state, send, subscribe };
}

/** Who is live right now. */
export async function fetchLiveList(): Promise<LiveListed[]> {
  if (!LIVE_URL) return [];
  const j = await fetch(`${LIVE_URL}/l/list`, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  return Array.isArray(j?.rooms) ? j.rooms : [];
}

export const elapsed = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}` : `${m}:${String(r).padStart(2, '0')}`;
};
