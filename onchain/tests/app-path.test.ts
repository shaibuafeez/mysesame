// The app's own code against the real program. The other tests build their own transactions; this
// one calls the same functions the website and the agent engine call (lib/agent/limitsWallet.ts):
// setup, the agent's stake, add money, withdraw, change limits, revoke, and setup again afterwards.
// The person's part is signed here the way their wallet would sign it: the transaction the app
// built, unchanged.
//
// Runs on a local validator holding the REAL USDC mint, copied from mainnet, and the program file
// that would be deployed. Mainnet is only read. No real money moves.
//
// Run: MAINNET_COPY=1 npx vitest run onchain/tests/app-path.test.ts

import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Connection, Keypair, LAMPORTS_PER_SOL, PublicKey, Transaction } from '@solana/web3.js';
import { TOKEN_PROGRAM_ID, getAccount, getAssociatedTokenAddressSync } from '@solana/spl-token';
import { fetchAllowance, limitsRefusal, LIMITS_PROGRAM_ID } from '@/lib/agent/limits';
import * as W from '@/lib/agent/limitsWallet';
import type { Setup } from '@/lib/agent/swig';

const SO = fileURLToPath(new URL('../target/deploy/sesame_limits.so', import.meta.url));
const ENV = fileURLToPath(new URL('../../.env.local', import.meta.url));
const USDC = new PublicKey('EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v');
const RPC = 'http://127.0.0.1:8899';

