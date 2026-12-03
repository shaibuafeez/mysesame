// Screenshots pages with a private headless Chrome over CDP.
// node shot.mjs <outdir> <width> <height> <scheme light|dark> <name=url>...
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';

const [out, W, H, scheme, ...pairs] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const prof = `${out}/.prof`;
const chrome = spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', [
  '--headless=new', `--user-data-dir=${prof}`, '--remote-debugging-port=9333', '--disable-gpu', '--hide-scrollbars', '--no-first-run', 'about:blank',
], { stdio: 'ignore' });
const kill = setTimeout(() => { chrome.kill('SIGKILL'); process.exit(2); }, 120_000);

let ws;
for (let i = 0; i < 50 && !ws; i++) {
  await new Promise((r) => setTimeout(r, 200));
  try {
    const list = await (await fetch('http://127.0.0.1:9333/json')).json();
    const page = list.find((t) => t.type === 'page');
    if (page) ws = new WebSocket(page.webSocketDebuggerUrl);
  } catch { /* not up yet */ }
}
await new Promise((r) => ws.addEventListener('open', r, { once: true }));
let id = 0;
const pending = new Map();
ws.addEventListener('message', (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') console.log('console.error:', m.params.args.map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 400));
  if (m.method === 'Runtime.exceptionThrown') console.log('exception:', (m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text).slice(0, 400)); });
const send = (method, params = {}) => new Promise((r) => { const n = ++id; pending.set(n, r); ws.send(JSON.stringify({ id: n, method, params })); });

await send('Runtime.enable');
// PRE_JS runs before each page's own scripts (for example, to set localStorage).
if (process.env.PRE_JS) { await send('Page.enable'); await send('Page.addScriptToEvaluateOnNewDocument', { source: process.env.PRE_JS }); }
await send('Emulation.setDeviceMetricsOverride', { width: +W, height: +H, deviceScaleFactor: Number(process.env.DPR) || 1, mobile: +W < 600 });
await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: scheme }] });
// TZ_ID runs the browser in another timezone (for example UTC), to catch server/browser clock mismatches.
if (process.env.TZ_ID) await send('Emulation.setTimezoneOverride', { timezoneId: process.env.TZ_ID });
for (const p of pairs) {
  const i = p.indexOf('=');
  const name = p.slice(0, i), url = p.slice(i + 1);
  await send('Page.navigate', { url });
  await new Promise((r) => setTimeout(r, Number(process.env.WAIT) || 6000));
  // POST_JS runs after the page settles (for example, to open a sheet), then waits POST_WAIT ms.
  if (process.env.POST_JS) { await send('Runtime.evaluate', { expression: process.env.POST_JS }); await new Promise((r) => setTimeout(r, Number(process.env.POST_WAIT) || 1200)); }
  const shot = await send('Page.captureScreenshot', { format: 'jpeg', quality: 80 });
  writeFileSync(`${out}/${name}.jpg`, Buffer.from(shot.result.data, 'base64'));
  console.log('saved', name);
}
clearTimeout(kill);
chrome.kill('SIGKILL');
process.exit(0);
