// Development helper: plays a streamer in a local live room for a while, so the viewer's screens can
// be checked without a camera or a wallet. Goes live on a real live game from the board, says
// something, and announces a bet on one of its sides (an announcement only: no money moves).
//   node scripts/live-host-sim.mjs [seconds=90]       (needs the local live worker and dev server)

import { createHmac, randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';

const root = new URL('..', import.meta.url).pathname;
const LIVE = process.env.LIVE_URL ?? 'http://127.0.0.1:8787';
const SITE = process.env.SITE ?? 'http://localhost:3417';
const KEY = /^LIVE_KEY=(.+)$/m.exec(readFileSync(`${root}infra/live-worker/.dev.vars`, 'utf8'))?.[1];
const secs = Number(process.argv[2] ?? 90);

const B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const wallet = process.env.HOST ?? Array.from(randomBytes(44), (b) => B58[b % 58]).join('');
const body = Buffer.from(JSON.stringify({ r: 'host', w: wallet, n: `${wallet.slice(0, 4)}…${wallet.slice(-4)}`, x: Date.now() + 3600_000 })).toString('base64url');
const pass = `${body}.${createHmac('sha256', KEY).update(body).digest('hex')}`;

const board = await (await fetch(`${SITE}/api/gd/board`)).json();
const g = board.games.find((x) => x.live && x.winner.length >= 2 && x.winner.some((m) => m.price.buyYes != null));
if (!g) { console.log('no live game right now'); process.exit(1); }
const side = g.winner.find((m) => m.price.buyYes != null);
const title = g.title.replace(/\s+vs\.?\s+/i, ' v ');

const ws = new WebSocket(`${LIVE.replace(/^http/, 'ws')}/l/ws?w=${wallet}&t=${encodeURIComponent(pass)}`);
ws.onmessage = (e) => { if (e.data !== 'pong') { const m = JSON.parse(e.data); if (m.t === 'chat') console.log('chat:', m.chat.name, m.chat.text); } };
await new Promise((r) => { ws.onopen = r; });
ws.send(JSON.stringify({ t: 'go', title, game: { id: g.id, title } }));
await new Promise((r) => setTimeout(r, 500));
ws.send(JSON.stringify({ t: 'chat', text: `Backing ${side.title} here` }));
const sig = Array.from(randomBytes(88), (b) => B58[b % 58]).join('');
ws.send(JSON.stringify({ t: 'bet', eventId: g.id, marketId: side.id, isYes: true, pick: side.title, usd: 25, price: side.price.buyYes, signature: sig }));
writeFileSync(`${root}.data/live-host.txt`, wallet);
console.log(`live as ${wallet} on ${title} for ${secs}s`);
const ping = setInterval(() => ws.send('ping'), 15_000);
await new Promise((r) => setTimeout(r, secs * 1000));
clearInterval(ping);
ws.send(JSON.stringify({ t: 'end' }));
await new Promise((r) => setTimeout(r, 300));
ws.close();
