// Proves, on a local chain running Swig's real mainnet program, that an AI agent's USDC allowance
// is enforced by Solana itself: the agent can move at most $20 per window out of the user's Swig
// wallet, and only into its own betting pocket. A test token stands in for USDC (same 6 decimals);
// Swig's limit logic does not care which mint it is.
//
// Run on devnet, where Swig is deployed at the same address and test SOL is free:
//      RPC=https://api.devnet.solana.com node allowance.mjs
// (A local validator needs Agave 4.4+, the version mainnet runs: Swig's program is built for it.)

import { Connection, Keypair, LAMPORTS_PER_SOL, SystemProgram, Transaction, sendAndConfirmTransaction } from '@solana/web3.js';
import { createMint, createTransferInstruction, getAccount, getOrCreateAssociatedTokenAccount, mintTo, TOKEN_PROGRAM_ID } from '@solana/spl-token';
import {
  Actions, createEd25519AuthorityInfo, fetchSwig, findSwigPda, getAddAuthorityInstructions,
  getCreateSwigInstruction, getSignInstructions, getSwigWalletAddress,
} from '@swig-wallet/classic';

const conn = new Connection(process.env.RPC ?? 'http://127.0.0.1:8899', 'confirmed');
const usd = (n) => BigInt(Math.round(n * 1e6));
const fmt = (raw) => `$${(Number(raw) / 1e6).toFixed(2)}`;

async function airdrop(kp, sol) {
  for (let i = 0; i < 6; i++) {
    try { const sig = await conn.requestAirdrop(kp.publicKey, sol * LAMPORTS_PER_SOL); await conn.confirmTransaction(sig, 'confirmed'); return; }
    catch (e) { console.log(`airdrop retry ${i + 1}: ${String(e?.message ?? e).slice(0, 80)}`); await new Promise((r) => setTimeout(r, 4000 * (i + 1))); }
  }
  throw new Error('Could not get test SOL from the faucet.');
}
async function send(ixs, signers) {
  const tx = new Transaction().add(...ixs);
  return sendAndConfirmTransaction(conn, tx, signers, { commitment: 'confirmed', skipPreflight: false });
}

const user = Keypair.generate();        // owns the Swig wallet (root authority)
const agent = Keypair.generate();       // the AI agent's key: limited role only
const pocketOwner = Keypair.generate(); // the agent's betting pocket
const stranger = Keypair.generate();    // somewhere the agent must never be able to send money
// Test SOL once for the user, shared with the agent (it pays its own fees) and the pocket.
await airdrop(user, 1);
await send([SystemProgram.transfer({ fromPubkey: user.publicKey, toPubkey: agent.publicKey, lamports: 0.05 * LAMPORTS_PER_SOL }),
  SystemProgram.transfer({ fromPubkey: user.publicKey, toPubkey: pocketOwner.publicKey, lamports: 0.02 * LAMPORTS_PER_SOL })], [user]);

// A token standing in for USDC.
const mint = await createMint(conn, user, user.publicKey, null, 6);

// 1. The user's Swig wallet, with the user as the all-powerful root role.
const id = crypto.getRandomValues(new Uint8Array(32));
const swigAddress = findSwigPda(id);
await send([await getCreateSwigInstruction({ payer: user.publicKey, id, actions: Actions.set().all().get(), authorityInfo: createEd25519AuthorityInfo(user.publicKey) })], [user]);
let swig = await fetchSwig(conn, swigAddress);
const wallet = await getSwigWalletAddress(swig);
const walletAta = await getOrCreateAssociatedTokenAccount(conn, user, mint, wallet, true);
await mintTo(conn, user, mint, walletAta.address, user, usd(100));
const pocketAta = await getOrCreateAssociatedTokenAccount(conn, user, mint, pocketOwner.publicKey);
const strangerAta = await getOrCreateAssociatedTokenAccount(conn, user, mint, stranger.publicKey);

// 2. The agent's role: Token Program only, at most $20 per window, and only into its pocket.
const WINDOW = 216_000n; // slots, roughly a day at ~400 ms a slot
const rootRole = swig.findRolesByEd25519SignerPk(user.publicKey)[0];
const agentActions = Actions.set()
  .programLimit({ programId: TOKEN_PROGRAM_ID })
  .tokenRecurringDestinationLimit({ mint, recurringAmount: usd(20), window: WINDOW, destination: pocketAta.address })
  .get();
await send(await getAddAuthorityInstructions(swig, rootRole.id, createEd25519AuthorityInfo(agent.publicKey), agentActions), [user]);
swig = await fetchSwig(conn, swigAddress);
const agentRole = swig.findRolesByEd25519SignerPk(agent.publicKey)[0];

