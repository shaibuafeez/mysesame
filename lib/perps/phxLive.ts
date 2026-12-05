'use client';

// Phoenix's public live stream, the same one Phoenix's own site runs on: one socket per page,
// shared by every screen that listens, reconnecting with backoff and resubscribing on its own. It
// needs no key and is not polled, so it never meets the per-address rate limit. Callers keep a
// polling fallback for the moments the socket is down.

type Msg = { channel?: string; symbol?: string } & Record<string, unknown>;
type Listener = (m: Msg) => void;
type Sub = { channel: string; symbol: string; fns: Set<Listener> };

const WS_URL = 'wss://perp-api.phoenix.trade/v1/ws';
const subs = new Map<string, Sub>();
let ws: WebSocket | null = null;
let open = false;
let tries = 0;
let retry: ReturnType<typeof setTimeout> | null = null;
let idle: ReturnType<typeof setTimeout> | null = null;

// Phoenix matches symbols without regard to case ("kBONK" and "KBONK" are one market).
const keyOf = (channel: string, symbol: string) => `${channel}:${symbol.trim().toLowerCase()}`;
const frame = (type: 'subscribe' | 'unsubscribe', s: { channel: string; symbol: string }) =>
  JSON.stringify({ type, subscription: { channel: s.channel, symbol: s.symbol } });

function connect() {
  if (ws || typeof WebSocket === 'undefined' || !subs.size) return;
  if (retry) { clearTimeout(retry); retry = null; }
  const s = new WebSocket(WS_URL);
  ws = s;
  s.onopen = () => {
    open = true; tries = 0;
    for (const x of subs.values()) s.send(frame('subscribe', x));
  };
  s.onmessage = (e) => {
    let m: Msg;
    try { m = JSON.parse(String(e.data)) as Msg; } catch { return; }
    if (typeof m.channel !== 'string' || typeof m.symbol !== 'string') return;
    subs.get(keyOf(m.channel, m.symbol))?.fns.forEach((f) => f(m));
  };
  s.onclose = () => {
    if (ws === s) { ws = null; open = false; }
    if (subs.size) retry = setTimeout(connect, Math.min(30_000, 1_000 * 2 ** tries++));
  };
  s.onerror = () => s.close();
}

/** Listen to one channel of one market ("orderbook", "markPrice", …). Returns the way to stop. */
export function phxListen(channel: string, symbol: string, fn: Listener): () => void {
  if (idle) { clearTimeout(idle); idle = null; }
  const k = keyOf(channel, symbol);
  let x = subs.get(k);
  if (!x) {
    x = { channel, symbol, fns: new Set() };
    subs.set(k, x);
    if (ws && open) ws.send(frame('subscribe', x));
  }
  x.fns.add(fn);
  connect();
  const sub = x;
  return () => {
    sub.fns.delete(fn);
    if (sub.fns.size || subs.get(k) !== sub) return;
    subs.delete(k);
    if (ws && open) ws.send(frame('unsubscribe', sub));
    // A page that stops listening keeps the socket a little while (switching markets), then lets it go.
    if (!subs.size) idle = setTimeout(() => { idle = null; if (!subs.size) ws?.close(); }, 15_000);
  };
}
