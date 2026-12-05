// Sesame Limits: the agent's spending limits, enforced by our own Solana program
// (onchain/programs/sesame-limits). The agent's money sits in a vault the program owns; the agent
// can only ask for one stake at a time, and the program refuses a stake over the per-bet cap, over
// the daily budget, after a revoke, or to anywhere but the agent's pocket.
//
// Instructions are encoded by hand (Anchor's layout: an 8-byte sha256("global:<name>") prefix, then
// little-endian arguments), so this file needs no IDL client. Server-only (uses node:crypto).

import { createHash } from 'node:crypto';
import { Connection, PublicKey, SystemProgram, TransactionInstruction } from '@solana/web3.js';
import { TOKEN_PROGRAM_ID } from '@solana/spl-token';

export const LIMITS_PROGRAM_ID = new PublicKey(process.env.NEXT_PUBLIC_LIMITS_PROGRAM_ID || '9kx41qBz6YGCNFrVMkLTEG5ge4Ea4wP2p6M2boauSrFq');

const disc = (name: string) => createHash('sha256').update(`global:${name}`).digest().subarray(0, 8);
const ACCOUNT_DISC = createHash('sha256').update('account:Allowance').digest().subarray(0, 8);
const AGENT_DISC = createHash('sha256').update('account:AgentState').digest().subarray(0, 8);
const u64 = (n: bigint) => { const b = Buffer.alloc(8); b.writeBigUInt64LE(n); return b; };
const data = (name: string, ...args: bigint[]) => Buffer.concat([disc(name), ...args.map(u64)]);
const w = (pubkey: PublicKey, isSigner = false) => ({ pubkey, isSigner, isWritable: true });
const r = (pubkey: PublicKey, isSigner = false) => ({ pubkey, isSigner, isWritable: false });

export function allowancePda(owner: PublicKey, programId = LIMITS_PROGRAM_ID): PublicKey {
  return PublicKey.findProgramAddressSync([Buffer.from('allowance'), owner.toBuffer()], programId)[0];
}
export function vaultPda(allowance: PublicKey, programId = LIMITS_PROGRAM_ID): PublicKey {
  return PublicKey.findProgramAddressSync([Buffer.from('vault'), allowance.toBuffer()], programId)[0];
}

export interface OpenArgs { owner: PublicKey; agent: PublicKey; pocket: PublicKey; mint: PublicKey; dailyCap: bigint; perBetCap: bigint; programId?: PublicKey }

/** The owner opens the agent's allowance and its vault. `pocket` must be a token account of `mint`. */
export function openIx(a: OpenArgs): TransactionInstruction {
  const programId = a.programId ?? LIMITS_PROGRAM_ID;
  const allowance = allowancePda(a.owner, programId);
  return new TransactionInstruction({
    programId,
    keys: [w(a.owner, true), r(a.agent), w(allowance), w(vaultPda(allowance, programId)), r(a.pocket), r(a.mint), r(TOKEN_PROGRAM_ID), r(SystemProgram.programId)],
    data: data('open', a.dailyCap, a.perBetCap),
  });
}

/** The owner points an existing allowance at a new agent and pocket, with new caps. */
export function resetIx(a: Omit<OpenArgs, 'mint'>): TransactionInstruction {
  const programId = a.programId ?? LIMITS_PROGRAM_ID;
  return new TransactionInstruction({
    programId,
    keys: [r(a.owner, true), r(a.agent), w(allowancePda(a.owner, programId)), r(a.pocket)],
    data: data('reset', a.dailyCap, a.perBetCap),
  });
}

export function setLimitsIx(owner: PublicKey, dailyCap: bigint, perBetCap: bigint, programId = LIMITS_PROGRAM_ID): TransactionInstruction {
  return new TransactionInstruction({ programId, keys: [r(owner, true), w(allowancePda(owner, programId))], data: data('set_limits', dailyCap, perBetCap) });
}

