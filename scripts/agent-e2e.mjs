// End-to-end test of the betting agent's API and its MCP endpoint, against a running dev server,
// with a throwaway wallet. No money moves: the wallet is empty, and its "on" state is written
// straight into the store (keys left empty, so the engine can never act for it).
//
//   node scripts/agent-e2e.mjs                 file store (.data/agents.json), the dev default
//   STORE=db node scripts/agent-e2e.mjs        the Neon database (dev server started with AGENT_STORE=db)
//   BASE=http://localhost:3417 …               another server

import { generateKeyPairSync, sign } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const root = new URL('..', import.meta.url).pathname;
const require = createRequire(`${root}package.json`);
const { PublicKey, Keypair } = require('@solana/web3.js');

const B = process.env.BASE ?? 'http://localhost:3417';
const DB = process.env.STORE === 'db';
const FILE = `${root}.data/agents.json`;
let sql = null;
if (DB) {
  const { neon } = require('@neondatabase/serverless');
  const url = /^DATABASE_URL="?([^"\n]+)"?/m.exec(readFileSync(`${root}.env.local`, 'utf8'))?.[1];
  if (!url) throw new Error('DATABASE_URL is not in .env.local');
  sql = neon(url);
}

let fails = 0;
const check = (label, pass, extra = '') => { console.log(`${pass ? 'PASS' : 'FAIL'}  ${label}${extra ? `  — ${extra}` : ''}`); if (!pass) fails++; };
const post = async (path, body, token, ua) => {
  const r = await fetch(B + path, { method: 'POST', headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}), ...(ua ? { 'user-agent': ua } : {}) }, body: JSON.stringify(body) });
  return { status: r.status, j: await r.json().catch(() => null) };
};
const get = async (path, token) => { const r = await fetch(B + path, { headers: token ? { authorization: `Bearer ${token}` } : {} }); return { status: r.status, j: await r.json().catch(() => null) }; };

/** Writes fields straight into the test record (stands in for Solana confirming the setup). */
async function patch(owner, fields) {
  if (DB) { await sql`update sesame_agents set data = data || ${JSON.stringify(fields)}::jsonb, version = version + 1 where owner = ${owner}`; return; }
  const st = JSON.parse(readFileSync(FILE, 'utf8'));
  for (const [o, r] of Object.entries(st)) if (r.swig?.id === 'x' && o !== owner) delete st[o]; // leftovers from crashed runs
  Object.assign(st[owner], fields);
  writeFileSync(FILE, JSON.stringify(st, null, 1));
}
async function remove(owner) {
  if (DB) { await sql`delete from sesame_agents where owner = ${owner} or data->'swig'->>'id' = 'x'`; return; }
  const st = JSON.parse(readFileSync(FILE, 'utf8'));
  delete st[owner];
  writeFileSync(FILE, JSON.stringify(st, null, 1));
}

const { publicKey, privateKey } = generateKeyPairSync('ed25519');
const owner = new PublicKey(publicKey.export({ format: 'der', type: 'spki' }).subarray(-32)).toBase58();
const message = `Sesame agent\nWallet: ${owner}\nTime: ${new Date().toISOString()}`;
const sig = sign(null, Buffer.from(message), privateKey).toString('base64');
console.log(`store: ${DB ? 'Neon database' : 'local file'}`);

