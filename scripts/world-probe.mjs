// What World (world.xyz) has right now for sports: categories, active sports events with their
// markets and prices, and whether each has a live score. Reads WORLD_API_KEY from the environment
// and never prints it.
// node --env-file=.env.local scripts/world-probe.mjs [limit]
const KEY = process.env.WORLD_API_KEY;
if (!KEY) { console.log('WORLD_API_KEY is not set (add it to .env.local).'); process.exit(1); }
const API = 'https://api.world.xyz';
const CASH = 'CASHx9KJUStyftLFWGvEVf59SGeG9sh5FfcnZMVPCASH';
const limit = Number(process.argv[2] ?? 100);
const get = async (path) => {
  const r = await fetch(`${API}${path}`, { headers: { 'x-api-key': KEY } });
  const text = await r.text();
  if (!r.ok) return { _status: r.status, _body: text.slice(0, 200) };
  return JSON.parse(text);
};

const cats = await get('/api/v1/categories');
console.log('categories:', JSON.stringify(cats.categories ?? cats).slice(0, 600));

const ev = await get(`/api/v1/events?status=active&withNestedMarkets=true&limit=${limit}`);
if (ev._status) { console.log('events failed', ev._status, ev._body); process.exit(1); }
const events = ev.events ?? [];
const bySeries = {};
for (const e of events) (bySeries[`${e.category}/${e.seriesTicker}`] ??= []).push(e);
console.log(`\nactive events: ${events.length}`);
for (const [k, list] of Object.entries(bySeries).sort()) console.log(`  ${k}: ${list.length}`);

const sports = events.filter((e) => e.category === 'sports');
console.log(`\nsports events (${sports.length}):`);
for (const e of sports.slice(0, 25)) {
  const when = e.metadata?.kickoff_time_ms ? new Date(e.metadata.kickoff_time_ms).toISOString() : e.strikeDate ? new Date(e.strikeDate * 1000).toISOString() : '?';
  console.log(`\n${e.ticker}  "${e.title}"  ${e.subtitle ?? ''}  kickoff=${when}  vol=${e.volume ?? 0}  tags=${(e.tags ?? []).join(',')}`);
  console.log(`  metadata: ${JSON.stringify(e.metadata ?? null).slice(0, 240)}`);
  for (const m of e.markets ?? []) {
    const a = m.accounts?.[CASH];
    console.log(`  - ${m.ticker} [${m.status}] "${m.title}" yes=${m.yesSubTitle} no=${m.noSubTitle} yesAsk=${m.yesAsk} yesBid=${m.yesBid} noAsk=${m.noAsk} noBid=${m.noBid} mint=${a?.yesMint ? 'ok' : 'none'} meta=${JSON.stringify(m.metadata ?? null).slice(0, 120)}`);
  }
}

console.log('\nlive scores:');
for (const e of sports.slice(0, 12)) {
  const l = await get(`/api/v1/event/${encodeURIComponent(e.ticker)}/live`);
  console.log(`  ${e.ticker}: ${l._status ? `none (${l._status})` : JSON.stringify(l.summary).slice(0, 200)}`);
}

const sample = sports[0]?.markets?.[0];
if (sample) {
  const ob = await get(`/api/v1/market/${encodeURIComponent(sample.ticker)}/orderbook`);
  console.log(`\norderbook ${sample.ticker}:`, JSON.stringify(ob).slice(0, 400));
}