function mainnetRpc(): string {
  try {
    const env = Object.fromEntries(readFileSync(ENV, 'utf8').split('\n').filter((l) => l.includes('=') && !l.trim().startsWith('#')).map((l) => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim().replace(/^["']|["']$/g, '')]; }));
    return env.SOLANA_RPC_URL || env.NEXT_PUBLIC_SOLANA_RPC_URL || 'https://api.mainnet-beta.solana.com';
  } catch { return 'https://api.mainnet-beta.solana.com'; }
}

function usdcBalance(holder: PublicKey, amount: bigint): Buffer {
  const b = Buffer.alloc(165);
  USDC.toBuffer().copy(b, 0);
  holder.toBuffer().copy(b, 32);
  b.writeBigUInt64LE(amount, 64);
  b[108] = 1;
  return b;
}

describe.skipIf(!process.env.MAINNET_COPY)('the app\'s own limits code against the real program', { timeout: 180_000 }, () => {
  let validator: ChildProcess;
  const dir = mkdtempSync(join(tmpdir(), 'limits-app-'));
  const conn = new Connection(RPC, 'confirmed');
  const owner = Keypair.generate();
  const me = owner.publicKey.toBase58();
  const ownerUsdc = getAssociatedTokenAddressSync(USDC, owner.publicKey);
  const bal = async (a: PublicKey) => Number((await getAccount(conn, a)).amount) / 1e6;
  const say = (m: string) => process.stdout.write(`  ${m}\n`);
  /** What the person's wallet does: sign the transaction the app built, as it is, and send it. */
  const signAndSend = async (b64: string) => {
    const tx = Transaction.from(Buffer.from(b64, 'base64'));
    tx.partialSign(owner);
    const sig = await conn.sendRawTransaction(tx.serialize(), { preflightCommitment: 'confirmed' });
    const r = await conn.confirmTransaction({ signature: sig, blockhash: tx.recentBlockhash!, lastValidBlockHeight: tx.lastValidBlockHeight ?? (await conn.getBlockHeight()) + 150 }, 'confirmed');
    if (r.value.err) throw new Error(JSON.stringify(r.value.err));
    return sig;
  };
  const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
  let s: Setup;
  let pocketUsdc: PublicKey;

  beforeAll(async () => {
    const f = join(dir, `${ownerUsdc.toBase58()}.json`);
    const data = usdcBalance(owner.publicKey, 100_000_000n);
    writeFileSync(f, JSON.stringify({ pubkey: ownerUsdc.toBase58(), account: { lamports: 2_039_280, data: [data.toString('base64'), 'base64'], owner: TOKEN_PROGRAM_ID.toBase58(), executable: false, rentEpoch: 0, space: 165 } }));
    validator = spawn('solana-test-validator', ['--reset', '--quiet', '--ledger', join(dir, 'ledger'), '--url', mainnetRpc(), '--clone', USDC.toBase58(),
      '--bpf-program', LIMITS_PROGRAM_ID.toBase58(), SO, '--account', ownerUsdc.toBase58(), f], { stdio: 'ignore' });
    for (let i = 0; i < 90; i++) { try { await conn.getLatestBlockhash(); break; } catch { await pause(1000); } }
    await conn.confirmTransaction(await conn.requestAirdrop(owner.publicKey, 2 * LAMPORTS_PER_SOL), 'confirmed');
  }, 150_000);

  afterAll(() => { try { validator?.kill('SIGINT'); } catch { /* already gone */ } try { rmSync(dir, { recursive: true, force: true }); } catch { /* leave it */ } });

  it('setup: the app builds one transaction, the person signs it, the app sees it land', async () => {
    s = await W.buildSetup(me, 20, 5, 20, conn);
    expect(s.id).toBe(LIMITS_PROGRAM_ID.toBase58());
    const agentPub = Keypair.fromSecretKey(s.agentSecret).publicKey.toBase58();
    expect(await W.setupLanded(me, agentPub, conn)).toBe(false);
    await signAndSend(s.transaction);
    expect(await W.setupLanded(me, agentPub, conn)).toBe(true);
    pocketUsdc = getAssociatedTokenAddressSync(USDC, new PublicKey(s.pocket));
    expect(await W.vaultUsd(s.wallet, conn)).toBe(20);
    expect(await bal(ownerUsdc)).toBe(80);
    expect(await conn.getBalance(new PublicKey(s.pocket))).toBeGreaterThan(0.02 * LAMPORTS_PER_SOL);
    say(`setup landed: $20 a day, $5 a bet, $20 in the vault, cost ${s.costSol.toFixed(4)} SOL`);
  });

  it('a setup the person cannot afford is refused before anything is sent', async () => {
    const poor = Keypair.generate();
    await conn.confirmTransaction(await conn.requestAirdrop(poor.publicKey, LAMPORTS_PER_SOL), 'confirmed');
    await expect(W.buildSetup(poor.publicKey.toBase58(), 20, 5, 20, conn)).rejects.toThrow(/USDC|SOL/);
  });

  it('the agent stakes $5 with the engine\'s own call; $6 is refused in words the engine knows', async () => {
    await W.topUpPocket(me, s.pocket, s.agentSecret, 5, conn);
    expect(await bal(pocketUsdc)).toBe(5);
    const e = await W.topUpPocket(me, s.pocket, s.agentSecret, 6, conn).then(() => null, (x: unknown) => x);
    expect(e).not.toBeNull();
    expect(limitsRefusal(e)).toBe('over the per-bet cap');
    expect(await bal(pocketUsdc)).toBe(5);
    say('$5 staked; $6 refused: over the per-bet cap');
  });

  it('the daily budget stops the agent, and the engine reads the refusal as the daily limit', async () => {
    for (const usd of [4.99, 4.98, 4.97]) { await W.topUpPocket(me, s.pocket, s.agentSecret, usd, conn); }
    // $19.94 of $20 used; the vault holds $0.06, so add money first to prove the budget (not an empty vault) refuses.
    await signAndSend(await W.buildFund(me, 10, conn));
    expect(await W.vaultUsd(s.wallet, conn)).toBeCloseTo(10.06, 6);
    const e = await W.topUpPocket(me, s.pocket, s.agentSecret, 1, conn).then(() => null, (x: unknown) => x);
    expect(limitsRefusal(e)).toBe('over the daily budget');
    say('$19.94 used today; $10 added by the person; the next $1 refused: over the daily budget');
  });

  it('the person raises the limits; the agent can then stake more', async () => {
    await signAndSend(await W.buildLimitsUpdate(me, 40, 10, conn));
    const a = await fetchAllowance(conn, owner.publicKey);
    expect(a).toMatchObject({ revoked: false });
    await W.topUpPocket(me, s.pocket, s.agentSecret, 8, conn);
    expect(await bal(pocketUsdc)).toBeCloseTo(27.94, 6);
    say('limits raised to $40 a day, $10 a bet; an $8 stake went through');
  });

  it('the person withdraws the vault to their own balance', async () => {
    const w = await W.buildVaultWithdraw(me, conn);
    expect(w?.usd).toBeCloseTo(2.06, 6);
    await signAndSend(w!.transaction);
    expect(await W.vaultUsd(s.wallet, conn)).toBe(0);
    expect(await W.buildVaultWithdraw(me, conn)).toBeNull();
    expect(await bal(ownerUsdc)).toBeCloseTo(72.06, 6);
    say('vault withdrawn: $2.06 back to the person');
  });

  it('revoke: the vault comes back and the agent is refused', async () => {
    await signAndSend(await W.buildFund(me, 5, conn));
    await signAndSend(await W.buildRevoke(me, conn));
    expect(await bal(ownerUsdc)).toBeCloseTo(72.06, 6);
    const agentPub = Keypair.fromSecretKey(s.agentSecret).publicKey.toBase58();
    expect(await W.setupLanded(me, agentPub, conn)).toBe(false);
    const e = await W.topUpPocket(me, s.pocket, s.agentSecret, 1, conn).then(() => null, (x: unknown) => x);
    expect(limitsRefusal(e)).toBe('revoked by the owner');
    say('revoked: $5 back to the person; the old agent refused');
  });

  it('setup again after a revoke: a new agent works, the old one stays refused', async () => {
    const old = s;
    s = await W.buildSetup(me, 10, 5, 10, conn);
    await signAndSend(s.transaction);
    const agentPub = Keypair.fromSecretKey(s.agentSecret).publicKey.toBase58();
    expect(await W.setupLanded(me, agentPub, conn)).toBe(true);
    await W.topUpPocket(me, s.pocket, s.agentSecret, 5, conn);
    expect(await bal(getAssociatedTokenAddressSync(USDC, new PublicKey(s.pocket)))).toBe(5);
    const e = await W.topUpPocket(me, old.pocket, old.agentSecret, 1, conn).then(() => null, (x: unknown) => x);
    expect(e).not.toBeNull();
    expect(limitsRefusal(e)).toBeTruthy();
    say(`set up again with a new agent; the old agent refused: ${limitsRefusal(e)}`);
  });

  it('every dollar is accounted for', async () => {
    const total = (await bal(ownerUsdc)) + (await W.vaultUsd(s.wallet, conn)) + (await bal(pocketUsdc)) + (await bal(getAssociatedTokenAddressSync(USDC, new PublicKey(s.pocket))));
    expect(total).toBeCloseTo(100, 6);
    say(`person + vault + both pockets = $${total.toFixed(2)} of the $100 started with`);
  });
});
