// The agent's money on Sesame Limits, our own Solana program (lib/agent/limits.ts). Same jobs as
// lib/agent/swig.ts, so the routes and the engine can use either:
//
// Setup is one transaction the person signs with their own wallet:
//   1. create the pocket's USDC account (the only place a stake can go);
//   2. open (or, after an earlier agent, reset) the allowance: agent key, pocket, daily budget and
//      per-bet cap, plus the program-owned vault;
//   3. move the first day's money from the person's USDC into the vault;
//   4. send the agent and the pocket a little SOL for network fees and Jupiter's refundable deposit.
// After that the agent can only call `spend`, and Solana refuses any stake over either cap.

import { Connection, Keypair, LAMPORTS_PER_SOL, PublicKey, SystemProgram, Transaction, type TransactionInstruction } from '@solana/web3.js';
import { createAssociatedTokenAccountIdempotentInstruction, createTransferCheckedInstruction, getAssociatedTokenAddressSync } from '@solana/spl-token';
import { allowancePda, fetchAllowance, LIMITS_PROGRAM_ID, openIx, resetIx, revokeIx, setLimitsIx, spendIx, vaultPda, withdrawIx } from './limits';
import { rpc, SetupError, USDC, type Setup } from './swig';

const POCKET_SOL = 0.03;
const AGENT_SOL = 0.005;
const micro = (usd: number) => BigInt(Math.round(usd * 1e6));

/** True when new agents should use our program instead of Swig (set once it is on mainnet). */
export const useLimitsProgram = () => process.env.AGENT_LIMITS === '1';

async function unsigned(conn: Connection, payer: PublicKey, ixs: TransactionInstruction[]) {
  const { blockhash, lastValidBlockHeight } = await conn.getLatestBlockhash('confirmed');
  const tx = new Transaction({ feePayer: payer, blockhash, lastValidBlockHeight }).add(...ixs);
  const sim = await conn.simulateTransaction(tx, undefined, [payer]).catch((e: unknown) => ({ value: { err: String(e), logs: [] as string[], accounts: null } }));
  return { tx, sim, b64: Buffer.from(tx.serialize({ requireAllSignatures: false, verifySignatures: false })).toString('base64') };
}

/** USDC in the vault (a token account the program owns), 0 when it does not exist yet. */
export async function vaultUsd(vault: string, conn = rpc()): Promise<number> {
  const b = await conn.getTokenAccountBalance(new PublicKey(vault), 'confirmed').catch(() => null);
  return b ? Number(b.value.uiAmount ?? 0) : 0;
}

export async function buildSetup(ownerAddr: string, dailyUsd: number, perBetUsd: number, fundUsd: number, conn = rpc()): Promise<Setup> {
  const owner = new PublicKey(ownerAddr);
  const agent = Keypair.generate();
  const pocket = Keypair.generate();
  const pocketAta = getAssociatedTokenAddressSync(USDC, pocket.publicKey);
  const ownerAta = getAssociatedTokenAddressSync(USDC, owner);
  const allowance = allowancePda(owner);
  const vault = vaultPda(allowance);
  const existing = await fetchAllowance(conn, owner);
  const caps = { dailyCap: micro(dailyUsd), perBetCap: micro(Math.min(perBetUsd, dailyUsd)) };

  const ixs: TransactionInstruction[] = [
    createAssociatedTokenAccountIdempotentInstruction(owner, pocketAta, pocket.publicKey, USDC),
    existing
      ? resetIx({ owner, agent: agent.publicKey, pocket: pocketAta, ...caps })
      : openIx({ owner, agent: agent.publicKey, pocket: pocketAta, mint: USDC, ...caps }),
    createTransferCheckedInstruction(ownerAta, USDC, vault, owner, micro(fundUsd), 6),
    SystemProgram.transfer({ fromPubkey: owner, toPubkey: pocket.publicKey, lamports: Math.round(POCKET_SOL * LAMPORTS_PER_SOL) }),
    SystemProgram.transfer({ fromPubkey: owner, toPubkey: agent.publicKey, lamports: Math.round(AGENT_SOL * LAMPORTS_PER_SOL) }),
  ];
  const before = await conn.getBalance(owner, 'confirmed');
  const { sim, b64 } = await unsigned(conn, owner, ixs);
  if (sim.value.err) {
    const err = sim.value.err as { InstructionError?: [number, unknown] } | string;
    const at = typeof err === 'object' && err?.InstructionError ? err.InstructionError[0] : -1;
    if (at === 2) throw new SetupError(`You need $${fundUsd} USDC in your balance to start.`);
    if (at >= 0 || /InsufficientFunds|AccountNotFound/i.test(JSON.stringify(err))) throw new SetupError('You need a little more SOL for the setup fee.');
    console.error('[agent] limits setup simulation failed', JSON.stringify(err), sim.value.logs?.slice(-6));
    throw new SetupError('Setup could not be prepared. Nothing was sent.');
  }
  const after = sim.value.accounts?.[0]?.lamports ?? null;
  const costSol = after == null ? POCKET_SOL + AGENT_SOL + 0.01 : (before - after) / LAMPORTS_PER_SOL;
  return {
    transaction: b64, costSol,
    id: LIMITS_PROGRAM_ID.toBase58(), swig: allowance.toBase58(), wallet: vault.toBase58(), pocket: pocket.publicKey.toBase58(),
    agentSecret: agent.secretKey, pocketSecret: pocket.secretKey,
  };
}

