// Agent wallets against a real local validator: the limits program (built with the test venue) and a
// stand-in for World's betting program that has attack modes (onchain/programs/mock-venue).
//
// Build first (the test build goes to its own file, so sesame_limits.so stays the deployable one):
//   cd onchain/programs/sesame-limits && cargo build-sbf --features test-venue \
//     && cp ../../target/deploy/sesame_limits.so ../../target/deploy/sesame_limits_test.so && cargo build-sbf
//   cd onchain/programs/mock-venue && cargo build-sbf
// Run:          LIMITS_IT=1 npx vitest run onchain/tests/agent.test.ts
//
// A refusal counts only if it is this program's own error: `limitsRefusal` reads which program failed
// first, so an error from the venue or the token program never passes for one of ours.

import { spawn, type ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  ComputeBudgetProgram, Connection, Keypair, LAMPORTS_PER_SOL, PublicKey, SystemProgram, Transaction, TransactionInstruction, sendAndConfirmTransaction,
} from '@solana/web3.js';
import { TOKEN_PROGRAM_ID, createMint, createTransferInstruction, getAccount, getOrCreateAssociatedTokenAccount, mintTo } from '@solana/spl-token';
import {
  LIMITS_PROGRAM_ID, agentStatePda, agentWalletPda, betIx, fetchAgentState, limitsRefusal, openAgentIx, revokeAgentIx, setAgentIx, withdrawSolIx, withdrawTokenIx,
} from '@/lib/agent/limits';

const LIMITS_SO = fileURLToPath(new URL('../target/deploy/sesame_limits_test.so', import.meta.url));
const VENUE_SO = fileURLToPath(new URL('../target/deploy/mock_venue.so', import.meta.url));
const LEDGER = fileURLToPath(new URL('../test-ledger-agent', import.meta.url));
const VENUE = new PublicKey('3a8KqKBfkpEwtXftKB7VorTfAjvQJvVVyp5KxVAYPQj6');
const PORT = 8999;
const RPC = `http://127.0.0.1:${PORT}`;
const $ = (usd: number) => BigInt(Math.round(usd * 1e6));

enum Mode { Buy = 0, Sell = 1, Steal = 2, BuyAndApprove = 3, HandOver = 4, CloseAuthority = 5, DrainSol = 6, TakeWallet = 7, BurnPosition = 8 }