/** The agent asks for one stake, paid from the vault into its pocket if every limit holds. */
export function spendIx(owner: PublicKey, agent: PublicKey, pocket: PublicKey, amount: bigint, programId = LIMITS_PROGRAM_ID): TransactionInstruction {
  const allowance = allowancePda(owner, programId);
  return new TransactionInstruction({
    programId,
    keys: [r(agent, true), w(allowance), w(vaultPda(allowance, programId)), w(pocket), r(TOKEN_PROGRAM_ID)],
    data: data('spend', amount),
  });
}

/** The owner takes `amount` back into `to` (their own token account of the same mint). */
export function withdrawIx(owner: PublicKey, to: PublicKey, amount: bigint, programId = LIMITS_PROGRAM_ID): TransactionInstruction {
  const allowance = allowancePda(owner, programId);
  return new TransactionInstruction({
    programId,
    keys: [r(owner, true), w(allowance), w(vaultPda(allowance, programId)), w(to), r(TOKEN_PROGRAM_ID)],
    data: data('withdraw', amount),
  });
}

/** The owner revokes: no more stakes, and the whole vault comes back to `to` in the same step. */
export function revokeIx(owner: PublicKey, to: PublicKey, programId = LIMITS_PROGRAM_ID): TransactionInstruction {
  const allowance = allowancePda(owner, programId);
  return new TransactionInstruction({
    programId,
    keys: [r(owner, true), w(allowance), w(vaultPda(allowance, programId)), w(to), r(TOKEN_PROGRAM_ID)],
    data: disc('revoke'),
  });
}

export interface Allowance {
  address: string; owner: string; agent: string; pocket: string; mint: string;
  dailyCap: bigint; perBetCap: bigint; spentInWindow: bigint; windowStart: number; revoked: boolean;
}

export function decodeAllowance(address: PublicKey, raw: Buffer): Allowance | null {
  if (raw.length < 171 || !raw.subarray(0, 8).equals(ACCOUNT_DISC)) return null;
  const pk = (o: number) => new PublicKey(raw.subarray(o, o + 32)).toBase58();
  return {
    address: address.toBase58(), owner: pk(8), agent: pk(40), pocket: pk(72), mint: pk(104),
    dailyCap: raw.readBigUInt64LE(136), perBetCap: raw.readBigUInt64LE(144), spentInWindow: raw.readBigUInt64LE(152),
    windowStart: Number(raw.readBigInt64LE(160)), revoked: raw[168] === 1,
  };
}

export async function fetchAllowance(conn: Connection, owner: PublicKey, programId = LIMITS_PROGRAM_ID): Promise<Allowance | null> {
  const address = allowancePda(owner, programId);
  const info = await conn.getAccountInfo(address, 'confirmed');
  return info && info.owner.equals(programId) ? decodeAllowance(address, info.data) : null;
}

/** The program's refusals (Anchor custom errors start at 6000), in the agent log's words. */
const ERRORS: Record<number, string> = {
  6000: 'limits not valid', 6001: 'revoked by the owner', 6002: 'zero amount', 6003: 'over the per-bet cap',
  6004: 'over the daily budget', 6005: 'amount overflow', 6006: 'wrong token', 6007: 'not the agent',
  6008: 'not to its pocket', 6009: 'not to the owner', 6010: 'stablecoins not valid', 6011: 'not through World',
  6012: 'agent records passed to the venue', 6013: 'wallet changed', 6014: 'too much SOL left the wallet',
  6015: 'a token account left the wallet', 6016: 'a token account was closed', 6017: 'a delegate or close authority was set',
  6018: 'money left and nothing came back', 6019: 'not a token account',
};
/** A refusal by this program, not by a program it called (a venue's own error is not ours). */
export function limitsRefusal(e: unknown, programId = LIMITS_PROGRAM_ID): string | null {
  const logs = (e as { logs?: unknown; transactionLogs?: unknown })?.logs ?? (e as { transactionLogs?: unknown })?.transactionLogs;
  const m = String(e instanceof Error ? e.message : e) + ' ' + JSON.stringify(logs ?? '');
  // The first program to fail is the one that refused; the error then bubbles up through its callers.
  const first = m.match(/Program (\w{32,44}) failed: custom program error: 0x([0-9a-f]+)/i);
  if (first) return first[1] === programId.toBase58() ? ERRORS[parseInt(first[2], 16)] ?? null : null;
  const hex = m.match(/custom program error: 0x([0-9a-f]+)/i);
  const code = hex ? parseInt(hex[1], 16) : Number(m.match(/"Custom":\s*(\d+)/)?.[1] ?? NaN);
  return ERRORS[code] ?? null;
}

