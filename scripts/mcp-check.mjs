// End-to-end check of the agent's MCP link against a Sesame server: a throwaway wallet signs in,
// creates its private link, then talks to /api/mcp/<link> the way an AI app does.
//   node scripts/mcp-check.mjs http://localhost:3417
import { Keypair } from '@solana/web3.js';
import { createPrivateKey, sign } from 'node:crypto';

const base = process.argv[2] || 'http://localhost:3417';
const kp = Keypair.generate();
const owner = kp.publicKey.toBase58();
const post = async (path, body, token) => {
  const r = await fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) });
  const text = await r.text();
  let json; try { json = JSON.parse(text); } catch { json = text.slice(0, 200); }
  return { status: r.status, json };
};

const message = `Sesame agent\nWallet: ${owner}\nTime: ${new Date().toISOString()}`;
// Ed25519 with Node's own crypto: the keypair's 32-byte seed wrapped as a PKCS#8 key.
const key = createPrivateKey({ key: Buffer.concat([Buffer.from('302e020100300506032b657004220420', 'hex'), Buffer.from(kp.secretKey.slice(0, 32))]), format: 'der', type: 'pkcs8' });
const signature = sign(null, Buffer.from(message, 'utf8'), key).toString('base64');
const s = await post('/api/gd/agent/session', { owner, message, signature });
console.log('1 sign in       ', s.status, s.json?.token ? 'token ok' : JSON.stringify(s.json));
const l = await post('/api/gd/agent/link', {}, s.json.token);
console.log('2 private link  ', l.status, l.json?.token ? 'link ok' : JSON.stringify(l.json));
const mcp = (method, params, id) => post(`/api/mcp/${l.json.token}`, { jsonrpc: '2.0', id, method, params });
const init = await mcp('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'claude-ai', version: '1' } }, 1);
console.log('3 initialize    ', init.status, init.json?.result?.serverInfo?.title ?? JSON.stringify(init.json).slice(0, 160));
const tools = await mcp('tools/list', {}, 2);
console.log('4 tools/list    ', tools.status, (tools.json?.result?.tools ?? []).map((t) => t.name).join(', '));
const on = await mcp('tools/call', { name: 'whats_on', arguments: {} }, 3);
const onText = on.json?.result?.content?.[0]?.text ?? JSON.stringify(on.json);
console.log('5 whats_on      ', on.status, onText.replace(/\s+/g, ' ').slice(0, 220));
const st = await mcp('tools/call', { name: 'agent_status', arguments: {} }, 4);
console.log('6 agent_status  ', st.status, (st.json?.result?.content?.[0]?.text ?? JSON.stringify(st.json)).replace(/\s+/g, ' ').slice(0, 200));
