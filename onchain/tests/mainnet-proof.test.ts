// A public proof of Sesame Limits on MAINNET, with real USDC as the allowance's token.
//
// Part 1 moves no money, only network fees and account rent from the deploy wallet:
//   LIMITS_MAINNET=open npx vitest run onchain/tests/mainnet-proof.test.ts
//   opens an allowance ($20 a day, $5 a bet), then asks for a $6 stake, which the program REFUSES.
//
// Part 2 moves real USDC that the wallet's owner has put in it, so its owner runs it:
//   LIMITS_MAINNET=stake npx vitest run onchain/tests/mainnet-proof.test.ts
//   puts $5 in the vault, the agent stakes $5 (ALLOWED), the owner revokes, a $1 stake is REFUSED.
//
// Refused stakes are sent without preflight, so they land on chain as failed transactions carrying
// the program's own error. Results are written to onchain/mainnet-proof.json.

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { ComputeBudgetProgram, Connection, Keypair, PublicKey, Transaction, sendAndConfirmTransaction, type TransactionInstruction } from '@solana/web3.js';
import { createAssociatedTokenAccountIdempotentInstruction, createTransferCheckedInstruction, getAccount, getAssociatedTokenAddressSync } from '@solana/spl-token';
import { allowancePda, fetchAllowance, LIMITS_PROGRAM_ID, openIx, revokeIx, spendIx, vaultPda } from '@/lib/agent/limits';

const KEY = fileURLToPath(new URL('../.keys/mainnet-deployer.json', import.meta.url));
const AGENT = fileURLToPath(new URL('../.keys/mainnet-proof-agent.json', import.meta.url));
const OUT = fileURLToPath(new URL('../mainnet-proof.json', import.meta.url));
const ENV = fileURLToPath(new URL('../../.env.local', import.meta.url));
const USDC = new PublicKey('EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v');
const tx = (sig: string) => `https://explorer.solana.com/tx/${sig}`;
const $ = (usd: number) => BigInt(Math.round(usd * 1e6));
const part = process.env.LIMITS_MAINNET;

