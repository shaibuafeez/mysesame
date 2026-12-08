// Send USDC from the deploy wallet to an address, on MAINNET. Real money: its owner runs it.
//
//   node onchain/scripts/send-usdc.mjs <address> 20          shows what would be sent
//   node onchain/scripts/send-usdc.mjs <address> 20 --send   sends it
//   add --sol 0.1 to send that much SOL in the same transaction

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { ComputeBudgetProgram, Connection, Keypair, PublicKey, SystemProgram, Transaction, sendAndConfirmTransaction } from '@solana/web3.js';
import { createAssociatedTokenAccountIdempotentInstruction, createTransferCheckedInstruction, getAccount, getAssociatedTokenAddressSync } from '@solana/spl-token';

const KEY = fileURLToPath(new URL('../.keys/mainnet-deployer.json', import.meta.url));
const ENV = fileURLToPath(new URL('../../.env.local', import.meta.url));
const USDC = new PublicKey('EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v');
const env = (() => { try { return Object.fromEntries(readFileSync(ENV, 'utf8').split('\n').filter((l) => l.includes('=') && !l.trim().startsWith('#')).map((l) => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim().replace(/^["']|["']$/g, '')]; })); } catch { return {}; } })();

const usd = Number(process.argv[3]);
const send = process.argv.includes('--send');
const solAt = process.argv.indexOf('--sol');
const sol = solAt > 0 ? Number(process.argv[solAt + 1]) : 0;
if (!(sol >= 0)) { console.error('Give --sol a number.'); process.exit(1); }
let to;
try { to = new PublicKey(process.argv[2]); } catch { console.error('That is not a Solana address.'); process.exit(1); }
if (!(usd > 0)) { console.error('Give the amount, for example: node onchain/scripts/send-usdc.mjs <address> 20'); process.exit(1); }

const owner = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(KEY, 'utf8'))));
const conn = new Connection(env.SOLANA_RPC_URL || env.NEXT_PUBLIC_SOLANA_RPC_URL || 'https://api.mainnet-beta.solana.com', 'confirmed');
const from = getAssociatedTokenAddressSync(USDC, owner.publicKey);
const dest = getAssociatedTokenAddressSync(USDC, to, true);
const have = await getAccount(conn, from).then((a) => Number(a.amount) / 1e6, () => 0);
const info = await conn.getAccountInfo(to);
const destHas = await getAccount(conn, dest).then((a) => Number(a.amount) / 1e6, () => null);
console.log(`from     ${owner.publicKey.toBase58()} (${have} USDC)`);
console.log(`to       ${to.toBase58()} (${info ? `${info.lamports / 1e9} SOL` : 'no SOL, never used'}, ${destHas === null ? 'no USDC account yet, one will be made' : `${destHas} USDC`})`);
console.log(`amount   ${usd} USDC${sol ? ` and ${sol} SOL` : ''}`);
if (sol && (await conn.getBalance(owner.publicKey)) / 1e9 - sol < 0.3) { console.error('That would leave the wallet under 0.3 SOL. Nothing sent.'); process.exit(1); }
if (info && !info.owner.equals(new PublicKey('11111111111111111111111111111111'))) { console.error('That address is not a plain wallet. Nothing sent.'); process.exit(1); }
if (have < usd) { console.error(`The wallet holds ${have} USDC. Nothing sent.`); process.exit(1); }
if (!send) { console.log('Nothing sent. Add --send to send it.'); process.exit(0); }

const tx = new Transaction().add(
  ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 20_000 }),
  createAssociatedTokenAccountIdempotentInstruction(owner.publicKey, dest, to, USDC),
  createTransferCheckedInstruction(from, USDC, dest, owner.publicKey, BigInt(Math.round(usd * 1e6)), 6),
);
if (sol) tx.add(SystemProgram.transfer({ fromPubkey: owner.publicKey, toPubkey: to, lamports: Math.round(sol * 1e9) }));
const sig = await sendAndConfirmTransaction(conn, tx, [owner], { commitment: 'confirmed' });
console.log(`done     https://explorer.solana.com/tx/${sig}`);