// ── agent wallets ───────────────────────────────────────────────────────────────────────────────
// The agent bets from a wallet that belongs to the program (no private key exists for it). The agent
// key can only call `bet`: one World instruction, run with the wallet signing, after which the program
// measures what left the wallet against the caps. Only the owner can withdraw.

export function agentStatePda(owner: PublicKey, programId = LIMITS_PROGRAM_ID): PublicKey {
  return PublicKey.findProgramAddressSync([Buffer.from('agent'), owner.toBuffer()], programId)[0];
}
export function agentWalletPda(owner: PublicKey, programId = LIMITS_PROGRAM_ID): PublicKey {
  return PublicKey.findProgramAddressSync([Buffer.from('wallet'), agentStatePda(owner, programId).toBuffer()], programId)[0];
}
const u32 = (n: number) => { const b = Buffer.alloc(4); b.writeUInt32LE(n); return b; };

/** The owner opens the agent wallet: the agent key, the stablecoins that count as money, the caps. */
export function openAgentIx(a: { owner: PublicKey; agent: PublicKey; mints: PublicKey[]; dailyCap: bigint; perBetCap: bigint; programId?: PublicKey }): TransactionInstruction {
  const programId = a.programId ?? LIMITS_PROGRAM_ID;
  const state = agentStatePda(a.owner, programId);
  return new TransactionInstruction({
    programId,
    keys: [w(a.owner, true), r(a.agent), w(state), r(agentWalletPda(a.owner, programId)), r(SystemProgram.programId)],
    data: Buffer.concat([disc('open_agent'), u64(a.dailyCap), u64(a.perBetCap), u32(a.mints.length), ...a.mints.map((m) => m.toBuffer())]),
  });
}

/** The owner names the agent key and the caps (and clears a revoke). */
export function setAgentIx(owner: PublicKey, agent: PublicKey, dailyCap: bigint, perBetCap: bigint, programId = LIMITS_PROGRAM_ID): TransactionInstruction {
  return new TransactionInstruction({
    programId,
    keys: [r(owner, true), w(agentStatePda(owner, programId))],
    data: Buffer.concat([disc('set_agent'), agent.toBuffer(), u64(dailyCap), u64(perBetCap)]),
  });
}

export function revokeAgentIx(owner: PublicKey, programId = LIMITS_PROGRAM_ID): TransactionInstruction {
  return new TransactionInstruction({ programId, keys: [r(owner, true), w(agentStatePda(owner, programId))], data: disc('revoke_agent') });
}

/** Wraps one venue instruction, built for the agent wallet as the bettor, into a capped `bet`. The
 *  wallet cannot sign at the top level, so it is passed unsigned; the program signs for it. Every
 *  other signer of the venue instruction (World's Lander) must sign the transaction. */
export function betIx(owner: PublicKey, agent: PublicKey, venueIx: TransactionInstruction, programId = LIMITS_PROGRAM_ID): TransactionInstruction {
  const state = agentStatePda(owner, programId);
  const wallet = agentWalletPda(owner, programId);
  return new TransactionInstruction({
    programId,
    keys: [
      r(agent, true), w(state), w(wallet), r(venueIx.programId),
      ...venueIx.keys.map((k) => ({ pubkey: k.pubkey, isSigner: k.pubkey.equals(wallet) ? false : k.isSigner, isWritable: k.isWritable })),
    ],
    data: Buffer.concat([disc('bet'), u32(venueIx.data.length), Buffer.from(venueIx.data)]),
  });
}

