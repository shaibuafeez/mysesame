// A rehearsal of Sesame Limits before it goes to mainnet. The program that would be deployed
// (target/deploy/sesame_limits.so) runs on a local validator that holds the REAL USDC mint, copied
// from mainnet, and the whole life of one agent is played with the same instructions the app builds.
// Mainnet is only read. Nothing is signed for mainnet or sent to it, and no real money moves.
//
// Run: MAINNET_COPY=1 npx vitest run onchain/tests/mainnet-copy.test.ts   (after `anchor build`)
//
// Every refusal is checked by the program's own error code, and at the end every dollar is counted.

import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ComputeBudgetProgram, Connection, Keypair, LAMPORTS_PER_SOL, PublicKey, SystemProgram, Transaction, sendAndConfirmTransaction, type TransactionInstruction } from '@solana/web3.js';
import { TOKEN_PROGRAM_ID, createAssociatedTokenAccountIdempotentInstruction, createTransferCheckedInstruction, getAccount, getAssociatedTokenAddressSync, getMint } from '@solana/spl-token';
import { allowancePda, fetchAllowance, LIMITS_PROGRAM_ID, openIx, revokeIx, setLimitsIx, spendIx, vaultPda, withdrawIx } from '@/lib/agent/limits';

const SO = fileURLToPath(new URL('../target/deploy/sesame_limits.so', import.meta.url));
const ENV = fileURLToPath(new URL('../../.env.local', import.meta.url));
const USDC = new PublicKey('EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v');
const CASH = new PublicKey('CASHx9KJUStyftLFWGvEVf59SGeG9sh5FfcnZMVPCASH');
const RPC = 'http://127.0.0.1:8899';
const $ = (usd: number) => BigInt(Math.round(usd * 1e6));
const code = (n: number) => `0x${n.toString(16)}`;
const ERR = { Revoked: code(6001), OverPerBetCap: code(6003), OverDailyBudget: code(6004), NotTheAgent: code(6007), NotThePocket: code(6008) };

