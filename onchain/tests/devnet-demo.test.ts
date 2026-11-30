// Leaves a public proof of Sesame Limits on devnet: an allowance opened, a stake paid within the
// limits, a stake over the per-bet cap REFUSED by the program, a revoke, and a stake after the revoke
// REFUSED. Refused stakes are sent without preflight so they land on chain as failed transactions,
// with the program's own error, for anyone to open on Solana Explorer. Uses a throwaway test token.
// Run: LIMITS_DEVNET=1 npx vitest run onchain/tests/devnet-demo.test.ts
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { ComputeBudgetProgram, Connection, Keypair, LAMPORTS_PER_SOL, SystemProgram, Transaction, sendAndConfirmTransaction, type TransactionInstruction } from '@solana/web3.js';
import { createAccount, createMint, mintTo, transfer } from '@solana/spl-token';
import { allowancePda, fetchAllowance, openIx, revokeIx, spendIx, vaultPda } from '@/lib/agent/limits';

const KEY = fileURLToPath(new URL('../.keys/devnet-deployer.json', import.meta.url));
const OUT = fileURLToPath(new URL('../devnet-proof.json', import.meta.url));
const tx = (sig: string) => `https://explorer.solana.com/tx/${sig}?cluster=devnet`;
const $ = (usd: number) => BigInt(Math.round(usd * 1e6));

describe.skipIf(!process.env.LIMITS_DEVNET)('Sesame Limits, public proof on devnet', { timeout: 300_000 }, () => {
  it('opens, pays within limits, refuses over the cap, revokes, refuses after revoke', async () => {
    const conn = new Connection('https://api.devnet.solana.com', 'confirmed');
    const payer = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(KEY, 'utf8'))));
    const owner = Keypair.generate(), agent = Keypair.generate(), pocketOwner = Keypair.generate();
    let n = 0;
    const ok = (ix: TransactionInstruction, ...signers: Keypair[]) =>
      sendAndConfirmTransaction(conn, new Transaction().add(ComputeBudgetProgram.setComputeUnitLimit({ units: 200_000 + n++ }), ix), [payer, ...signers], { commitment: 'confirmed' });
    /** Sent without preflight, so a refusal lands on chain as a failed transaction. */
    const refused = async (ix: TransactionInstruction, ...signers: Keypair[]) => {
      const t = new Transaction().add(ComputeBudgetProgram.setComputeUnitLimit({ units: 200_000 + n++ }), ix);
      const { blockhash, lastValidBlockHeight } = await conn.getLatestBlockhash('confirmed');
      t.recentBlockhash = blockhash; t.feePayer = payer.publicKey; t.sign(payer, ...signers);
      const sig = await conn.sendRawTransaction(t.serialize(), { skipPreflight: true });
      // This web3.js throws when a confirmed transaction failed; the failure is what we want.
      let thrown: unknown = null;
      try { await conn.confirmTransaction({ signature: sig, blockhash, lastValidBlockHeight }, 'confirmed'); } catch (e) { thrown = e; }
      const st = await conn.getTransaction(sig, { commitment: 'confirmed', maxSupportedTransactionVersion: 0 });
      return { sig, err: JSON.stringify(st?.meta?.err ?? thrown ?? null) };
    };

    // Setup: a test token, the owner's balance, the agent's pocket.
    await ok(SystemProgram.transfer({ fromPubkey: payer.publicKey, toPubkey: owner.publicKey, lamports: 0.05 * LAMPORTS_PER_SOL }));
    const mint = await createMint(conn, payer, payer.publicKey, null, 6);
    const ownerAta = await createAccount(conn, payer, mint, owner.publicKey);
    const pocket = await createAccount(conn, payer, mint, pocketOwner.publicKey);
    await mintTo(conn, payer, mint, ownerAta, payer, $(100));

    const proof: Record<string, string> = {};
    const step = (m: string) => process.stdout.write(`step: ${m}\n`);
    step('open'); proof.open = await ok(openIx({ owner: owner.publicKey, agent: agent.publicKey, pocket, mint, dailyCap: $(20), perBetCap: $(5) }), owner);
    step('fund'); proof.fund = await transfer(conn, payer, ownerAta, vaultPda(allowancePda(owner.publicKey)), owner, $(20));
    step('stake'); proof.stakeWithinLimits = await ok(spendIx(owner.publicKey, agent.publicKey, pocket, $(5)), agent);

    step('over'); const over = await refused(spendIx(owner.publicKey, agent.publicKey, pocket, $(6)), agent);
    expect(over.err).toContain('6003'); // OverPerBetCap
    proof.refusedOverPerBetCap = over.sig;

    step('revoke ' + over.err); proof.revoke = await ok(revokeIx(owner.publicKey, ownerAta), owner);
    step('after'); const afterRevoke = await refused(spendIx(owner.publicKey, agent.publicKey, pocket, $(1)), agent);
    step('afterErr ' + afterRevoke.err);
    expect(afterRevoke.err).toContain('6001'); // Revoked
    proof.refusedAfterRevoke = afterRevoke.sig;

    const a = await fetchAllowance(conn, owner.publicKey);
    expect(a?.revoked).toBe(true);
    const out = {
      program: '9kx41qBz6YGCNFrVMkLTEG5ge4Ea4wP2p6M2boauSrFq', cluster: 'devnet', allowance: allowancePda(owner.publicKey).toBase58(),
      transactions: Object.fromEntries(Object.entries(proof).map(([k, v]) => [k, { signature: v, explorer: tx(v) }])),
    };
    writeFileSync(OUT, JSON.stringify(out, null, 2));
    for (const [k, v] of Object.entries(proof)) process.stdout.write(`${k.padEnd(22)} ${tx(v)}\n`);
  });
});
