// End-to-end test of the live rooms worker (infra/live-worker) running locally with `wrangler dev`.
// A host goes live on a game, a viewer joins, chats and cheers, the host announces a bet, the lobby
// lists the room, a guest cannot chat, a forged host pass is treated as a viewer, and ending works.
//   node scripts/live-e2e.mjs        (LIVE_URL defaults to http://127.0.0.1:8787)

import { createHmac, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';

const root = new URL('..', import.meta.url).pathname;
const BASE = process.env.LIVE_URL ?? 'http://127.0.0.1:8787';
const KEY = /^LIVE_KEY=(.+)$/m.exec(readFileSync(`${root}infra/live-worker/.dev.vars`, 'utf8'))?.[1];
if (!KEY) throw new Error('no LIVE_KEY in infra/live-worker/.dev.vars');

const B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const wallet = () => Array.from(randomBytes(44), (b) => B58[b % 58]).join('');
const pass = (r, w, key = KEY) => {
  const body = Buffer.from(JSON.stringify({ r, w, n: `${w.slice(0, 4)}…${w.slice(-4)}`, x: Date.now() + 3600_000 })).toString('base64url');
  return `${body}.${createHmac('sha256', key).update(body).digest('hex')}`;
};

let fails = 0;
const check = (label, ok, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${extra ? `  — ${extra}` : ''}`); if (!ok) fails++; };

function join(room, token) {
  const ws = new WebSocket(`${BASE.replace(/^http/, 'ws')}/l/ws?w=${room}${token ? `&t=${encodeURIComponent(token)}` : ''}`);
  const got = [];
  const waiters = [];
  ws.onmessage = (e) => { if (e.data === 'pong') return; const m = JSON.parse(e.data); got.push(m); waiters.forEach((w) => w(m)); };
  const until = (t, pred = () => true, ms = 4000) => new Promise((res, rej) => {
    const hit = got.find((m) => m.t === t && pred(m));
    if (hit) return res(hit);
    const to = setTimeout(() => rej(new Error(`timeout waiting for ${t}`)), ms);
    waiters.push((m) => { if (m.t === t && pred(m)) { clearTimeout(to); res(m); } });
  });
  const open = new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  return { ws, got, until, open, send: (m) => ws.send(JSON.stringify(m)) };
}

const hostW = wallet(), viewerW = wallet();
const host = join(hostW, pass('host', hostW));
await host.open;
const hello = await host.until('hello');
check('host joins its own room as host', hello.you.role === 'host', hello.you.name);
host.send({ t: 'go', title: 'Arsenal v Chelsea, live', game: { id: 'POLY-1234567', title: 'Arsenal v Chelsea' } });
const meta = await host.until('meta', (m) => m.meta.live);
check('going live sets the game', meta.meta.game?.id === 'POLY-1234567' && meta.meta.title === 'Arsenal v Chelsea, live');

const list = await (await fetch(`${BASE}/l/list`)).json();
check('the lobby lists the room', list.rooms.some((r) => r.key === hostW && r.game?.id === 'POLY-1234567'));

const viewer = join(hostW, pass('viewer', viewerW));
await viewer.open;
const vh = await viewer.until('hello');
check('a viewer joins as viewer and sees the host is here', vh.you.role === 'viewer' && vh.hostHere === true && vh.meta.live);
await host.until('watching', (m) => m.n === 1, 4000).then(() => check('the host sees one watching', true), () => check('the host sees one watching', false));

viewer.send({ t: 'chat', text: 'let’s go' });
const c = await host.until('chat');
check('viewer chat reaches the host', c.chat.text === 'let’s go' && c.chat.wallet === viewerW);
viewer.send({ t: 'cheer' });
check('cheers count', (await host.until('cheers')).n === 1);

const sig = Array.from(randomBytes(88), (b) => B58[b % 58]).join('');
host.send({ t: 'bet', eventId: 'POLY-1234567', marketId: 'POLY-7654321-0', isYes: true, pick: 'Arsenal', usd: 50, price: 0.38, signature: sig });
const bet = await viewer.until('bet');
check('the host’s bet reaches viewers at once', bet.bet.pick === 'Arsenal' && bet.bet.usd === 50 && bet.bet.price === 0.38);
viewer.send({ t: 'bet', eventId: 'POLY-1', marketId: 'POLY-2', pick: 'Fake', usd: 999, price: 0.1, signature: sig.replace(/.$/, 'x') });
await new Promise((r) => setTimeout(r, 400));
check('a viewer cannot announce bets', !host.got.some((m) => m.t === 'bet' && m.bet.pick === 'Fake'));

const guest = join(hostW, null);
await guest.open;
await guest.until('hello');
guest.send({ t: 'chat', text: 'hi' });
check('a guest without a pass is asked to sign in before chatting', !!(await guest.until('need')));

const forged = join(hostW, pass('host', hostW, 'wrong-key'));
await forged.open;
check('a forged host pass is only a guest viewer', (await forged.until('hello')).you.role === 'viewer');
const other = wallet();
const wrongRoom = join(hostW, pass('host', other));
await wrongRoom.open;
check('a host pass for another wallet is a viewer here', (await wrongRoom.until('hello')).you.role === 'viewer');

host.send({ t: 'end' });
const ended = await viewer.until('meta', (m) => m.meta.live === false);
check('ending the stream tells viewers', ended.why === 'host');
const list2 = await (await fetch(`${BASE}/l/list`)).json();
check('the lobby drops the room', !list2.rooms.some((r) => r.key === hostW));

for (const s of [host, viewer, guest, forged, wrongRoom]) try { s.ws.close(); } catch { /* closed */ }
console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED');
process.exit(fails ? 1 : 0);