/** The owner takes tokens out of the agent wallet into `to` (a token account the owner holds). A
 *  token with a transfer hook needs the hook's accounts in `extra`. */
export function withdrawTokenIx(a: { owner: PublicKey; from: PublicKey; mint: PublicKey; to: PublicKey; amount: bigint; decimals: number; tokenProgram: PublicKey; extra?: { pubkey: PublicKey; isWritable: boolean }[]; programId?: PublicKey }): TransactionInstruction {
  const programId = a.programId ?? LIMITS_PROGRAM_ID;
  return new TransactionInstruction({
    programId,
    keys: [
      r(a.owner, true), r(agentStatePda(a.owner, programId)), r(agentWalletPda(a.owner, programId)), w(a.from), r(a.mint), w(a.to), r(a.tokenProgram),
      ...(a.extra ?? []).map((k) => ({ pubkey: k.pubkey, isSigner: false, isWritable: k.isWritable })),
    ],
    data: Buffer.concat([disc('withdraw_token'), u64(a.amount), Buffer.from([a.decimals])]),
  });
}

export function withdrawSolIx(owner: PublicKey, lamports: bigint, programId = LIMITS_PROGRAM_ID): TransactionInstruction {
  return new TransactionInstruction({
    programId,
    keys: [w(owner, true), r(agentStatePda(owner, programId)), w(agentWalletPda(owner, programId)), r(SystemProgram.programId)],
    data: Buffer.concat([disc('withdraw_sol'), u64(lamports)]),
  });
}

export interface AgentState {
  address: string; wallet: string; owner: string; agent: string; mints: string[];
  dailyCap: bigint; perBetCap: bigint; spentInWindow: bigint; windowStart: number; revoked: boolean; bets: bigint; staked: bigint;
}

export function decodeAgentState(address: PublicKey, raw: Buffer, programId = LIMITS_PROGRAM_ID): AgentState | null {
  if (raw.length < 188 || !raw.subarray(0, 8).equals(AGENT_DISC)) return null;
  const pk = (o: number) => new PublicKey(raw.subarray(o, o + 32));
  const n = raw[136];
  const wallet = PublicKey.createProgramAddressSync([Buffer.from('wallet'), address.toBuffer(), Buffer.from([raw[171]])], programId);
  return {
    address: address.toBase58(), wallet: wallet.toBase58(), owner: pk(8).toBase58(), agent: pk(40).toBase58(),
    mints: [pk(72), pk(104)].slice(0, n).map((k) => k.toBase58()),
    dailyCap: raw.readBigUInt64LE(137), perBetCap: raw.readBigUInt64LE(145), spentInWindow: raw.readBigUInt64LE(153),
    windowStart: Number(raw.readBigInt64LE(161)), revoked: raw[169] === 1, bets: raw.readBigUInt64LE(172), staked: raw.readBigUInt64LE(180),
  };
}

export async function fetchAgentState(conn: Connection, owner: PublicKey, programId = LIMITS_PROGRAM_ID): Promise<AgentState | null> {
  const address = agentStatePda(owner, programId);
  const info = await conn.getAccountInfo(address, 'confirmed');
  return info && info.owner.equals(programId) ? decodeAgentState(address, info.data, programId) : null;
}

/** Explorer links for the Agent page and the demo. */
export function explorerAddress(addr: string, cluster = process.env.NEXT_PUBLIC_LIMITS_CLUSTER || 'mainnet-beta'): string {
  return `https://explorer.solana.com/address/${addr}${cluster === 'mainnet-beta' ? '' : `?cluster=${cluster}`}`;
}
