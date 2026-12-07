// World's swap program refuses to share a transaction with programs outside its own list.
//
// This runs World's real betting program (DF1ow4…, DFlow's swap orchestrator) on a local validator
// that holds copies of every mainnet account one World bet touches, and simulates the same bet in
// different company. Mainnet is only read. Nothing is signed for mainnet or sent to it.
//
//   node onchain/scripts/world-shield.mjs <World event ticker>
//
// Needs WORLD_API_KEY and SOLANA_RPC_URL (a mainnet RPC) in .env.local, solana-test-validator, and the
// agent-wallet test build at onchain/target/deploy/sesame_limits_test.so (see onchain/tests/agent.test.ts).
//
// Reading the results: a bet that reaches World's market program (JanusXpm…) got past the guard. It then
// stops with "Program is not deployed", because Janus is built for a newer program format than the local
// validator runs; that stop is the same in every variant and says nothing about the guard. A bet that
// stops inside DF1ow4 with InvalidInstructionData (15999) was refused by the guard.

import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
const require = createRequire(new URL('../../package.json', import.meta.url));
const { AddressLookupTableProgram, ComputeBudgetProgram, Connection, Keypair, LAMPORTS_PER_SOL, PublicKey, SystemProgram, TransactionInstruction, TransactionMessage, VersionedTransaction } = require('@solana/web3.js');
const { createTransferCheckedInstruction, getAssociatedTokenAddressSync } = require('@solana/spl-token');