describe.skipIf(!process.env.LIMITS_IT)('agent wallets on a local validator', { timeout: 60_000 }, () => {
  let validator: ChildProcess;
  const conn = new Connection(RPC, 'confirmed');
  const payer = Keypair.generate();
  const owner = Keypair.generate();
  const agent = Keypair.generate();
  const lander = Keypair.generate(); // stands in for World's Lander, which co-signs every World bet
  const thief = Keypair.generate();
  const stranger = Keypair.generate();
  const auth = PublicKey.findProgramAddressSync([Buffer.from('auth')], VENUE)[0];
  const wallet = agentWalletPda(owner.publicKey);
  let stable: PublicKey, outcome: PublicKey;
  let walletStable: PublicKey, walletOutcome: PublicKey, pool: PublicKey, thiefStable: PublicKey, ownerStable: PublicKey, ownerOutcome: PublicKey;

  let nonce = 0;
  const send = (ixs: TransactionInstruction[], ...signers: Keypair[]) =>
    sendAndConfirmTransaction(conn, new Transaction().add(ComputeBudgetProgram.setComputeUnitLimit({ units: 400_000 + nonce++ }), ...ixs), [payer, ...signers], { commitment: 'confirmed' });
  const refused = async (p: Promise<unknown>) => {
    try { await p; return null; } catch (e) { return limitsRefusal(e) ?? `unexpected: ${String(e).slice(0, 300)}`; }
  };
  const bal = async (a: PublicKey) => (await getAccount(conn, a, 'confirmed')).amount;
  const state = async () => (await fetchAgentState(conn, owner.publicKey))!;

  /** The stand-in venue's instruction, built for the agent wallet as the bettor (as World builds one). */
  const venueIx = (mode: Mode, amount: bigint, o: { cosigned?: boolean } = {}) => new TransactionInstruction({
    programId: VENUE,
    keys: [
      { pubkey: wallet, isSigner: true, isWritable: true },
      { pubkey: lander.publicKey, isSigner: o.cosigned ?? true, isWritable: false },
      { pubkey: walletStable, isSigner: false, isWritable: true },
      { pubkey: walletOutcome, isSigner: false, isWritable: true },
      { pubkey: pool, isSigner: false, isWritable: true },
      { pubkey: outcome, isSigner: false, isWritable: true },
      { pubkey: auth, isSigner: false, isWritable: false },
      { pubkey: thiefStable, isSigner: false, isWritable: true },
      { pubkey: thief.publicKey, isSigner: false, isWritable: true },
      { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    data: Buffer.concat([createHash('sha256').update('global:act').digest().subarray(0, 8), Buffer.from([mode]), (() => { const b = Buffer.alloc(8); b.writeBigUInt64LE(amount); return b; })()]),
  });
  const bet = (mode: Mode, amount: bigint, o: { by?: Keypair; cosigned?: boolean } = {}) => {
    const by = o.by ?? agent;
    const signers = o.cosigned === false ? [by] : [by, lander];
    return send([betIx(owner.publicKey, by.publicKey, venueIx(mode, amount, o))], ...signers);
  };

  beforeAll(async () => {
    validator = spawn('solana-test-validator', [
      '--reset', '--quiet', '--ledger', LEDGER, '--rpc-port', String(PORT), '--faucet-port', '9911', '--gossip-port', '8998', '--dynamic-port-range', '9300-9400',
      '--bpf-program', LIMITS_PROGRAM_ID.toBase58(), LIMITS_SO, '--bpf-program', VENUE.toBase58(), VENUE_SO,
    ], { stdio: 'ignore' });
    for (let i = 0; i < 60; i++) {
      try { await conn.getLatestBlockhash(); break; } catch { await new Promise((r) => setTimeout(r, 1000)); }
    }
    for (const k of [payer, owner]) await conn.confirmTransaction(await conn.requestAirdrop(k.publicKey, 10 * LAMPORTS_PER_SOL), 'confirmed');
    stable = await createMint(conn, payer, payer.publicKey, null, 6);
    outcome = await createMint(conn, payer, auth, null, 6); // positions are minted by the venue
    pool = (await getOrCreateAssociatedTokenAccount(conn, payer, stable, auth, true)).address;
    walletStable = (await getOrCreateAssociatedTokenAccount(conn, payer, stable, wallet, true)).address;
    walletOutcome = (await getOrCreateAssociatedTokenAccount(conn, payer, outcome, wallet, true)).address;
    thiefStable = (await getOrCreateAssociatedTokenAccount(conn, payer, stable, thief.publicKey)).address;
    ownerStable = (await getOrCreateAssociatedTokenAccount(conn, payer, stable, owner.publicKey)).address;
    ownerOutcome = (await getOrCreateAssociatedTokenAccount(conn, payer, outcome, owner.publicKey)).address;
    await mintTo(conn, payer, stable, pool, payer, $(100));
  }, 120_000);

  afterAll(() => { validator?.kill('SIGINT'); });

  it('opens an agent wallet that only the program can sign for', async () => {
    await send([openAgentIx({ owner: owner.publicKey, agent: agent.publicKey, mints: [stable], dailyCap: $(20), perBetCap: $(5) })], owner);
    const s = await state();
    expect(s.wallet).toBe(wallet.toBase58());
    expect(PublicKey.isOnCurve(wallet.toBytes())).toBe(false); // no private key exists for it
    expect(s.agent).toBe(agent.publicKey.toBase58());
    expect(s.mints).toEqual([stable.toBase58()]);
    expect([s.dailyCap, s.perBetCap, s.spentInWindow, s.bets]).toEqual([$(20), $(5), 0n, 0n]);
    // The owner funds it like any wallet: dollars, and a little SOL for new position accounts.
    await mintTo(conn, payer, stable, walletStable, payer, $(50));
    await send([SystemProgram.transfer({ fromPubkey: owner.publicKey, toPubkey: wallet, lamports: 0.05 * LAMPORTS_PER_SOL })], owner);
    expect(await bal(walletStable)).toBe($(50));
  });

  it('places a $5 bet at the per-bet cap: $5 out, a $5 position in', async () => {
    await bet(Mode.Buy, $(5));
    expect(await bal(walletStable)).toBe($(45));
    expect(await bal(walletOutcome)).toBe($(5));
    const s = await state();
    expect([s.spentInWindow, s.bets, s.staked]).toEqual([$(5), 1n, $(5)]);
  });

  it('refuses one millionth of a dollar over the per-bet cap, and nothing moves', async () => {
    expect(await refused(bet(Mode.Buy, $(5) + 1n))).toBe('over the per-bet cap');
    expect(await bal(walletStable)).toBe($(45));
    expect((await state()).spentInWindow).toBe($(5));
  });

  it("allows the day's budget to exactly $20, then refuses $1 more", async () => {
    for (let i = 0; i < 3; i++) await bet(Mode.Buy, $(5));
    expect((await state()).spentInWindow).toBe($(20));
    expect(await refused(bet(Mode.Buy, $(1)))).toBe('over the daily budget');
    expect(await bal(walletStable)).toBe($(30));
  });

  it('never caps a sale: money coming back is always allowed', async () => {
    await bet(Mode.Sell, $(3));
    expect(await bal(walletStable)).toBe($(33));
    expect(await bal(walletOutcome)).toBe($(17));
    const s = await state();
    expect(s.spentInWindow).toBe($(20));
    expect(s.bets).toBe(5n);
  });

  it('refuses a stake sent to someone else with nothing back', async () => {
    expect(await refused(bet(Mode.Steal, $(1)))).toBe('money left and nothing came back');
    expect(await bal(thiefStable)).toBe(0n);
  });

  it('refuses a position taken with nothing back', async () => {
    expect(await refused(bet(Mode.BurnPosition, $(1)))).toBe('money left and nothing came back');
    expect(await bal(walletOutcome)).toBe($(17));
  });

  it('refuses a bet that also lets someone take the rest later', async () => {
    expect(await refused(bet(Mode.BuyAndApprove, $(1)))).toBe('a delegate or close authority was set');
    expect((await getAccount(conn, walletStable, 'confirmed')).delegate).toBeNull();
  });

  it('refuses handing the money account to someone else, or letting them close it', async () => {
    expect(await refused(bet(Mode.HandOver, 0n))).toBe('a token account left the wallet');
    expect(await refused(bet(Mode.CloseAuthority, 0n))).toBe('a delegate or close authority was set');
    const a = await getAccount(conn, walletStable, 'confirmed');
    expect(a.owner.toBase58()).toBe(wallet.toBase58());
    expect(a.closeAuthority).toBeNull();
  });

  it('refuses draining SOL or taking over the wallet itself', async () => {
    const before = await conn.getBalance(wallet, 'confirmed');
    expect(await refused(bet(Mode.DrainSol, BigInt(0.02 * LAMPORTS_PER_SOL)))).toBe('too much SOL left the wallet');
    expect(await refused(bet(Mode.TakeWallet, 0n))).toBe('wallet changed');
    expect(await conn.getBalance(wallet, 'confirmed')).toBe(before);
    expect((await conn.getAccountInfo(wallet, 'confirmed'))!.owner.equals(SystemProgram.programId)).toBe(true);
  });

  it('lets only the agent key bet', async () => {
    expect(await refused(bet(Mode.Sell, $(1), { by: stranger }))).toBe('not the agent');
  });

  it('bets through allowed venues only: a plain token transfer is refused', async () => {
    const transferOut = createTransferInstruction(walletStable, thiefStable, wallet, $(1));
    expect(await refused(send([betIx(owner.publicKey, agent.publicKey, transferOut)], agent))).toBe('not through World');
    expect(await bal(thiefStable)).toBe(0n);
  });

  it("still needs the venue's co-signer, and reports the venue's own error as not ours", async () => {
    const r = await refused(bet(Mode.Sell, $(1), { cosigned: false }));
    expect(r).toMatch(/^unexpected: /);
    expect(r).toMatch(/0xbc2\b/); // 3010, Anchor's AccountNotSigner, from the venue
  });

  it('lets only the owner revoke, and a revoked agent cannot bet', async () => {
    const strangerRevoke = new TransactionInstruction({ ...revokeAgentIx(owner.publicKey), keys: [{ pubkey: stranger.publicKey, isSigner: true, isWritable: false }, { pubkey: agentStatePda(owner.publicKey), isSigner: false, isWritable: true }] });
    expect(await refused(send([strangerRevoke], stranger))).toMatch(/^unexpected: /); // the wrong signer cannot even address it
    expect((await state()).revoked).toBe(false);
    await send([revokeAgentIx(owner.publicKey)], owner);
    expect((await state()).revoked).toBe(true);
    expect(await refused(bet(Mode.Sell, $(1)))).toBe('revoked by the owner');
  });

  it('lets only the owner withdraw, and only to accounts the owner holds', async () => {
    const out = (to: PublicKey, mint: PublicKey, from: PublicKey, amount: bigint) =>
      withdrawTokenIx({ owner: owner.publicKey, from, mint, to, amount, decimals: 6, tokenProgram: TOKEN_PROGRAM_ID });
    expect(await refused(send([out(thiefStable, stable, walletStable, $(1))], owner))).toBe('not to the owner');
    await send([out(ownerStable, stable, walletStable, $(33)), out(ownerOutcome, outcome, walletOutcome, $(17))], owner);
    expect([await bal(walletStable), await bal(ownerStable), await bal(ownerOutcome)]).toEqual([0n, $(33), $(17)]);
    const sol = await conn.getBalance(wallet, 'confirmed');
    await send([withdrawSolIx(owner.publicKey, BigInt(sol))], owner);
    expect(await conn.getBalance(wallet, 'confirmed')).toBe(0);
  });

  it('can be pointed at a new agent key by the owner, which clears the revoke', async () => {
    const next = Keypair.generate();
    await send([setAgentIx(owner.publicKey, next.publicKey, $(10), $(2))], owner);
    const s = await state();
    expect([s.agent, s.revoked, s.dailyCap, s.perBetCap]).toEqual([next.publicKey.toBase58(), false, $(10), $(2)]);
    expect(await refused(bet(Mode.Sell, $(1)))).toBe('not the agent'); // the old key is out
  });
});