try {
  const bad = await post('/api/gd/agent/session', { owner, message, signature: Buffer.alloc(64).toString('base64') });
  check('session refuses a wrong signature', bad.status === 401);
  const s = await post('/api/gd/agent/session', { owner, message, signature: sig });
  check('session signs in with the wallet signature', s.status === 200 && s.j?.token?.startsWith('sk_'), s.j?.error);
  const web = s.j.token;

  check('no token, no actions', (await post('/api/gd/agent/power', { on: false })).status === 401);
  let v = (await get('/api/gd/agent', web)).j;
  check('new agent is off', v?.status === 'none' && v.rules.daily === 20);

  const rules = { daily: 20, perBet: 5, games: ['football', 'basketball'], stopAfter: 2 };
  check('bad rules refused', (await post('/api/gd/agent/setup', { rules: { ...rules, perBet: 2 } }, web)).status === 400);
  const setup = await post('/api/gd/agent/setup', { rules }, web);
  check('setup with an empty wallet says what is missing before signing', setup.status === 400 && /SOL|USDC/.test(setup.j?.error ?? ''), setup.j?.error);

  // Whatever game is open now; let the agent bet on that sport (plus football).
  const board = (await get('/api/gd/board')).j;
  const SP = { Basketball: 'basketball', Soccer: 'football', Tennis: 'tennis', Esports: 'esports' };
  const sideOf = (g) => g.winner.find((m) => m.price.buyYes != null && !/^draw$/i.test(m.title));
  const game = board.games.find((g) => SP[g.sport] && sideOf(g));
  const team = sideOf(game).title;
  rules.games = [...new Set([SP[game.sport], 'football'])];
  const offList = board.games.find((g) => g.winner.length >= 2 && !rules.games.includes(SP[g.sport]));

  const k = () => Keypair.generate().publicKey.toBase58();
  await patch(owner, { status: 'on', rules, swig: { id: 'x', address: k(), wallet: k(), pocket: k(), fundUsd: 20 }, keys: null });
  await new Promise((r) => setTimeout(r, 300));
  v = (await get('/api/gd/agent', web)).j;
  check('agent shows as on', v?.status === 'on');
  console.log(`      testing on ${game.title} (${game.sport}), side "${team}"`);

  let a = await post('/api/gd/agent/ask', { gameId: game.id, text: `Back ${team} if they drop under 3¢` }, web);
  check('ask places a waiting bet', a.j?.order?.status === 'waiting' && a.j.order.below === 0.03, a.j?.reply);
  const orderId = a.j?.order?.id;
  a = await post('/api/gd/agent/ask', { gameId: game.id, text: `$10 on ${team} under 3c` }, web);
  check('over the per-bet limit is refused', !a.j?.order && /per bet/.test(a.j?.reply ?? ''), a.j?.reply);
  a = await post('/api/gd/agent/ask', { gameId: game.id, text: `$2 on ${team} under 3c` }, web);
  check('under $5 is refused', !a.j?.order && /\$5/.test(a.j?.reply ?? ''), a.j?.reply);
  if (offList) {
    a = await post('/api/gd/agent/ask', { gameId: offList.id, text: `Back ${offList.winner[0].title} under 10c` }, web);
    check('a sport not on the list is refused', !a.j?.order && /list/.test(a.j?.reply ?? ''), a.j?.reply);
  }
  const soccer = board.games.find((g) => g.sport === 'Soccer' && sideOf(g));
  if (soccer) {
    const m = sideOf(soccer);
    a = await post('/api/gd/agent/ask', { gameId: soccer.id, text: `Back ${m.title} if they drop under 3¢` }, web);
    check('football: a team name is understood (markets say "Yes")', a.j?.order?.pick === m.title && a.j.order.marketId === m.id, `${m.yesLabel} → ${a.j?.order?.pick}`);
    if (a.j?.order) await post('/api/gd/agent/cancel', { orderId: a.j.order.id }, web);
  } else console.log('SKIP  no football game open right now');
  a = await post('/api/gd/agent/ask', { gameId: game.id, text: 'hello' }, web);
  check('unclear request asks which side', !a.j?.order, a.j?.reply);

  let c = await post('/api/gd/agent/cancel', { orderId }, web);
  check('cancel', c.j?.orders?.find((o) => o.id === orderId)?.status === 'cancelled');
  c = await post('/api/gd/agent/power', { on: false }, web);
  check('pause', c.j?.status === 'paused');
  a = await post('/api/gd/agent/ask', { gameId: game.id, text: `Back ${team} under 3c` }, web);
  check('a paused agent takes no bets', !a.j?.order && /paused/.test(a.j?.reply ?? ''), a.j?.reply);
  c = await post('/api/gd/agent/power', { on: true }, web);
  check('resume', c.j?.status === 'on');
  c = await post('/api/gd/agent/rules', { rules: { ...rules, daily: 50 } }, web);
  check('daily limit cannot change through rules', c.status === 400, c.j?.error);
  c = await post('/api/gd/agent/rules', { rules: { ...rules, perBet: 10 } }, web);
  check('agent rules can change', c.j?.rules?.perBet === 10);

  const l = await post('/api/gd/agent/link', {}, web);
  const link = l.j?.token;
  check('private link issued', link?.startsWith('sk_'));
  check('same link returned again', (await post('/api/gd/agent/link', {}, web)).j?.token === link);

  const rpc = (body, ua = 'Claude-User') => post(`/api/mcp/${link}`, body, null, ua);
  const textOf = (m) => m.j?.result?.content?.[0]?.text ?? '';
  let m = await rpc({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'claude-ai', version: '1' } } });
  check('MCP initialize', m.j?.result?.serverInfo?.name === 'sesame', m.j?.result?.protocolVersion);
  check('MCP notification gets 202', (await rpc({ jsonrpc: '2.0', method: 'notifications/initialized' })).status === 202);
  m = await rpc({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
  check('MCP lists 5 tools', m.j?.result?.tools?.length === 5);
  m = await rpc({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'whats_on', arguments: { sport: SP[game.sport] } } });
  check('MCP whats_on', /id=|Nothing open/.test(textOf(m)), textOf(m).split('\n')[0]);
  m = await rpc({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'ask_agent', arguments: { game: `${game.left.name} ${game.right.name}`, instruction: `$5 on ${team} under 2¢` } } });
  check('MCP ask_agent places a waiting bet', /Done/.test(textOf(m)), textOf(m));
  m = await rpc({ jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'agent_status', arguments: {} } });
  check('MCP agent_status', /Today: \$0 of \$20/.test(textOf(m)), textOf(m).split('\n').slice(0, 2).join(' | '));
  v = (await get('/api/gd/agent', link)).j;
  check('Claude shows as connected', !!v?.apps?.find((x) => x.id === 'claude')?.connectedAt);
  check('its bet is marked as from Claude', v?.orders?.[0]?.via === 'claude');
  check('the link cannot reset itself', (await post('/api/gd/agent/link', { reset: true }, link)).status === 403);
  check('adding money is website-only', (await post('/api/gd/agent/fund', { usd: 20 }, link)).status === 403);
  check('withdraw is website-only', (await post('/api/gd/agent/withdraw', {}, link)).status === 403);
  const f = await post('/api/gd/agent/daily', { daily: 50 }, web);
  check('daily change needs the agent keys on this server', f.status === 400, f.j?.error);
  check('applied refuses an unknown signature', (await post('/api/gd/agent/applied', { kind: 'fund', signature: 'x', usd: 20 }, web)).status !== 200);
  const r2 = await post('/api/gd/agent/link', { reset: true }, web);
  check('reset gives a new link', r2.j?.token && r2.j.token !== link);
  m = await rpc({ jsonrpc: '2.0', id: 6, method: 'tools/list' });
  check('the old link stops working', m.status === 404);
} finally {
  await remove(owner);
}
console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED');
process.exit(fails ? 1 : 0);