const ROOT = new URL('../../', import.meta.url).pathname;
const env = Object.fromEntries(readFileSync(join(ROOT, '.env.local'), 'utf8').split('\n').filter((l) => l.includes('=') && !l.trim().startsWith('#')).map((l) => { const i = l.indexOf('='); return [l.slice(0, i).trim().replace(/^export\s+/, ''), l.slice(i + 1).trim().replace(/^['"]|['"]$/g, '')]; }));
const ticker = process.argv[2];
if (!ticker) { console.log('usage: node onchain/scripts/world-shield.mjs <World event ticker>'); process.exit(1); }
const MAINNET = env.SOLANA_RPC_URL || env.NEXT_PUBLIC_SOLANA_RPC_URL || 'https://api.mainnet-beta.solana.com';
const main = new Connection(MAINNET, 'confirmed');
const local = new Connection('http://127.0.0.1:8899', 'confirmed');
const LIMITS = new PublicKey('9kx41qBz6YGCNFrVMkLTEG5ge4Ea4wP2p6M2boauSrFq');
const T22 = new PublicKey('TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb');
const CASH = new PublicKey('CASHx9KJUStyftLFWGvEVf59SGeG9sh5FfcnZMVPCASH');
const MEMO = new PublicKey('MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const disc = (n) => createHash('sha256').update(`global:${n}`).digest().subarray(0, 8);
const u64 = (n) => { const b = Buffer.alloc(8); b.writeBigUInt64LE(BigInt(n)); return b; };
const u32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32LE(n); return b; };
const getW = async (base, path) => (await fetch(base + path, { headers: { 'x-api-key': env.WORLD_API_KEY } })).json();

const DIR = mkdtempSync(join(tmpdir(), 'world-shield-'));
let validator = null;
process.on('exit', () => { try { validator?.kill('SIGINT'); } catch {} try { rmSync(DIR, { recursive: true, force: true }); } catch {} });
const owner = Keypair.generate(), agent = Keypair.generate();
const state = PublicKey.findProgramAddressSync([Buffer.from('agent'), owner.publicKey.toBuffer()], LIMITS)[0];
const wallet = PublicKey.findProgramAddressSync([Buffer.from('wallet'), state.toBuffer()], LIMITS)[0];
const walletCash = getAssociatedTokenAddressSync(CASH, wallet, true, T22);

// 1. World builds a $2 bet for the wallet (CASH in, YES out).
const ev = await getW('https://api.world.xyz', `/api/v1/event/${encodeURIComponent(ticker)}?withNestedMarkets=true`);
const market = (ev?.markets ?? ev?.event?.markets ?? [])[0]?.ticker;
if (!market) { console.log('no market for that event'); process.exit(1); }
const quote = async (amount) => {
  const full = await getW('https://api.world.xyz', `/api/v1/market/${encodeURIComponent(market)}`);
  const yes = full.accounts[CASH.toBase58()].yesMint;
  const o = await getW('https://quote-api.world.xyz', `/order?${new URLSearchParams({ userPublicKey: wallet.toBase58(), inputMint: CASH.toBase58(), outputMint: yes, amount: String(amount), dynamicComputeUnitLimit: 'true', transactionVersion: 'v0' })}`);
  if (!o?.transaction) throw new Error('World built no transaction: ' + JSON.stringify(o).slice(0, 200));
  const tx = VersionedTransaction.deserialize(Buffer.from(o.transaction, 'base64'));
  const luts = (await Promise.all(tx.message.addressTableLookups.map(async (l) => (await main.getAddressLookupTable(l.accountKey)).value))).filter(Boolean);
  const dec = TransactionMessage.decompile(tx.message, { addressLookupTableAccounts: luts });
  return { ix: dec.instructions.find((i) => i.programId.toBase58().startsWith('DF1ow4')), all: dec.instructions };
};
const first = await quote(2_000_000);
console.log('market', market, '| bettor (agent wallet)', wallet.toBase58());

// 2. Copies of every account it touches; World's programs are cloned from mainnet.
mkdirSync(join(DIR, 'accts'));
const keys = [...new Set([first.ix.programId, ...first.ix.keys.map((k) => k.pubkey)].map((k) => k.toBase58()))];
const infos = await main.getMultipleAccountsInfo(keys.map((k) => new PublicKey(k)));
const builtIn = new Set(['TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA', T22.toBase58()]);
const programs = keys.filter((k, i) => infos[i]?.executable && infos[i].owner.toBase58() === 'BPFLoaderUpgradeab1e11111111111111111111111' && !builtIn.has(k));
const files = [];
const save = (key, info, data = info.data) => {
  const f = join(DIR, 'accts', `${key}.json`);
  writeFileSync(f, JSON.stringify({ pubkey: key, account: { lamports: info.lamports, data: [Buffer.from(data).toString('base64'), 'base64'], owner: info.owner.toBase58(), executable: false, rentEpoch: 0, space: data.length } }));
  files.push(key, f);
};
keys.forEach((k, i) => { if (infos[i] && !infos[i].executable && k !== wallet.toBase58()) save(k, infos[i]); });
// The wallet holds 10 CASH locally: a real CASH account's bytes, re-owned to the wallet.
const ti = infos.findIndex((x) => x && x.owner.equals(T22) && x.data.length >= 165 && x.data[165] === 2 && new PublicKey(x.data.subarray(0, 32)).equals(CASH));
if (ti < 0) throw new Error('no CASH account among the bet accounts to copy');
const template = infos[ti];
const cash = Buffer.from(template.data);
wallet.toBuffer().copy(cash, 32);
cash.writeBigUInt64LE(10_000_000n, 64);
cash.fill(0, 72, 76); cash.fill(0, 129, 133);
save(walletCash.toBase58(), template, cash);

// 3. The local validator, at mainnet's slot, with the agent-wallet test build of Sesame Limits.
const args = ['--reset', '--quiet', '--ledger', join(DIR, 'ledger'), '--url', MAINNET, '--warp-slot', String(await main.getSlot()),
  '--bpf-program', LIMITS.toBase58(), join(ROOT, 'onchain/target/deploy/sesame_limits_test.so')];
for (const p of programs) args.push('--clone-upgradeable-program', p);
for (let i = 0; i < files.length; i += 2) args.push('--account', files[i], files[i + 1]);
validator = spawn('solana-test-validator', args, { stdio: 'ignore' });
for (let i = 0; i < 90; i++) { try { await local.getLatestBlockhash(); break; } catch { await sleep(1000); } }

const send = async (ixs, signers) => {
  const { blockhash } = await local.getLatestBlockhash();
  const tx = new VersionedTransaction(new TransactionMessage({ payerKey: signers[0].publicKey, recentBlockhash: blockhash, instructions: ixs }).compileToV0Message());
  tx.sign(signers);
  await local.confirmTransaction(await local.sendTransaction(tx), 'confirmed');
};
for (const k of [owner, agent]) await local.confirmTransaction(await local.requestAirdrop(k.publicKey, 5 * LAMPORTS_PER_SOL), 'confirmed');
await send([SystemProgram.transfer({ fromPubkey: owner.publicKey, toPubkey: wallet, lamports: 0.05 * LAMPORTS_PER_SOL })], [owner]);
await send([new TransactionInstruction({
  programId: LIMITS,
  keys: [{ pubkey: owner.publicKey, isSigner: true, isWritable: true }, { pubkey: agent.publicKey, isSigner: false, isWritable: false }, { pubkey: state, isSigner: false, isWritable: true }, { pubkey: wallet, isSigner: false, isWritable: false }, { pubkey: SystemProgram.programId, isSigner: false, isWritable: false }],
  data: Buffer.concat([disc('open_agent'), u64(20_000_000), u64(5_000_000), u32(1), CASH.toBuffer()]),
})], [owner]);
const recent = await local.getSlot('finalized');
const [mkLut, lut] = AddressLookupTableProgram.createLookupTable({ authority: agent.publicKey, payer: agent.publicKey, recentSlot: recent });
await send([mkLut], [agent]);
const addrs = keys.filter((k) => k !== wallet.toBase58() && !first.ix.keys.find((x) => x.pubkey.toBase58() === k)?.isSigner).map((k) => new PublicKey(k));
for (let i = 0; i < addrs.length; i += 20) await send([AddressLookupTableProgram.extendLookupTable({ lookupTable: lut, authority: agent.publicKey, payer: agent.publicKey, addresses: addrs.slice(i, i + 20) })], [agent]);
await sleep(1500);
const table = (await local.getAddressLookupTable(lut)).value;

// 4. The same bet in different company. Signatures are not checked: World's Lander co-signature and
//    the wallet's (a program address) cannot exist at the top level, and neither is what is tested.
const simulate = async (label, ixs, payer = agent.publicKey) => {
  const { blockhash } = await local.getLatestBlockhash();
  const tx = new VersionedTransaction(new TransactionMessage({ payerKey: payer, recentBlockhash: blockhash, instructions: ixs }).compileToV0Message([table]));
  const r = await local.simulateTransaction(tx, { sigVerify: false, replaceRecentBlockhash: true });
  const logs = r.value.logs ?? [];
  const past = logs.some((l) => l.startsWith('Program JanusXpm3gsW3c9ErNoUgHppL8dGLvZKB7uekkJEYFP invoke'));
  const refused = logs.some((l) => /DF1ow4\w+ failed: custom program error: 0x3e7f/.test(l));
  console.log(`${past ? 'passes the guard ' : refused ? 'REFUSED by guard ' : 'other            '} ${label}`);
  return { past, refused };
};
const q = await quote(2_000_000);
const CU = ComputeBudgetProgram.setComputeUnitLimit({ units: 1_400_000 });
const wrap = (ix) => new TransactionInstruction({
  programId: LIMITS,
  keys: [{ pubkey: agent.publicKey, isSigner: true, isWritable: false }, { pubkey: state, isSigner: false, isWritable: true }, { pubkey: wallet, isSigner: false, isWritable: true }, { pubkey: ix.programId, isSigner: false, isWritable: false },
    ...ix.keys.map((k) => ({ pubkey: k.pubkey, isSigner: k.pubkey.equals(wallet) ? false : k.isSigner, isWritable: k.isWritable }))],
  data: Buffer.concat([disc('bet'), u32(ix.data.length), Buffer.from(ix.data)]),
});
const ours = () => new TransactionInstruction({ programId: LIMITS, keys: [{ pubkey: owner.publicKey, isSigner: true, isWritable: false }, { pubkey: state, isSigner: false, isWritable: true }], data: Buffer.concat([disc('set_agent'), agent.publicKey.toBuffer(), u64(20_000_000), u64(5_000_000)]) });
const nudge = () => SystemProgram.transfer({ fromPubkey: agent.publicKey, toPubkey: wallet, lamports: 1 });
const touch = () => createTransferCheckedInstruction(walletCash, CASH, walletCash, wallet, 1n, 6, [], T22);
const memo = () => new TransactionInstruction({ programId: MEMO, keys: [], data: Buffer.from('sesame') });
const alt = () => AddressLookupTableProgram.createLookupTable({ authority: agent.publicKey, payer: agent.publicKey, recentSlot: recent })[0];

await simulate('World transaction exactly as World built it', q.all, wallet);
await simulate('World instruction alone', [CU, q.ix]);
await simulate('with System Program transfers before and after', [CU, nudge(), q.ix, nudge()]);
await simulate('with Token-2022 moves on the bettor CASH account before and after', [CU, touch(), q.ix, touch()]);
await simulate('with a Memo after', [CU, q.ix, memo()]);
await simulate('with an Address Lookup Table instruction after', [CU, q.ix, alt()]);
await simulate('with a Sesame Limits instruction before', [CU, ours(), q.ix]);
await simulate('with a Sesame Limits instruction after', [CU, q.ix, ours()]);
await simulate('called from inside Sesame Limits (bet)', [CU, wrap(q.ix)]);
process.exit(0);