function rpcUrl(): string {
  try {
    const env = Object.fromEntries(readFileSync(ENV, 'utf8').split('\n').filter((l) => l.includes('=') && !l.trim().startsWith('#')).map((l) => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim().replace(/^["']|["']$/g, '')]; }));
    return env.SOLANA_RPC_URL || env.NEXT_PUBLIC_SOLANA_RPC_URL || 'https://api.mainnet-beta.solana.com';
  } catch { return 'https://api.mainnet-beta.solana.com'; }
}
const load = (f: string) => Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(f, 'utf8'))));
const readProof = (): Record<string, string> => { try { return Object.fromEntries(Object.entries(JSON.parse(readFileSync(OUT, 'utf8')).transactions).map(([k, v]) => [k, (v as { signature: string }).signature])); } catch { return {}; } };

describe.skipIf(part !== 'open' && part !== 'stake')('Sesame Limits, public proof on mainnet', { timeout: 300_000 }, () => {
  const conn = new Connection(rpcUrl(), 'confirmed');
  const owner = load(KEY);
  // The agent and the pocket's holder are kept between the two parts.
  const keys = (): { agent: Keypair; pocketOwner: Keypair } => {
    if (!existsSync(AGENT)) {
      const a = Keypair.generate(), p = Keypair.generate();
      writeFileSync(AGENT, JSON.stringify({ agent: [...a.secretKey], pocket: [...p.secretKey] }), { mode: 0o600 });
    }
    const j = JSON.parse(readFileSync(AGENT, 'utf8'));
    return { agent: Keypair.fromSecretKey(Uint8Array.from(j.agent)), pocketOwner: Keypair.fromSecretKey(Uint8Array.from(j.pocket)) };
  };
  let n = 0;
  const wrap = (ixs: TransactionInstruction[]) => new Transaction().add(ComputeBudgetProgram.setComputeUnitLimit({ units: 200_000 + n++ }), ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 20_000 }), ...ixs);
  // The owner's wallet pays every fee, so the agent needs no SOL of its own here.
  const ok = (ixs: TransactionInstruction[], ...signers: Keypair[]) => sendAndConfirmTransaction(conn, wrap(ixs), [owner, ...signers], { commitment: 'confirmed' });
  const refused = async (ixs: TransactionInstruction[], ...signers: Keypair[]) => {
    const t = wrap(ixs);
    const { blockhash, lastValidBlockHeight } = await conn.getLatestBlockhash('confirmed');
    t.recentBlockhash = blockhash; t.feePayer = owner.publicKey; t.sign(owner, ...signers);
    const sig = await conn.sendRawTransaction(t.serialize(), { skipPreflight: true, maxRetries: 5 });
    let thrown: unknown = null;
    try { await conn.confirmTransaction({ signature: sig, blockhash, lastValidBlockHeight }, 'confirmed'); } catch (e) { thrown = e; }
    const st = await conn.getTransaction(sig, { commitment: 'confirmed', maxSupportedTransactionVersion: 0 });
    return { sig, err: JSON.stringify(st?.meta?.err ?? thrown ?? null) };
  };
  const save = (proof: Record<string, string>) => {
    writeFileSync(OUT, JSON.stringify({
      program: LIMITS_PROGRAM_ID.toBase58(), cluster: 'mainnet-beta', token: 'USDC', owner: owner.publicKey.toBase58(), allowance: allowancePda(owner.publicKey).toBase58(),
      transactions: Object.fromEntries(Object.entries(proof).map(([k, v]) => [k, { signature: v, explorer: tx(v) }])),
    }, null, 2));
    for (const [k, v] of Object.entries(proof)) process.stdout.write(`${k.padEnd(22)} ${tx(v)}\n`);
  };

  it.skipIf(part !== 'open')('opens an allowance and refuses a stake over the per-bet cap', async () => {
    const { agent, pocketOwner } = keys();
    const pocket = getAssociatedTokenAddressSync(USDC, pocketOwner.publicKey);
    const proof = readProof();
    if (!(await fetchAllowance(conn, owner.publicKey))) {
      proof.open = await ok([
        createAssociatedTokenAccountIdempotentInstruction(owner.publicKey, pocket, pocketOwner.publicKey, USDC),
        openIx({ owner: owner.publicKey, agent: agent.publicKey, pocket, mint: USDC, dailyCap: $(20), perBetCap: $(5) }),
      ]);
    }
    const a = await fetchAllowance(conn, owner.publicKey);
    expect(a).toMatchObject({ agent: agent.publicKey.toBase58(), revoked: false });
    const over = await refused([spendIx(owner.publicKey, agent.publicKey, pocket, $(6))], agent);
    expect(over.err).toContain('6003'); // OverPerBetCap
    proof.refusedOverPerBetCap = over.sig;
    save(proof);
  });

  it.skipIf(part !== 'stake')('pays a stake within the limits, revokes, and refuses a stake after the revoke', async () => {
    const { agent, pocketOwner } = keys();
    const pocket = getAssociatedTokenAddressSync(USDC, pocketOwner.publicKey);
    const ownerUsdc = getAssociatedTokenAddressSync(USDC, owner.publicKey);
    const vault = vaultPda(allowancePda(owner.publicKey));
    const have = await getAccount(conn, ownerUsdc).then((x) => Number(x.amount) / 1e6, () => 0);
    if (have < 5) throw new Error(`The wallet ${owner.publicKey.toBase58()} holds $${have} USDC. It needs $5.`);
    const proof = readProof();
    proof.fund = await ok([createTransferCheckedInstruction(ownerUsdc, USDC, vault, owner.publicKey, $(5), 6)]);
    proof.stakeWithinLimits = await ok([spendIx(owner.publicKey, agent.publicKey, pocket, $(5))], agent);
    expect(Number((await getAccount(conn, pocket)).amount)).toBeGreaterThanOrEqual(5_000_000);
    proof.revoke = await ok([revokeIx(owner.publicKey, ownerUsdc)]);
    const after = await refused([spendIx(owner.publicKey, agent.publicKey, pocket, $(1))], agent);
    expect(after.err).toContain('6001'); // Revoked
    proof.refusedAfterRevoke = after.sig;
    // The $5 is now in the pocket; send it back to the owner so nothing is left behind.
    proof.pocketReturned = await ok([createTransferCheckedInstruction(pocket, USDC, ownerUsdc, pocketOwner.publicKey, $(5), 6)], pocketOwner);
    save(proof);
  });
});
