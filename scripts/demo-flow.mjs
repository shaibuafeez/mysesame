// The demo-mode acceptance check, the way a judge would do it: a fresh browser with no wallet opens
// the home page, taps "Try with practice money", places a practice bet on a live game, sees it
// next to the live score in the book, and cashes it out. Screenshots each step.
// node scripts/demo-flow.mjs <base url> <outdir> [width height]
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const [base = 'http://localhost:3417', out = 'demo-flow', W = '390', H = '844'] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const prof = mkdtempSync(path.join(tmpdir(), 'sesame-demo-'));
const chrome = spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', [
  '--headless=new', `--user-data-dir=${prof}`, '--remote-debugging-port=9334', '--disable-gpu', '--hide-scrollbars', '--no-first-run', 'about:blank',
], { stdio: 'ignore' });
const kill = setTimeout(() => { console.log('FAIL: timed out'); chrome.kill('SIGKILL'); process.exit(2); }, 180_000);

let ws;
for (let i = 0; i < 50 && !ws; i++) {
  await new Promise((r) => setTimeout(r, 200));
  try { const list = await (await fetch('http://127.0.0.1:9334/json')).json(); const page = list.find((t) => t.type === 'page'); if (page) ws = new WebSocket(page.webSocketDebuggerUrl); } catch { /* not up yet */ }
}
await new Promise((r) => ws.addEventListener('open', r, { once: true }));
let id = 0;
const pending = new Map();
ws.addEventListener('message', (e) => {
  const m = JSON.parse(e.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  if (m.method === 'Runtime.exceptionThrown') console.log('exception:', (m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text).slice(0, 300));
});
const send = (method, params = {}) => new Promise((r) => { const n = ++id; pending.set(n, r); ws.send(JSON.stringify({ id: n, method, params })); });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const js = async (expression) => (await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result?.result?.value;
const shot = async (name) => { const s = await send('Page.captureScreenshot', { format: 'jpeg', quality: 80 }); writeFileSync(`${out}/${name}.jpg`, Buffer.from(s.result.data, 'base64')); };
const until = async (expr, ms = 20_000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await js(expr)) return true; await sleep(400); } return false; };
const step = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) { chrome.kill('SIGKILL'); process.exit(1); } };

await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width: +W, height: +H, deviceScaleFactor: 2, mobile: +W < 600 });
await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }] });

// 1. Home page, no wallet, no sign-in.
await send('Page.navigate', { url: `${base}/gameday` });
step(await until(`[...document.querySelectorAll('button')].some(b => /Try with practice money/.test(b.textContent))`, 30_000), 'home page shows "Try with practice money"');
const t0 = Date.now();
await js(`[...document.querySelectorAll('button')].find(b => /Try with practice money/.test(b.textContent)).click()`);
step(await until(`!!document.querySelector('.gd-demo-bar')`, 5_000), 'banner "Demo mode, no real money" appears');
await shot('1-home-demo');

// 2. A live game with a live price, opened in its room.
// --soon: with no game live (daytime UTC), use the next game with a price, to test buy, book and cash out.
const SOON = process.argv.includes('--soon');
const gid = await js(`fetch('/api/gd/board').then(r => r.json()).then(b => { const priced = g => g.winner.some(m => m.status === 'open' && m.price.buyYes > 0.05 && m.price.buyYes < 0.95) && !(b.scores[g.id] && b.scores[g.id].ended); const g = b.games.find(g => g.live && priced(g)) ?? (${SOON} ? b.games.find(priced) : null); return g ? g.id : null; })`);
step(!!gid, `found a ${SOON ? 'live or next' : 'live'} game with a price (${gid})`);
await send('Page.navigate', { url: `${base}/gameday/room/${encodeURIComponent(gid)}` });
step(await until(`[...document.querySelectorAll('.gd-rm-sides button')].some(b => !b.disabled)`, 30_000), 'room shows the sides to back');
step(await js(`!!document.querySelector('.gd-demo-bar')`), 'banner still on in the room');
await js(`[...document.querySelectorAll('.gd-rm-sides button')].find(b => !b.disabled).click()`);
step(await until(`!!document.querySelector('.gd-demo-tk')`, 5_000), 'the practice ticket opens (not the real one)');
await sleep(700);
await shot('2-ticket');
await js(`[...document.querySelectorAll('.gd-demo-tk button')].find(b => /Place practice bet/.test(b.textContent)).click()`);
step(await until(`!!document.querySelector('.gd-demo-done')`, 5_000), 'practice bet placed');
await shot('3-placed');

// 3. The book: the bet next to its live score, then cash out.
await send('Page.navigate', { url: `${base}/gameday/book` });
step(await until(`!!document.querySelector('.gd-demo-row .val b') && !/…/.test(document.querySelector('.gd-demo-row .val b').textContent)`, 30_000), 'book shows the practice bet with its live value');
const row = await js(`(() => { const r = document.querySelector('.gd-demo-row'); return r ? r.innerText.replace(/\\s+/g, ' ').slice(0, 200) : null; })()`);
console.log('     row:', row);
await shot('4-book');
const before = await js(`document.querySelector('.gd-demo-bar .cash').textContent`);
await js(`[...document.querySelectorAll('.gd-demo-row button')].find(b => /Cash out|Collect/.test(b.textContent)).click()`);
step(await until(`!document.querySelector('.gd-demo-row')`, 5_000), 'cashed out');
const after = await js(`document.querySelector('.gd-demo-bar .cash').textContent`);
console.log(`     practice money ${before} -> ${after}`);
await shot('5-cashed');
console.log(`ok   whole flow in ${((Date.now() - t0) / 1000).toFixed(1)} s (including page loads)`);

clearTimeout(kill);
chrome.kill('SIGKILL');
process.exit(0);