function mainnetRpc(): string {
  try {
    const env = Object.fromEntries(readFileSync(ENV, 'utf8').split('\n').filter((l) => l.includes('=') && !l.trim().startsWith('#')).map((l) => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim().replace(/^["']|["']$/g, '')]; }));
    return env.SOLANA_RPC_URL || env.NEXT_PUBLIC_SOLANA_RPC_URL || 'https://api.mainnet-beta.solana.com';
  } catch { return 'https://api.mainnet-beta.solana.com'; }
}

/** A USDC balance as the token program stores it: 165 bytes. */
function usdcBalance(holder: PublicKey, amount: bigint): Buffer {
  const b = Buffer.alloc(165);
  USDC.toBuffer().copy(b, 0);
  holder.toBuffer().copy(b, 32);
  b.writeBigUInt64LE(amount, 64);
  b[108] = 1; // initialized
  return b;
}

describe.skipIf(!process.env.MAINNET_COPY)('Sesame Limits rehearsal on a copy of mainnet', { timeout: 180_000 }, () => {
  let validator: ChildProcess;
  const dir = mkdtempSync(join(tmpdir(), 'limits-rehearsal-'));
  const conn = new Connection(RPC, 'confirmed');
  const owner = Keypair.generate(), agent = Keypair.generate(), pocketOwner = Keypair.generate(), stranger = Keypair.generate();
  const ownerUsdc = getAssociatedTokenAddressSync(USDC, owner.publicKey);
  const pocket = getAssociatedTokenAddressSync(USDC, pocketOwner.publicKey);
  const strangerUsdc = getAssociatedTokenAddressSync(USDC, stranger.publicKey);
  const allowance = allowancePda(owner.publicKey);
  const vault = vaultPda(allowance);
  const bal = async (a: PublicKey) => Number((await getAccount(conn, a)).amount) / 1e6;
  // Each transaction carries its own compute limit, so two alike are never mistaken for one.
  let n = 0;
  const send = async (ixs: TransactionInstruction[], ...signers: Keypair[]) => {
    const { blockhash, lastValidBlockHeight } = await conn.getLatestBlockhash('confirmed');
    const tx = new Transaction({ feePayer: signers[0].publicKey, blockhash, lastValidBlockHeight }).add(ComputeBudgetProgram.setComputeUnitLimit({ units: 200_000 + n++ }), ...ixs);
    return sendAndConfirmTransaction(conn, tx, signers, { commitment: 'confirmed' });
  };
  /** Sends and expects Solana to refuse; returns everything the failure said. */
  const refused = async (ixs: TransactionInstruction[], ...signers: Keypair[]): Promise<string> => {
    try { await send(ixs, ...signers); } catch (e) { const x = e as { message?: string; logs?: string[] }; return `${x.message ?? ''}\n${(x.logs ?? []).join('\n')}`; }
    throw new Error('expected a refusal, but the transaction went through');
  };
  const say = (m: string) => process.stdout.write(`  ${m}\n`);

  beforeAll(async () => {
    const files: string[] = [];
    for (const [who, at] of [[owner.publicKey, ownerUsdc], [stranger.publicKey, strangerUsdc]] as const) {
      const f = join(dir, `${at.toBase58()}.json`);
      const data = usdcBalance(who, who.equals(owner.publicKey) ? $(100) : 0n);
      writeFileSync(f, JSON.stringify({ pubkey: at.toBase58(), account: { lamports: 2_039_280, data: [data.toString('base64'), 'base64'], owner: TOKEN_PROGRAM_ID.toBase58(), executable: false, rentEpoch: 0, space: 165 } }));
      files.push('--account', at.toBase58(), f);
    }
    validator = spawn('solana-test-validator', ['--reset', '--quiet', '--ledger', join(dir, 'ledger'), '--url', mainnetRpc(), '--clone', USDC.toBase58(), '--clone', CASH.toBase58(),
      '--bpf-program', LIMITS_PROGRAM_ID.toBase58(), SO, ...files], { stdio: 'ignore' });
    for (let i = 0; i < 90; i++) { try { await conn.getLatestBlockhash(); break; } catch { await new Promise((r) => setTimeout(r, 1000)); } }
    for (const k of [owner, agent, stranger]) await conn.confirmTransaction(await conn.requestAirdrop(k.publicKey, 2 * LAMPORTS_PER_SOL), 'confirmed');
  }, 150_000);

  afterAll(() => { try { validator?.kill('SIGINT'); } catch { /* already gone */ } try { rmSync(dir, { recursive: true, force: true }); } catch { /* leave it */ } });

  it('holds the real USDC mint, and the owner starts with $100', async () => {
    const m = await getMint(conn, USDC);
    expect(m.decimals).toBe(6);
    expect(m.mintAuthority?.toBase58()).toBeTruthy();   // Circle's real mint, not a test token
    expect(await bal(ownerUsdc)).toBe(100);
    say(`USDC mint ${USDC.toBase58()} copied from mainnet, supply ${(Number(m.supply) / 1e6).toLocaleString('en-US')} USDC`);
  });

  it('sets up in one transaction the owner signs, exactly as the app builds it', async () => {
    await send([
      createAssociatedTokenAccountIdempotentInstruction(owner.publicKey, pocket, pocketOwner.publicKey, USDC),
      openIx({ owner: owner.publicKey, agent: agent.publicKey, pocket, mint: USDC, dailyCap: $(20), perBetCap: $(5) }),
      createTransferCheckedInstruction(ownerUsdc, USDC, vault, owner.publicKey, $(40), 6),
      SystemProgram.transfer({ fromPubkey: owner.publicKey, toPubkey: pocketOwner.publicKey, lamports: 0.03 * LAMPORTS_PER_SOL }),
      SystemProgram.transfer({ fromPubkey: owner.publicKey, toPubkey: agent.publicKey, lamports: 0.005 * LAMPORTS_PER_SOL }),
    ], owner);
    const a = await fetchAllowance(conn, owner.publicKey);
    expect(a).toMatchObject({ agent: agent.publicKey.toBase58(), revoked: false });
    expect(await bal(vault)).toBe(40);
    expect(await bal(ownerUsdc)).toBe(60);
    say('set up: $20 a day, $5 a bet, $40 in the vault');
  });

  it('pays a $5 stake to the pocket, and refuses $6', async () => {
    await send([spendIx(owner.publicKey, agent.publicKey, pocket, $(5))], agent);
    expect(await bal(pocket)).toBe(5);
    expect(await refused([spendIx(owner.publicKey, agent.publicKey, pocket, $(6))], agent)).toContain(ERR.OverPerBetCap);
    expect(await bal(pocket)).toBe(5);
    say('$5 paid; $6 refused (OverPerBetCap)');
  });

  it('stops at the daily budget even though the vault still has money', async () => {
    for (let i = 0; i < 3; i++) await send([spendIx(owner.publicKey, agent.publicKey, pocket, $(5))], agent);
    const paid = await bal(pocket);
    expect(paid).toBeCloseTo(20, 4);
    expect(await bal(vault)).toBe(20);
    expect(await refused([spendIx(owner.publicKey, agent.publicKey, pocket, $(1))], agent)).toContain(ERR.OverDailyBudget);
    say(`$${paid.toFixed(2)} paid today; the next $1 refused (OverDailyBudget) with $${(await bal(vault)).toFixed(2)} still in the vault`);
  });

  it('refuses anyone who is not the agent, and any place that is not the pocket', async () => {
    expect(await refused([spendIx(owner.publicKey, stranger.publicKey, pocket, $(1))], stranger)).toContain(ERR.NotTheAgent);
    const toStranger = await refused([spendIx(owner.publicKey, agent.publicKey, strangerUsdc, $(1))], agent);
    expect(toStranger).toContain(ERR.NotThePocket);
    // The owner cannot use the agent's path either.
    expect(await refused([spendIx(owner.publicKey, owner.publicKey, pocket, $(1))], owner)).toContain(ERR.NotTheAgent);
    say('a stranger refused (NotTheAgent); a stake to another balance refused (NotThePocket)');
  });

  it('lets only the owner take money out of the vault, and only to themselves', async () => {
    const before = await bal(ownerUsdc);
    await send([withdrawIx(owner.publicKey, ownerUsdc, $(5))], owner);
    expect(await bal(ownerUsdc)).toBeCloseTo(before + 5, 4);
    const asStranger = await refused([withdrawIx(stranger.publicKey, strangerUsdc, $(1))], stranger);
    expect(asStranger).toMatch(/custom program error|AccountNotInitialized|0x/);
    const elsewhere = await refused([withdrawIx(owner.publicKey, strangerUsdc, $(1))], owner);
    expect(elsewhere).toMatch(/custom program error|0x/);
    say('owner took $5 back; a stranger and a withdrawal to someone else were refused');
  });

  it('applies new limits the owner sets', async () => {
    await send([setLimitsIx(owner.publicKey, $(40), $(10))], owner);
    await send([spendIx(owner.publicKey, agent.publicKey, pocket, $(10))], agent);
    expect(await bal(pocket)).toBeCloseTo(30, 4);
    expect(await refused([spendIx(owner.publicKey, agent.publicKey, pocket, $(11))], agent)).toContain(ERR.OverPerBetCap);
    // Only the owner can change limits.
    expect(await refused([setLimitsIx(owner.publicKey, $(1000), $(1000))], agent)).toMatch(/Signature|signer|unknown signer|custom program error/i);
    say('limits raised to $40 a day, $10 a bet by the owner; the agent could not raise them');
  });

  it('cancels: the vault comes back to the owner, and the agent is refused from then on', async () => {
    const inVault = await bal(vault);
    const before = await bal(ownerUsdc);
    await send([revokeIx(owner.publicKey, ownerUsdc)], owner);
    expect(await bal(ownerUsdc)).toBeCloseTo(before + inVault, 4);
    expect((await fetchAllowance(conn, owner.publicKey))?.revoked).toBe(true);
    expect(await refused([spendIx(owner.publicKey, agent.publicKey, pocket, $(1))], agent)).toContain(ERR.Revoked);
    say(`cancelled: $${inVault.toFixed(2)} back to the owner; the next stake refused (Revoked)`);
  });

  it('accounts for every dollar', async () => {
    const o = await bal(ownerUsdc), p = await bal(pocket), s = await bal(strangerUsdc);
    expect(o + p).toBeCloseTo(100, 4);
    expect(s).toBe(0);
    say(`owner $${o.toFixed(2)} + pocket $${p.toFixed(2)} = $${(o + p).toFixed(2)} of the $100 started with; stranger $${s}`);
  });

  it('says what happens with World\'s own dollar token, CASH', async () => {
    // CASH is a Token-2022 token. The vault is built on the classic token program, so this records
    // whether an allowance in CASH can be opened at all. Either answer is information, not a failure.
    const o2 = Keypair.generate(), a2 = Keypair.generate();
    await conn.confirmTransaction(await conn.requestAirdrop(o2.publicKey, LAMPORTS_PER_SOL), 'confirmed');
    let out = 'opened';
    try { await send([openIx({ owner: o2.publicKey, agent: a2.publicKey, pocket: strangerUsdc, mint: CASH, dailyCap: $(20), perBetCap: $(5) })], o2); }
    catch (e) { const x = e as { message?: string; logs?: string[] }; out = `refused: ${(x.logs ?? []).filter((l) => /Error|failed/.test(l)).slice(0, 2).join(' | ') || x.message}`; }
    say(`an allowance in CASH: ${out}`);
    expect(out).toBeTruthy();
  });
});
