// Swap SOL for USDC in the deploy wallet, through Jupiter, on MAINNET. Real money: its owner runs it.
//
//   node onchain/scripts/swap-sol-usdc.mjs 1          shows the quote, sends nothing
//   node onchain/scripts/swap-sol-usdc.mjs 1 --send   makes the swap
//
// The wallet keeps at least 0.3 SOL for fees and rent.

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Connection, Keypair, LAMPORTS_PER_SOL, VersionedTransaction } from '@solana/web3.js';

const KEY = fileURLToPath(new URL('../.keys/mainnet-deployer.json', import.meta.url));
const ENV = fileURLToPath(new URL('../../.env.local', import.meta.url));
const SOL = 'So11111111111111111111111111111111111111112';
const USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const API = 'https://api.jup.ag/swap/v1';
const KEEP = 0.3;

const env = (() => { try { return Object.fromEntries(readFileSync(ENV, 'utf8').split('\n').filter((l) => l.includes('=') && !l.trim().startsWith('#')).map((l) => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim().replace(/^["']|["']$/g, '')]; })); } catch { return {}; } })();
const headers = { 'content-type': 'application/json', ...(env.JUPITER_API_KEY ? { 'x-api-key': env.JUPITER_API_KEY } : {}) };
const json = async (r) => { if (!r.ok) throw new Error(`Jupiter answered ${r.status}: ${(await r.text()).slice(0, 200)}`); return r.json(); };

const sol = Number(process.argv[2]);
const send = process.argv.includes('--send');
if (!(sol > 0)) { console.error('Give the amount of SOL, for example: node onchain/scripts/swap-sol-usdc.mjs 1'); process.exit(1); }

const owner = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(KEY, 'utf8'))));
const conn = new Connection(env.SOLANA_RPC_URL || env.NEXT_PUBLIC_SOLANA_RPC_URL || 'https://api.mainnet-beta.solana.com', 'confirmed');
const have = (await conn.getBalance(owner.publicKey)) / LAMPORTS_PER_SOL;
if (have - sol < KEEP) { console.error(`The wallet holds ${have} SOL. Swapping ${sol} would leave less than ${KEEP} SOL for fees.`); process.exit(1); }

const quote = await json(await fetch(`${API}/quote?inputMint=${SOL}&outputMint=${USDC}&amount=${Math.round(sol * LAMPORTS_PER_SOL)}&slippageBps=50`, { headers }));
const out = Number(quote.outAmount) / 1e6, least = Number(quote.otherAmountThreshold) / 1e6;
console.log(`wallet   ${owner.publicKey.toBase58()} (${have} SOL)`);
console.log(`swap     ${sol} SOL for about ${out.toFixed(2)} USDC, at least ${least.toFixed(2)}`);
console.log(`rate     ${(out / sol).toFixed(2)} USDC a SOL, price impact ${(Number(quote.priceImpactPct) * 100).toFixed(3)}%`);
if (!send) { console.log('Nothing sent. Add --send to make the swap.'); process.exit(0); }

const { swapTransaction } = await json(await fetch(`${API}/swap`, { method: 'POST', headers, body: JSON.stringify({ quoteResponse: quote, userPublicKey: owner.publicKey.toBase58(), wrapAndUnwrapSol: true, dynamicComputeUnitLimit: true, prioritizationFeeLamports: { priorityLevelWithMaxLamports: { maxLamports: 1_000_000, priorityLevel: 'high' } } }) }));
const tx = VersionedTransaction.deserialize(Buffer.from(swapTransaction, 'base64'));
tx.sign([owner]);
const sig = await conn.sendRawTransaction(tx.serialize(), { maxRetries: 5 });
const bh = await conn.getLatestBlockhash('confirmed');
const r = await conn.confirmTransaction({ signature: sig, ...bh }, 'confirmed');
console.log(`${r.value.err ? 'FAILED' : 'done'}     https://explorer.solana.com/tx/${sig}`);
if (r.value.err) { console.error(JSON.stringify(r.value.err)); process.exit(1); }