console.log(`Swig wallet ${wallet.toBase58()} holds ${fmt((await getAccount(conn, walletAta.address)).amount)}`);
console.log(`Agent role ${agentRole.id}: at most $20 per ${WINDOW} slots, only to its pocket\n`);

// 3. What the agent tries.
async function agentMoves(label, amount, toAta, expectOk) {
  swig = await fetchSwig(conn, swigAddress);
  const inner = createTransferInstruction(walletAta.address, toAta, wallet, usd(amount));
  let outcome;
  try {
    const ixs = await getSignInstructions(swig, agentRole.id, [inner], false, { payer: agent.publicKey });
    const sig = await send(ixs, [agent]);
    outcome = { ok: true, detail: `confirmed ${sig.slice(0, 12)}…` };
  } catch (e) {
    const logs = e?.transactionLogs ?? e?.logs ?? [];
    const why = (Array.isArray(logs) ? logs.find((l) => /error|failed|exceed|limit/i.test(l)) : null) ?? String(e?.message ?? e).split('\n')[0];
    outcome = { ok: false, detail: why.slice(0, 160) };
  }
  const pass = outcome.ok === expectOk;
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${label.padEnd(44)} → ${outcome.ok ? 'went through' : 'refused by the chain'} (${outcome.detail})`);
  return pass;
}

const results = [
  await agentMoves('$5 into its pocket (within $20)', 5, pocketAta.address, true),
  await agentMoves('$15 more into its pocket (total $20)', 15, pocketAta.address, true),
  await agentMoves('$1 more (over the $20 limit)', 1, pocketAta.address, false),
  await agentMoves('$1 to a stranger (wrong destination)', 1, strangerAta.address, false),
];

// 4. The allowance refills each window ("$20 a day", not "$20 forever"): a second agent with $5
//    per ~30 slots spends it, is refused, and is allowed again once the window has passed.
const agent2 = Keypair.generate();
await send([SystemProgram.transfer({ fromPubkey: user.publicKey, toPubkey: agent2.publicKey, lamports: 0.05 * LAMPORTS_PER_SOL })], [user]);
const SHORT = 30n;
swig = await fetchSwig(conn, swigAddress);
await send(await getAddAuthorityInstructions(swig, rootRole.id, createEd25519AuthorityInfo(agent2.publicKey),
  Actions.set().programLimit({ programId: TOKEN_PROGRAM_ID }).tokenRecurringDestinationLimit({ mint, recurringAmount: usd(5), window: SHORT, destination: pocketAta.address }).get()), [user]);
swig = await fetchSwig(conn, swigAddress);
const agent2Role = swig.findRolesByEd25519SignerPk(agent2.publicKey)[0];
async function agent2Moves(label, amount, expectOk) {
  swig = await fetchSwig(conn, swigAddress);
  const inner = createTransferInstruction(walletAta.address, pocketAta.address, wallet, usd(amount));
  let ok = true, detail = '';
  try { const sig = await send(await getSignInstructions(swig, agent2Role.id, [inner], false, { payer: agent2.publicKey }), [agent2]); detail = `confirmed ${sig.slice(0, 12)}…`; }
  catch (e) { ok = false; const logs = e?.transactionLogs ?? []; detail = (logs.find((l) => /failed/i.test(l)) ?? String(e?.message ?? e).split('\n')[0]).slice(0, 140); }
  const pass = ok === expectOk;
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${label.padEnd(44)} → ${ok ? 'went through' : 'refused by the chain'} (${detail})`);
  return pass;
}
console.log(`\nAgent 2: at most $5 per ${SHORT} slots`);
results.push(await agent2Moves('$5 (its whole window)', 5, true));
results.push(await agent2Moves('$1 more in the same window', 1, false));
const start = await conn.getSlot();
while ((await conn.getSlot()) < start + Number(SHORT) + 2) await new Promise((r) => setTimeout(r, 1000));
results.push(await agent2Moves('$5 after the window passed (refilled)', 5, true));

console.log(`\nSwig wallet now ${fmt((await getAccount(conn, walletAta.address)).amount)}, pocket ${fmt((await getAccount(conn, pocketAta.address)).amount)}, stranger ${fmt((await getAccount(conn, strangerAta.address)).amount)}`);
console.log(results.every(Boolean) ? '\nALL CHECKS PASSED: the allowance is enforced on chain.' : '\nSOME CHECKS FAILED.');
process.exit(results.every(Boolean) ? 0 : 1);
