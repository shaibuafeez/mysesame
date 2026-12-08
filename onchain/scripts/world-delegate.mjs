// Can World take a bet's stake from someone else's balance, using Solana's built-in approval?
//
// The idea: the owner approves the agent's key for some CASH (Token-2022 "approve"). The agent signs
// a World bet, but the stake comes straight from the owner's balance, with no move step first.
//
// This runs World's real betting program on a local validator holding copies of the mainnet accounts
// one bet touches. Mainnet is only read. Nothing is signed for mainnet or sent to it.
//
//   node onchain/scripts/world-delegate.mjs <World event ticker>
//
// Three runs of the same bet, built by World for the agent's key:
//   A  as World built it, paid from the agent's own balance (the control: how far does a normal bet get here)
//   B  the paying balance swapped for the owner's, which has approved the agent
//   C  the paying balance swapped for a stranger's, with no approval (must fail, or the test proves nothing)
// As in world-shield.mjs, a bet that reaches World's market program (JanusXpm…) stops there with
// "Program is not deployed"; that is the local validator's limit, the same in every run.

import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(new URL('../../package.json', import.meta.url));
const { AddressLookupTableProgram, ComputeBudgetProgram, Connection, Keypair, LAMPORTS_PER_SOL, PublicKey, TransactionInstruction, TransactionMessage, VersionedTransaction } = require('@solana/web3.js');
const { getAssociatedTokenAddressSync } = require('@solana/spl-token');

