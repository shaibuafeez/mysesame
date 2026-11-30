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
  6008: 'not to its pocket', 6009: 'not to the owner',
};
export function limitsRefusal(e: unknown): string | null {
  const m = String(e instanceof Error ? e.message : e) + ' ' + JSON.stringify((e as { logs?: unknown })?.logs ?? '');
  const hex = m.match(/custom program error: 0x([0-9a-f]+)/i);
  const code = hex ? parseInt(hex[1], 16) : Number(m.match(/"Custom":\s*(\d+)/)?.[1] ?? NaN);
  return ERRORS[code] ?? null;
}

/** Explorer links for the Agent page and the demo. */
export function explorerAddress(addr: string, cluster = process.env.NEXT_PUBLIC_LIMITS_CLUSTER || 'mainnet-beta'): string {
  return `https://explorer.solana.com/address/${addr}${cluster === 'mainnet-beta' ? '' : `?cluster=${cluster}`}`;
}