/** True once the allowance exists, belongs to the person and names this agent. */
export async function setupLanded(ownerAddr: string, agentPub: string, conn = rpc()): Promise<boolean> {
  const a = await fetchAllowance(conn, new PublicKey(ownerAddr)).catch(() => null);
  return !!a && a.agent === agentPub && !a.revoked;
}

/** The agent asks the program for one stake into its pocket. Solana refuses over either cap. */
export async function topUpPocket(ownerAddr: string, pocketAddr: string, agentSecret: Uint8Array, usd: number, conn = rpc()): Promise<string> {
  const agent = Keypair.fromSecretKey(agentSecret);
  const pocketAta = getAssociatedTokenAddressSync(USDC, new PublicKey(pocketAddr));
  const { blockhash, lastValidBlockHeight } = await conn.getLatestBlockhash('confirmed');
  const tx = new Transaction({ feePayer: agent.publicKey, blockhash, lastValidBlockHeight }).add(spendIx(new PublicKey(ownerAddr), agent.publicKey, pocketAta, micro(usd)));
  tx.sign(agent);
  const sig = await conn.sendRawTransaction(tx.serialize(), { preflightCommitment: 'confirmed' });
  await conn.confirmTransaction({ signature: sig, blockhash, lastValidBlockHeight }, 'confirmed');
  return sig;
}

/** For the person to sign: more USDC from their balance into the vault. */
export async function buildFund(ownerAddr: string, usd: number, conn = rpc()): Promise<string> {
  const owner = new PublicKey(ownerAddr);
  const from = getAssociatedTokenAddressSync(USDC, owner);
  const { sim, b64 } = await unsigned(conn, owner, [createTransferCheckedInstruction(from, USDC, vaultPda(allowancePda(owner)), owner, micro(usd), 6)]);
  if (sim.value.err) throw new SetupError(`You need $${usd} USDC in your balance.`);
  return b64;
}

/** For the person to sign: everything in the vault back to their own balance. Null when empty. */
export async function buildVaultWithdraw(ownerAddr: string, conn = rpc()): Promise<{ transaction: string; usd: number } | null> {
  const owner = new PublicKey(ownerAddr);
  const vault = vaultPda(allowancePda(owner));
  const usd = await vaultUsd(vault.toBase58(), conn);
  if (usd <= 0) return null;
  const to = getAssociatedTokenAddressSync(USDC, owner);
  const { sim, b64 } = await unsigned(conn, owner, [createAssociatedTokenAccountIdempotentInstruction(owner, to, owner, USDC), withdrawIx(owner, to, micro(usd))]);
  if (sim.value.err) throw new SetupError('The withdrawal could not be prepared. Nothing was sent.');
  return { transaction: b64, usd };
}

/** For the person to sign: new caps on Solana (the daily budget and the per-bet cap together). */
export async function buildLimitsUpdate(ownerAddr: string, dailyUsd: number, perBetUsd: number, conn = rpc()): Promise<string> {
  const owner = new PublicKey(ownerAddr);
  const { sim, b64 } = await unsigned(conn, owner, [setLimitsIx(owner, micro(dailyUsd), micro(Math.min(perBetUsd, dailyUsd)))]);
  if (sim.value.err) throw new SetupError('The new limit could not be prepared. Nothing was sent.');
  return b64;
}

/** For the person to sign: revoke the agent on Solana; the vault comes back in the same step. */
export async function buildRevoke(ownerAddr: string, conn = rpc()): Promise<string> {
  const owner = new PublicKey(ownerAddr);
  const to = getAssociatedTokenAddressSync(USDC, owner);
  const { sim, b64 } = await unsigned(conn, owner, [createAssociatedTokenAccountIdempotentInstruction(owner, to, owner, USDC), revokeIx(owner, to)]);
  if (sim.value.err) throw new SetupError('The revoke could not be prepared. Nothing was sent.');
  return b64;
}
