// Measures how fast a tap answers on a phone-sized page: opens a URL in headless Chrome at 390 px,
// records main-thread stalls ("long tasks"), taps the first selector given, and times how long
// until the second selector appears.
//   node scripts/tap-test.mjs <url> <tapSelector> <appearSelector>
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';

const [url, tapSel, appearSel, preSel] = process.argv.slice(2); // preSel: tapped first (optional)
const prof = `${tmpdir()}/sesame-tap-prof`; // outside the project, so deploys never pick it up
mkdirSync(prof, { recursive: true });
const chrome = spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', ['--headless=new', `--user-data-dir=${prof}`, '--remote-debugging-port=9334', '--no-first-run', 'about:blank'], { stdio: 'ignore' });
const kill = setTimeout(() => { chrome.kill('SIGKILL'); process.exit(2); }, 90_000);
let ws;
for (let i = 0; i < 50 && !ws; i++) {
  await new Promise((r) => setTimeout(r, 200));
  try { const p = (await (await fetch('http://127.0.0.1:9334/json')).json()).find((t) => t.type === 'page'); if (p) ws = new WebSocket(p.webSocketDebuggerUrl); } catch { /* not yet */ }
}
await new Promise((r) => ws.addEventListener('open', r, { once: true }));
let id = 0; const pending = new Map();
ws.addEventListener('message', (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } });
const send = (method, params = {}) => new Promise((r) => { const n = ++id; pending.set(n, r); ws.send(JSON.stringify({ id: n, method, params })); });
const evalJs = async (expr) => (await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true })).result?.result?.value;

await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
await send('Emulation.setTouchEmulationEnabled', { enabled: true });
await send('Page.addScriptToEvaluateOnNewDocument', { source: "window.__long=[];new PerformanceObserver(l=>l.getEntries().forEach(e=>window.__long.push(Math.round(e.duration)))).observe({type:'longtask',buffered:true});" });
await send('Page.navigate', { url });
await new Promise((r) => setTimeout(r, 9000));
if (preSel) { await evalJs(`document.querySelector(${JSON.stringify(preSel)})?.click()`); await new Promise((r) => setTimeout(r, 800)); }
const before = await evalJs('JSON.stringify(window.__long)');
const res = await evalJs(`new Promise((done) => {
  const el = document.querySelector(${JSON.stringify(tapSel)});
  if (!el) return done({ err: 'no tap target' });
  const t0 = performance.now();
  el.click();
  const tick = () => {
    if (document.querySelector(${JSON.stringify(appearSel)})) return done({ ms: Math.round(performance.now() - t0) });
    if (performance.now() - t0 > 4000) return done({ err: 'nothing appeared in 4 s' });
    requestAnimationFrame(tick);
  };
  tick();
})`);
await new Promise((r) => setTimeout(r, 2500));
const after = await evalJs('JSON.stringify(window.__long)');
if (process.env.SHOT) { const sh = await send('Page.captureScreenshot', { format: 'jpeg', quality: 70 }); (await import('node:fs')).writeFileSync(process.env.SHOT, Buffer.from(sh.result.data, 'base64')); }
console.log('long tasks while loading (ms):', before);
console.log('tap →', JSON.stringify(res));
console.log('long tasks after tap (ms):', JSON.stringify(JSON.parse(after).slice(JSON.parse(before).length)));
clearTimeout(kill); chrome.kill('SIGKILL'); process.exit(0);
