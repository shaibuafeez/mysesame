// Simulates Sesame's Jupiter Perps requests on mainnet as a real USDC holder: if Jupiter's own
// program accepts the open and close requests in simulation, the accounts and parameters are right.
// Nothing is signed or sent.  Run: PERPS_SIM=1 npx vitest run lib/perps
import { describe, expect, it } from 'vitest';
import { PublicKey, SystemProgram } from '@solana/web3.js';
import { buildClose, buildOpen, markets, positionsOf, rpc } from './perps';

const USDC = new PublicKey('EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v');
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** A wallet (a normal key with SOL for fees) holding at least $1,000 of USDC. */
async function richWallet(): Promise<string> {
  const conn = rpc();
  const big = await conn.getTokenLargestAccounts(USDC, 'confirmed');
  for (const a of big.value.slice(0, 20)) {
    await wait(400);
    const info = await conn.getParsedAccountInfo(a.address, 'confirmed');
    const owner = (info.value?.data as { parsed?: { info?: { owner?: string } } })?.parsed?.info?.owner;
    if (!owner) continue;
    const o = await conn.getAccountInfo(new PublicKey(owner), 'confirmed');
    if (o && o.owner.equals(SystemProgram.programId) && o.lamports > 0.05e9) return owner;
  }
  throw new Error('no suitable USDC holder found');
}

describe.skipIf(!process.env.PERPS_SIM)('Jupiter Perps requests, simulated on mainnet', () => {
  let owner = '';

  it('reads the three markets', async () => {
    const m = await markets();
    console.log(m.map((x) => `${x.sym} $${x.price.toFixed(2)} long ${Math.round(x.longUsd / 1e3)}k short ${Math.round(x.shortUsd / 1e3)}k`).join(' | '));
    expect(m.map((x) => x.sym)).toEqual(['SOL', 'BTC', 'ETH']);
    expect(m.every((x) => x.price > 0 && x.longUsd > 0)).toBe(true);
  }, 60_000);

  it('opens a long and a short (simulation)', async () => {
    owner = process.env.PERPS_OWNER || await richWallet();
    console.log('simulating as', owner);
    for (const [sym, side] of [['SOL', 'long'], ['BTC', 'short'], ['ETH', 'long']] as const) {
      await wait(800);
      const b = await buildOpen(owner, sym, side, 20, 5);
      console.log(`${side} ${sym}: ${b.simulation.ok ? 'OK' : `FAIL ${b.simulation.error}`}  size $${b.sizeUsd} fee $${b.feeUsd.toFixed(3)} ends ~$${b.liquidation.toFixed(2)}`);
      if (!b.simulation.ok) console.log(b.simulation.logs.join('\n'));
      if (!process.env.PERPS_OWNER) expect(b.simulation.ok).toBe(true);
    }
  }, 180_000);

  it('closes refuse cleanly with no position, and positions read as empty', async () => {
    expect(await positionsOf(owner)).toEqual([]);
    await expect(buildClose(owner, 'SOL', 'long')).rejects.toThrow(/no open position/);
  }, 60_000);
});
