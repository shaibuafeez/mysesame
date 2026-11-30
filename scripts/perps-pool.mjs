// Reads Jupiter Perps' pool and its custodies from mainnet with the program's own interface.
// node scripts/perps-pool.mjs
import { Connection, PublicKey } from '@solana/web3.js';
import { BorshCoder } from '@coral-xyz/anchor';
import { readFileSync } from 'node:fs';
const env = Object.fromEntries(readFileSync('.env.local', 'utf8').split('\n').filter((l) => /^[A-Z_]+=/.test(l)).map((l) => [l.split('=')[0], l.slice(l.indexOf('=') + 1).replace(/^"|"$/g, '')]));
const conn = new Connection(env.NEXT_PUBLIC_SOLANA_RPC_URL || 'https://api.mainnet-beta.solana.com', 'confirmed');
const PROGRAM = new PublicKey('PERPHjGBqRHArX4DySjwM6UJHiR3sWAatqfdBS2qQJu');
const coder = new BorshCoder(JSON.parse(readFileSync('lib/perps/idl.json', 'utf8')));
const pools = await conn.getProgramAccounts(PROGRAM, { filters: [{ memcmp: { offset: 0, bytes: (await import('bs58')).default.encode(Buffer.from(coder.accounts.accountDiscriminator ? coder.accounts.accountDiscriminator('Pool') : [])) } }], dataSlice: { offset: 0, length: 0 } }).catch((e) => { console.log('gpa failed', String(e).slice(0, 120)); return []; });
console.log('pools:', pools.map((p) => p.pubkey.toBase58()));
const poolKey = new PublicKey(pools[0]?.pubkey ?? '5BUwFW4nRbftYTDMbgxykoFWqWHPzahFSNAaaaJtVKsq');
const pool = coder.accounts.decode('Pool', (await conn.getAccountInfo(poolKey)).data);
console.log('pool', poolKey.toBase58(), pool.name, 'custodies:', pool.custodies.map((c) => c.toBase58()));
const show = (v) => (v && typeof v === 'object' && v.toString && !Array.isArray(v) && v.constructor?.name === 'BN' ? v.toString() : v);
for (const c of pool.custodies) {
  const info = await conn.getAccountInfo(c);
  const cu = coder.accounts.decode('Custody', info.data);
  console.log('\ncustody', c.toBase58(), 'mint', cu.mint.toBase58(), 'decimals', cu.decimals, 'isStable', cu.isStable);
  console.log('  oracle', JSON.stringify(cu.oracle, (k, v) => (v?._bn || typeof v === 'bigint' ? String(v) : v)).slice(0, 200));
  console.log('  pricing', JSON.stringify(cu.pricing, (k, v) => (typeof v === 'object' && v?.words ? String(new (require ? Object : Object)(v)) : v)).slice(0, 10));
  for (const k of Object.keys(cu.pricing)) console.log('   pricing.' + k, show(cu.pricing[k])?.toString?.());
  for (const k of Object.keys(cu.assets)) console.log('   assets.' + k, show(cu.assets[k])?.toString?.());
  console.log('   increasePositionBps', cu.increasePositionBps?.toString(), 'decreasePositionBps', cu.decreasePositionBps?.toString(), 'maxPositionSizeUsd', cu.maxPositionSizeUsd?.toString?.());
  await new Promise((r) => setTimeout(r, 400));
}
