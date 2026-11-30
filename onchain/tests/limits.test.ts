// Sesame Limits against a real local Solana validator running the built program.
// Run: LIMITS_IT=1 npx vitest run onchain   (after `anchor build` in onchain/)
//
// Each refusal is checked by the program's own error, so a test passes only if Solana itself said no.

import { spawn, type ChildProcess } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ComputeBudgetProgram, Connection, Keypair, LAMPORTS_PER_SOL, PublicKey, Transaction, sendAndConfirmTransaction, type TransactionInstruction } from '@solana/web3.js';
import { createAccount, createMint, getAccount, mintTo, transfer } from '@solana/spl-token';
import {
  allowancePda, fetchAllowance, LIMITS_PROGRAM_ID, limitsRefusal, openIx, resetIx, revokeIx, setLimitsIx, spendIx, vaultPda, withdrawIx,
} from '@/lib/agent/limits';

const SO = fileURLToPath(new URL('../target/deploy/sesame_limits.so', import.meta.url));
const LEDGER = fileURLToPath(new URL('../test-ledger', import.meta.url));
const RPC = 'http://127.0.0.1:8899';
const $ = (usd: number) => BigInt(Math.round(usd * 1e6));

// Each test sends several confirmed transactions, so allow a minute rather than vitest's 5 s.
describe.skipIf(!process.env.LIMITS_IT)('sesame-limits on a local validator', { timeout: 60_000 }, () => {
  let validator: ChildProcess;
  const conn = new Connection(RPC, 'confirmed');
  const payer = Keypair.generate();
  const owner = Keypair.generate();
  const agent = Keypair.generate();
  const pocketOwner = Keypair.generate();
  const stranger = Keypair.generate();
  let mint: PublicKey, ownerAta: PublicKey, pocket: PublicKey, strangerAta: PublicKey;

  // A compute-limit instruction that differs per send keeps identical stakes from sharing a signature.
  let nonce = 0;
  const send = (ix: TransactionInstruction, ...signers: Keypair[]) =>
    sendAndConfirmTransaction(conn, new Transaction().add(ComputeBudgetProgram.setComputeUnitLimit({ units: 200_000 + nonce++ }), ix), [payer, ...signers], { commitment: 'confirmed' });
  const refused = async (p: Promise<unknown>) => { try { await p; return null; } catch (e) { return limitsRefusal(e) ?? `unexpected: ${String(e).slice(0, 200)}`; } };
  const balance = async (a: PublicKey) => (await getAccount(conn, a, 'confirmed')).amount;

  beforeAll(async () => {
    validator = spawn('solana-test-validator', ['--reset', '--quiet', '--ledger', LEDGER, '--bpf-program', LIMITS_PROGRAM_ID.toBase58(), SO], { stdio: 'ignore' });
    for (let i = 0; i < 60; i++) {
      try { await conn.getLatestBlockhash(); break; } catch { await new Promise((r) => setTimeout(r, 1000)); }
    }
    for (const k of [payer, owner]) {
      const sig = await conn.requestAirdrop(k.publicKey, 10 * LAMPORTS_PER_SOL);
      await conn.confirmTransaction(sig, 'confirmed');
    }
    mint = await createMint(conn, payer, payer.publicKey, null, 6);
    ownerAta = await createAccount(conn, payer, mint, owner.publicKey);
    pocket = await createAccount(conn, payer, mint, pocketOwner.publicKey);
    strangerAta = await createAccount(conn, payer, mint, stranger.publicKey);
    await mintTo(conn, payer, mint, ownerAta, payer, $(100));
  }, 90_000);

  afterAll(() => { validator?.kill('SIGINT'); });

  it('opens an allowance with a vault the program owns', async () => {
    await send(openIx({ owner: owner.publicKey, agent: agent.publicKey, pocket, mint, dailyCap: $(20), perBetCap: $(5) }), owner);
    const a = await fetchAllowance(conn, owner.publicKey);
    expect(a?.agent).toBe(agent.publicKey.toBase58());
    expect(a?.pocket).toBe(pocket.toBase58());
    expect(a?.dailyCap).toBe($(20));
    expect(a?.perBetCap).toBe($(5));
    // The owner funds the vault with an ordinary token transfer.
    await transfer(conn, payer, ownerAta, vaultPda(allowancePda(owner.publicKey)), owner, $(30));
    expect(await balance(vaultPda(allowancePda(owner.publicKey)))).toBe($(30));
  });

  it('rejects caps where the per-bet cap is above the daily budget', async () => {
    expect(await refused(send(setLimitsIx(owner.publicKey, $(5), $(10)), owner))).toBe('limits not valid');
  });

  it('pays a stake within the limits into the pocket', async () => {
    await send(spendIx(owner.publicKey, agent.publicKey, pocket, $(5)), agent);
    expect(await balance(pocket)).toBe($(5));
    expect((await fetchAllowance(conn, owner.publicKey))?.spentInWindow).toBe($(5));
  });

  it('refuses a stake over the per-bet cap', async () => {
    expect(await refused(send(spendIx(owner.publicKey, agent.publicKey, pocket, $(6)), agent))).toBe('over the per-bet cap');
  });

  it('refuses a stake past the daily budget', async () => {
    for (let i = 0; i < 3; i++) await send(spendIx(owner.publicKey, agent.publicKey, pocket, $(5)), agent);
    expect((await fetchAllowance(conn, owner.publicKey))?.spentInWindow).toBe($(20));
    expect(await refused(send(spendIx(owner.publicKey, agent.publicKey, pocket, $(5)), agent))).toBe('over the daily budget');
    expect(await balance(pocket)).toBe($(20));
  });

  it('refuses anyone but the agent, and anywhere but the pocket', async () => {
    await send(setLimitsIx(owner.publicKey, $(30), $(5)), owner);
    expect(await refused(send(spendIx(owner.publicKey, stranger.publicKey, pocket, $(1)), stranger))).toBe('not the agent');
    expect(await refused(send(spendIx(owner.publicKey, agent.publicKey, strangerAta, $(1)), agent))).toBe('not to its pocket');
    // With the budget raised to $30, the same agent paying its own pocket goes through.
    expect(await refused(send(spendIx(owner.publicKey, agent.publicKey, pocket, $(1)), agent))).toBeNull();
  });

  it('lets only the owner take money back, and only to their own account', async () => {
    expect(await refused(send(withdrawIx(owner.publicKey, strangerAta, $(1)), owner))).toBe('not to the owner');
    const before = await balance(ownerAta);
    await send(withdrawIx(owner.publicKey, ownerAta, $(2)), owner);
    expect(await balance(ownerAta)).toBe(before + $(2));
  });

  it('revoke stops stakes and returns the whole vault', async () => {
    const vault = vaultPda(allowancePda(owner.publicKey));
    const inVault = await balance(vault);
    const before = await balance(ownerAta);
    await send(revokeIx(owner.publicKey, ownerAta), owner);
    expect(await balance(vault)).toBe(0n);
    expect(await balance(ownerAta)).toBe(before + inVault);
    expect((await fetchAllowance(conn, owner.publicKey))?.revoked).toBe(true);
    expect(await refused(send(spendIx(owner.publicKey, agent.publicKey, pocket, $(1)), agent))).toBe('revoked by the owner');
  });

  it('reset points the allowance at a new agent and turns it back on', async () => {
    const agent2 = Keypair.generate();
    await send(resetIx({ owner: owner.publicKey, agent: agent2.publicKey, pocket, dailyCap: $(10), perBetCap: $(5) }), owner);
    await transfer(conn, payer, ownerAta, vaultPda(allowancePda(owner.publicKey)), owner, $(5));
    expect(await refused(send(spendIx(owner.publicKey, agent.publicKey, pocket, $(1)), agent))).toBe('not the agent');
    await send(spendIx(owner.publicKey, agent2.publicKey, pocket, $(5)), agent2);
    expect((await fetchAllowance(conn, owner.publicKey))?.spentInWindow).toBe($(5));
  });
});