const ROOT = new URL('../../', import.meta.url).pathname;
const env = Object.fromEntries(readFileSync(join(ROOT, '.env.local'), 'utf8').split('\n').filter((l) => l.includes('=') && !l.trim().startsWith('#')).map((l) => { const i = l.indexOf('='); return [l.slice(0, i).trim().replace(/^export\s+/, ''), l.slice(i + 1).trim().replace(/^['"]|['"]$/g, '')]; }));
const ticker = process.argv[2];
if (!ticker) { console.log('usage: node onchain/scripts/world-delegate.mjs <World event ticker>'); process.exit(1); }
const MAINNET = env.SOLANA_RPC_URL || env.NEXT_PUBLIC_SOLANA_RPC_URL || 'https://api.mainnet-beta.solana.com';
const main = new Connection(MAINNET, 'confirmed');
const local = new Connection('http://127.0.0.1:8899', 'confirmed');
const T22 = new PublicKey('TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb');
const CASH = new PublicKey('CASHx9KJUStyftLFWGvEVf59SGeG9sh5FfcnZMVPCASH');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const getW = async (base, path) => (await fetch(base + path, { headers: { 'x-api-key': env.WORLD_API_KEY } })).json();

const DIR = mkdtempSync(join(tmpdir(), 'world-delegate-'));
let validator = null;
process.on('exit', () => { try { validator?.kill('SIGINT'); } catch {} try { rmSync(DIR, { recursive: true, force: true }); } catch {} });
const agent = Keypair.generate(), owner = Keypair.generate(), stranger = Keypair.generate();
const ata = (who) => getAssociatedTokenAddressSync(CASH, who, true, T22);
const agentCash = ata(agent.publicKey), ownerCash = ata(owner.publicKey), strangerCash = ata(stranger.publicKey);

const ev = await getW('https://api.world.xyz', `/api/v1/event/${encodeURIComponent(ticker)}?withNestedMarkets=true`);
const market = (ev?.markets ?? ev?.event?.markets ?? [])[0]?.ticker;
if (!market) { console.log('no market for that event'); process.exit(1); }
const quote = async (amount) => {
  const full = await getW('https://api.world.xyz', `/api/v1/market/${encodeURIComponent(market)}`);
  const yes = full.accounts[CASH.toBase58()].yesMint;
  const o = await getW('https://quote-api.world.xyz', `/order?${new URLSearchParams({ userPublicKey: agent.publicKey.toBase58(), inputMint: CASH.toBase58(), outputMint: yes, amount: String(amount), dynamicComputeUnitLimit: 'true', transactionVersion: 'v0' })}`);
  if (!o?.transaction) throw new Error('World built no transaction: ' + JSON.stringify(o).slice(0, 200));
  const tx = VersionedTransaction.deserialize(Buffer.from(o.transaction, 'base64'));
  const luts = (await Promise.all(tx.message.addressTableLookups.map(async (l) => (await main.getAddressLookupTable(l.accountKey)).value))).filter(Boolean);
  const dec = TransactionMessage.decompile(tx.message, { addressLookupTableAccounts: luts });
  return { ix: dec.instructions.find((i) => i.programId.toBase58().startsWith('DF1ow4')), all: dec.instructions };
};
const first = await quote(2_000_000);
const uses = first.ix.keys.filter((k) => k.pubkey.equals(agentCash)).length;
console.log('market', market, '| the bet names the agent\'s CASH balance', uses, 'time(s), the agent', first.ix.keys.filter((k) => k.pubkey.equals(agent.publicKey)).length, 'time(s)');
if (!uses) { console.log('the bet does not name the agent CASH balance; cannot swap it'); process.exit(1); }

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
keys.forEach((k, i) => { if (infos[i] && !infos[i].executable && k !== agentCash.toBase58()) save(k, infos[i]); });
// A real CASH balance's bytes as the template; then three copies with different owners and approvals.
let template = infos.find((x) => x && x.owner.equals(T22) && x.data.length >= 165 && x.data[165] === 2 && new PublicKey(x.data.subarray(0, 32)).equals(CASH));
if (!template) {
  const big = await main.getTokenLargestAccounts(CASH);
  template = await main.getAccountInfo(big.value[0].address);
}
if (!template) throw new Error('no CASH balance to copy');
const balance = (holder, amount, approved = null, approvedAmount = 0n) => {
  const b = Buffer.from(template.data);
  holder.toBuffer().copy(b, 32);
  b.writeBigUInt64LE(amount, 64);
  b.fill(0, 72, 108); b.writeBigUInt64LE(0n, 121); b.fill(0, 129, 165);       // no approval, no close authority
  if (approved) { b.writeUInt32LE(1, 72); approved.toBuffer().copy(b, 76); b.writeBigUInt64LE(approvedAmount, 121); }
  return b;
};
save(agentCash.toBase58(), template, balance(agent.publicKey, 10_000_000n));
save(ownerCash.toBase58(), template, balance(owner.publicKey, 10_000_000n, agent.publicKey, 10_000_000n));
save(strangerCash.toBase58(), template, balance(stranger.publicKey, 10_000_000n));

const args = ['--reset', '--quiet', '--ledger', join(DIR, 'ledger'), '--url', MAINNET, '--warp-slot', String(await main.getSlot())];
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
await local.confirmTransaction(await local.requestAirdrop(agent.publicKey, 5 * LAMPORTS_PER_SOL), 'confirmed');
const recent = await local.getSlot('finalized');
const [mkLut, lut] = AddressLookupTableProgram.createLookupTable({ authority: agent.publicKey, payer: agent.publicKey, recentSlot: recent });
await send([mkLut], [agent]);
const addrs = [...keys.filter((k) => !first.ix.keys.find((x) => x.pubkey.toBase58() === k)?.isSigner), ownerCash.toBase58(), strangerCash.toBase58()].map((k) => new PublicKey(k));
for (let i = 0; i < addrs.length; i += 20) await send([AddressLookupTableProgram.extendLookupTable({ lookupTable: lut, authority: agent.publicKey, payer: agent.publicKey, addresses: addrs.slice(i, i + 20) })], [agent]);
await sleep(1500);
const table = (await local.getAddressLookupTable(lut)).value;
for (const [n, a] of [['agent', agentCash], ['owner', ownerCash], ['stranger', strangerCash]]) {
  const t = (await local.getParsedAccountInfo(a)).value?.data?.parsed?.info;
  console.log(`  ${n} balance: ${t?.tokenAmount?.uiAmountString} CASH, approved key: ${t?.delegate ? (t.delegate === agent.publicKey.toBase58() ? 'the agent' : t.delegate) : 'none'}${t?.delegatedAmount ? ` for ${t.delegatedAmount.uiAmountString}` : ''}`);
}

const q = await quote(2_000_000);
const CU = ComputeBudgetProgram.setComputeUnitLimit({ units: 1_400_000 });
const swap = (ix, to) => new TransactionInstruction({ programId: ix.programId, data: ix.data, keys: ix.keys.map((k) => (k.pubkey.equals(agentCash) ? { ...k, pubkey: to } : k)) });
const run = async (label, ix) => {
  const { blockhash } = await local.getLatestBlockhash();
  const tx = new VersionedTransaction(new TransactionMessage({ payerKey: agent.publicKey, recentBlockhash: blockhash, instructions: [CU, ix] }).compileToV0Message([table]));
  const r = await local.simulateTransaction(tx, { sigVerify: false, replaceRecentBlockhash: true });
  const logs = r.value.logs ?? [];
  const janus = logs.some((l) => l.startsWith('Program JanusXpm3gsW3c9ErNoUgHppL8dGLvZKB7uekkJEYFP invoke'));
  const moved = logs.filter((l) => /Instruction: Transfer/.test(l)).length;
  console.log(`\n${label}\n  reached World's market program: ${janus ? 'yes' : 'no'} | token moves logged: ${moved} | error: ${JSON.stringify(r.value.err)}`);
  for (const l of logs.filter((l) => !/consumed|ComputeBudget/.test(l)).slice(0, 40)) console.log('    ' + l.slice(0, 170));
};
await run('A  paid from the agent\'s own balance (as World built it)', q.ix);
await run('B  paid from the owner\'s balance, which has approved the agent', swap(q.ix, ownerCash));
await run('C  paid from a stranger\'s balance, no approval', swap(q.ix, strangerCash));
process.exit(0);
