// The agent's Swig wallet, on Solana.
//
// Setup is one transaction the person signs with their own wallet:
//   1. create a Swig wallet whose root role is the person's key (full control);
//   2. in the same instruction, add the agent's role: Token Program only, and at most `daily` USDC per
//      window, and only to the pocket's USDC account (Swig's TokenRecurringDestinationLimit);
//   3. create the USDC accounts for the Swig wallet and the pocket;
//   4. move the first day's money from the person's USDC into the Swig wallet;
//   5. send the agent and the pocket a little SOL for network fees and Jupiter's refundable deposit.
// The limits in step 2 were proven against Swig's mainnet program in spikes/swig/allowance.mjs.

import { Connection, Keypair, PublicKey, SystemProgram, Transaction, LAMPORTS_PER_SOL, type TransactionInstruction } from '@solana/web3.js';
import {
  createAssociatedTokenAccountIdempotentInstruction, createTransferCheckedInstruction, createTransferInstruction,
  getAssociatedTokenAddressSync, TOKEN_PROGRAM_ID,
} from '@solana/spl-token';
import {
  Actions, createEd25519AuthorityInfo, fetchNullableSwig, fetchSwig, findSwigPda, getCreateSwigInstructionBuilder,
  getRemoveAuthorityInstructions, getSignInstructions, getUpdateAuthorityInstructions, SWIG_PROGRAM_ADDRESS,
  updateAuthorityReplaceAllActions,
} from '@swig-wallet/classic';

