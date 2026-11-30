// Reads the Jupiter Perps program's published Anchor interface (IDL) from Solana and saves it.
//   node scripts/perps-idl.mjs lib/perps/idl.json
import { Connection, PublicKey } from '@solana/web3.js';
import { inflateSync } from 'node:zlib';
import { readFileSync, writeFileSync } from 'node:fs';
const env = Object.fromEntries(readFileSync('.env.local', 'utf8').split('\n').filter((l) => /^[A-Z_]+=/.test(l)).map((l) => [l.split('=')[0], l.slice(l.indexOf('=') + 1).replace(/^"|"$/g, '')]));
const conn = new Connection(env.NEXT_PUBLIC_SOLANA_RPC_URL || 'https://api.mainnet-beta.solana.com', 'confirmed');
const program = new PublicKey('PERPHjGBqRHArX4DySjwM6UJHiR3sWAatqfdBS2qQJu');
// Anchor's on-chain IDL account: createWithSeed(base = PDA([] , program), "anchor:idl", program)
const [base] = PublicKey.findProgramAddressSync([], program);
const idlAddr = await PublicKey.createWithSeed(base, 'anchor:idl', program);
console.log('idl account', idlAddr.toBase58());
const acct = await conn.getAccountInfo(idlAddr);
if (!acct) { console.log('no on-chain IDL'); process.exit(0); }
const data = acct.data;
const len = data.readUInt32LE(8 + 32);
const json = inflateSync(data.subarray(8 + 32 + 4, 8 + 32 + 4 + len)).toString('utf8');
const idl = JSON.parse(json);
writeFileSync(process.argv[2], JSON.stringify(idl, null, 1));
console.log('name', idl.name ?? idl.metadata?.name, 'version', idl.version ?? idl.metadata?.version, 'instructions', idl.instructions.length, 'accounts', (idl.accounts || []).length);
console.log('instructions:', idl.instructions.map((i) => i.name).filter((n) => /request|position/i.test(n)).join(', '));