export const USDC = new PublicKey(process.env.AGENT_USDC_MINT ?? 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v');
/** About a day of Solana slots (~400 ms each). */
export const WINDOW_SLOTS = 216_000n;
export const WINDOW_MS = 24 * 60 * 60 * 1000;
/** SOL for the pocket (bet fees and Jupiter's refundable deposit) and the agent (its own fees). */
const POCKET_SOL = 0.03;
const AGENT_SOL = 0.005;

export const rpc = () => new Connection(process.env.SOLANA_RPC_URL || process.env.NEXT_PUBLIC_SOLANA_RPC_URL || 'https://api.mainnet-beta.solana.com', 'confirmed');
const micro = (usd: number) => BigInt(Math.round(usd * 1e6));

export const swigWalletAddress = (swig: PublicKey) =>
  PublicKey.findProgramAddressSync([Buffer.from('swig-wallet-address'), swig.toBuffer()], SWIG_PROGRAM_ADDRESS)[0];

export function agentActions(dailyUsd: number, pocketAta: PublicKey) {
  return Actions.set()
    .programLimit({ programId: TOKEN_PROGRAM_ID })
    .tokenRecurringDestinationLimit({ mint: USDC, recurringAmount: micro(dailyUsd), window: WINDOW_SLOTS, destination: pocketAta })
    .get();
}

export class SetupError extends Error {}

export interface Setup {
  transaction: string;
  /** What the person pays in SOL beyond the USDC moved (accounts, deposits, fees), from a simulation. */
  costSol: number;
  id: string;
  swig: string;
  wallet: string;
  pocket: string;
  agentSecret: Uint8Array;
  pocketSecret: Uint8Array;
}

export async function buildSetup(ownerAddr: string, dailyUsd: number, fundUsd: number, conn = rpc()): Promise<Setup> {
  const owner = new PublicKey(ownerAddr);
  const agent = Keypair.generate();
  const pocket = Keypair.generate();
  const id = crypto.getRandomValues(new Uint8Array(32));
  const swig = findSwigPda(id);
  const wallet = swigWalletAddress(swig);
  const walletAta = getAssociatedTokenAddressSync(USDC, wallet, true);
  const pocketAta = getAssociatedTokenAddressSync(USDC, pocket.publicKey);
  const ownerAta = getAssociatedTokenAddressSync(USDC, owner);

  const create = await getCreateSwigInstructionBuilder({
    payer: owner, swigAddress: swig, id, actions: Actions.set().all().get(), authorityInfo: createEd25519AuthorityInfo(owner), options: {},
  }).addAuthority(createEd25519AuthorityInfo(agent.publicKey), agentActions(dailyUsd, pocketAta)).getInstructions();

  const ixs: TransactionInstruction[] = [
    ...create,
    createAssociatedTokenAccountIdempotentInstruction(owner, walletAta, wallet, USDC),
    createAssociatedTokenAccountIdempotentInstruction(owner, pocketAta, pocket.publicKey, USDC),
    createTransferCheckedInstruction(ownerAta, USDC, walletAta, owner, micro(fundUsd), 6),
    SystemProgram.transfer({ fromPubkey: owner, toPubkey: pocket.publicKey, lamports: Math.round(POCKET_SOL * LAMPORTS_PER_SOL) }),
    SystemProgram.transfer({ fromPubkey: owner, toPubkey: agent.publicKey, lamports: Math.round(AGENT_SOL * LAMPORTS_PER_SOL) }),
  ];
  const { blockhash, lastValidBlockHeight } = await conn.getLatestBlockhash('confirmed');
  const tx = new Transaction({ feePayer: owner, blockhash, lastValidBlockHeight }).add(...ixs);
  const wire = tx.serialize({ requireAllSignatures: false, verifySignatures: false });

  // Dry-run it as the person, so a shortfall shows up before they are asked to sign.
  const before = await conn.getBalance(owner, 'confirmed');
  const sim = await conn.simulateTransaction(tx, undefined, [owner]).catch((e: unknown) => ({ value: { err: String(e), logs: [] as string[], accounts: null } }));
  if (sim.value.err) {
    // Which instruction failed tells us what is short: the USDC transfer, or SOL for the rest.
    const err = sim.value.err as { InstructionError?: [number, unknown] } | string;
    const at = typeof err === 'object' && err?.InstructionError ? err.InstructionError[0] : -1;
    if (at === create.length + 2) throw new SetupError(`You need $${fundUsd} USDC in your balance to start.`);
    if (at >= 0 || /InsufficientFunds|AccountNotFound/i.test(JSON.stringify(err))) throw new SetupError('You need a little more SOL for the setup fee.');
    console.error('[agent] setup simulation failed', JSON.stringify(err), sim.value.logs?.slice(-6));
    throw new SetupError('Setup could not be prepared. Nothing was sent.');
  }
  const after = sim.value.accounts?.[0]?.lamports ?? null;
  const costSol = after == null ? POCKET_SOL + AGENT_SOL + 0.01 : (before - after) / LAMPORTS_PER_SOL;

  return {
    transaction: Buffer.from(wire).toString('base64'), costSol,
    id: Buffer.from(id).toString('hex'), swig: swig.toBase58(), wallet: wallet.toBase58(), pocket: pocket.publicKey.toBase58(),
    agentSecret: agent.secretKey, pocketSecret: pocket.secretKey,
  };
}

/** True once the Swig wallet exists with the person as root and the agent's limited role. */
export async function setupLanded(ownerAddr: string, swigAddr: string, agentPub: string, conn = rpc()): Promise<boolean> {
  const s = await fetchNullableSwig(conn, new PublicKey(swigAddr)).catch(() => null);
  if (!s) return false;
  const root = s.findRolesByEd25519SignerPk(new PublicKey(ownerAddr))[0];
  const agent = s.findRolesByEd25519SignerPk(new PublicKey(agentPub))[0];
  return !!root && !!agent;
}

/** USDC held by an account owner (0 when the account does not exist yet). */
export async function usdcOf(owner: string, offCurve = false, conn = rpc()): Promise<number> {
  const ata = getAssociatedTokenAddressSync(USDC, new PublicKey(owner), offCurve);
  const b = await conn.getTokenAccountBalance(ata, 'confirmed').catch(() => null);
  return b ? Number(b.value.uiAmount ?? 0) : 0;
}

/**
 * The agent moves `usd` from the Swig wallet into its pocket, signing with its own limited role.
 * Swig refuses on chain if this would exceed the daily allowance or go anywhere but the pocket.
 */
export async function topUpPocket(swigAddr: string, pocketAddr: string, agentSecret: Uint8Array, usd: number, conn = rpc()): Promise<string> {
  const agent = Keypair.fromSecretKey(agentSecret);
  const swigPk = new PublicKey(swigAddr);
  const swig = await fetchSwig(conn, swigPk);
  const role = swig.findRolesByEd25519SignerPk(agent.publicKey)[0];
  if (!role) throw new Error('The agent no longer has access to this wallet.');
  const wallet = swigWalletAddress(swigPk);
  const from = getAssociatedTokenAddressSync(USDC, wallet, true);
  const to = getAssociatedTokenAddressSync(USDC, new PublicKey(pocketAddr));
  const inner = createTransferInstruction(from, to, wallet, micro(usd));
  const ixs = await getSignInstructions(swig, role.id, [inner], false, { payer: agent.publicKey });
  const { blockhash, lastValidBlockHeight } = await conn.getLatestBlockhash('confirmed');
  const tx = new Transaction({ feePayer: agent.publicKey, blockhash, lastValidBlockHeight }).add(...ixs);
  tx.sign(agent);
  const sig = await conn.sendRawTransaction(tx.serialize(), { preflightCommitment: 'confirmed' });
  await conn.confirmTransaction({ signature: sig, blockhash, lastValidBlockHeight }, 'confirmed');
  return sig;
}

/** For the person to sign: take the agent's role away on chain (Pause, the strong version). */
export async function buildRevoke(ownerAddr: string, swigAddr: string, agentPub: string, conn = rpc()): Promise<string> {
  const owner = new PublicKey(ownerAddr);
  const swig = await fetchSwig(conn, new PublicKey(swigAddr));
  const root = swig.findRolesByEd25519SignerPk(owner)[0];
  const agent = swig.findRolesByEd25519SignerPk(new PublicKey(agentPub))[0];
  if (!root || !agent) throw new SetupError('The agent has no access to remove.');
  const ixs = await getRemoveAuthorityInstructions(swig, root.id, agent.id, { payer: owner });
  const { blockhash, lastValidBlockHeight } = await conn.getLatestBlockhash('confirmed');
  const tx = new Transaction({ feePayer: owner, blockhash, lastValidBlockHeight }).add(...ixs);
  return Buffer.from(tx.serialize({ requireAllSignatures: false, verifySignatures: false })).toString('base64');
}

// ── money in and out, and a new daily limit (all signed by the person, except the pocket sweep) ──

async function unsigned(conn: Connection, payer: PublicKey, ixs: TransactionInstruction[]) {
  const { blockhash, lastValidBlockHeight } = await conn.getLatestBlockhash('confirmed');
  const tx = new Transaction({ feePayer: payer, blockhash, lastValidBlockHeight }).add(...ixs);
  const sim = await conn.simulateTransaction(tx, undefined, [payer]).catch((e: unknown) => ({ value: { err: String(e), logs: [] as string[] } }));
  return { err: sim.value.err, b64: Buffer.from(tx.serialize({ requireAllSignatures: false, verifySignatures: false })).toString('base64') };
}

/** For the person to sign: move more USDC from their balance into the agent's Swig wallet. */
export async function buildFund(ownerAddr: string, swigAddr: string, usd: number, conn = rpc()): Promise<string> {
  const owner = new PublicKey(ownerAddr);
  const wallet = swigWalletAddress(new PublicKey(swigAddr));
  const to = getAssociatedTokenAddressSync(USDC, wallet, true);
  const from = getAssociatedTokenAddressSync(USDC, owner);
  const { err, b64 } = await unsigned(conn, owner, [
    createAssociatedTokenAccountIdempotentInstruction(owner, to, wallet, USDC),
    createTransferCheckedInstruction(from, USDC, to, owner, micro(usd), 6),
  ]);
  if (err) throw new SetupError(`You need $${usd} USDC in your balance.`);
  return b64;
}

/** For the person to sign: everything in the agent's Swig wallet back to their own balance, using
 *  their root role (the agent's role could never send it there). Null when it is empty. */
export async function buildVaultWithdraw(ownerAddr: string, swigAddr: string, conn = rpc()): Promise<{ transaction: string; usd: number } | null> {
  const owner = new PublicKey(ownerAddr);
  const swigPk = new PublicKey(swigAddr);
  const wallet = swigWalletAddress(swigPk);
  const usd = await usdcOf(wallet.toBase58(), true, conn);
  if (usd <= 0) return null;
  const swig = await fetchSwig(conn, swigPk);
  const root = swig.findRolesByEd25519SignerPk(owner)[0];
  if (!root) throw new SetupError('This wallet does not control that agent.');
  const from = getAssociatedTokenAddressSync(USDC, wallet, true);
  const to = getAssociatedTokenAddressSync(USDC, owner);
  const inner = createTransferInstruction(from, to, wallet, micro(usd));
  const ixs = await getSignInstructions(swig, root.id, [inner], false, { payer: owner });
  const { err, b64 } = await unsigned(conn, owner, [createAssociatedTokenAccountIdempotentInstruction(owner, to, owner, USDC), ...ixs]);
  if (err) throw new SetupError('The withdrawal could not be prepared. Nothing was sent.');
  return { transaction: b64, usd };
}

/** The pocket's USDC straight back to the person. The server signs, and the destination is fixed
 *  to the owner's own account. Null when the pocket is empty. */
export async function sweepPocket(ownerAddr: string, pocketSecret: Uint8Array, conn = rpc()): Promise<{ signature: string; usd: number } | null> {
  const pocket = Keypair.fromSecretKey(pocketSecret);
  const usd = await usdcOf(pocket.publicKey.toBase58(), false, conn);
  if (usd <= 0) return null;
  const owner = new PublicKey(ownerAddr);
  const from = getAssociatedTokenAddressSync(USDC, pocket.publicKey);
  const to = getAssociatedTokenAddressSync(USDC, owner);
  const { blockhash, lastValidBlockHeight } = await conn.getLatestBlockhash('confirmed');
  const tx = new Transaction({ feePayer: pocket.publicKey, blockhash, lastValidBlockHeight }).add(
    createAssociatedTokenAccountIdempotentInstruction(pocket.publicKey, to, owner, USDC),
    createTransferCheckedInstruction(from, USDC, to, pocket.publicKey, micro(usd), 6),
  );
  tx.sign(pocket);
  const signature = await conn.sendRawTransaction(tx.serialize(), { preflightCommitment: 'confirmed' });
  await conn.confirmTransaction({ signature, blockhash, lastValidBlockHeight }, 'confirmed');
  return { signature, usd };
}

/** For the person to sign: replace the agent role's daily allowance (same pocket, same rules). */
export async function buildDailyUpdate(ownerAddr: string, swigAddr: string, agentPub: string, pocketAddr: string, dailyUsd: number, conn = rpc()): Promise<string> {
  const owner = new PublicKey(ownerAddr);
  const swig = await fetchSwig(conn, new PublicKey(swigAddr));
  const root = swig.findRolesByEd25519SignerPk(owner)[0];
  const agent = swig.findRolesByEd25519SignerPk(new PublicKey(agentPub))[0];
  if (!root || !agent) throw new SetupError('The agent has no access to change.');
  const pocketAta = getAssociatedTokenAddressSync(USDC, new PublicKey(pocketAddr));
  const ixs = await getUpdateAuthorityInstructions(swig, root.id, agent.id, updateAuthorityReplaceAllActions(agentActions(dailyUsd, pocketAta)), { payer: owner });
  const { err, b64 } = await unsigned(conn, owner, ixs);
  if (err) throw new SetupError('The new limit could not be prepared. Nothing was sent.');
  return b64;
}

/** Waits until a transaction is confirmed without error (about 20 s at most). */
export async function landed(signature: string, conn = rpc()): Promise<boolean> {
  for (let i = 0; i < 14; i++) {
    const s = (await conn.getSignatureStatuses([signature], { searchTransactionHistory: true }).catch(() => null))?.value?.[0];
    if (s?.err) return false;
    if (s?.confirmationStatus === 'confirmed' || s?.confirmationStatus === 'finalized') return true;
    await new Promise((r) => setTimeout(r, 1500));
  }
  return false;
}
