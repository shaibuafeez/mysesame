// Finds real close requests on Jupiter Perps that pay out in USDC (long and short) and prints their
// parameters, plus each transaction's other instructions (compute budget, ATA creation).
import { Connection, PublicKey } from '@solana/web3.js';
import { BorshCoder } from '@coral-xyz/anchor';
import { readFileSync } from 'node:fs';
const env = Object.fromEntries(readFileSync('.env.local', 'utf8').split('\n').filter((l) => /^[A-Z_]+=/.test(l)).map((l) => [l.split('=')[0], l.slice(l.indexOf('=') + 1).replace(/^"|"$/g, '')]));
const conn = new Connection(env.NEXT_PUBLIC_SOLANA_RPC_URL || 'https://api.mainnet-beta.solana.com', 'confirmed');
const PROGRAM = new PublicKey('PERPHjGBqRHArX4DySjwM6UJHiR3sWAatqfdBS2qQJu');
const USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const USDC_CUSTODY = 'G18jKKXQwBbrHeiK3C9MRXhkHsLHf7XgCSisykV46EZa';
const idl = JSON.parse(readFileSync('lib/perps/idl.json', 'utf8'));
const coder = new BorshCoder(idl);
const def = idl.instructions.find((i) => i.name === 'createDecreasePositionMarketRequest');
const at = (n) => def.accounts.findIndex((a) => a.name === n);
const want = { long: 1, short: 1 }; let before;
for (let page = 0; page < 6 && (want.long || want.short); page++) {
  const sigs = await conn.getSignaturesForAddress(PROGRAM, { limit: 300, before });
  before = sigs.at(-1)?.signature;
  for (const s of sigs) {
    if (s.err || !(want.long || want.short)) continue;
    await new Promise((r) => setTimeout(r, 600));
    const tx = await conn.getTransaction(s.signature, { maxSupportedTransactionVersion: 0 }).catch(() => null);
    if (!tx) continue;
    const keys = tx.transaction.message.getAccountKeys({ accountKeysFromLookups: tx.meta?.loadedAddresses });
    for (const ix of tx.transaction.message.compiledInstructions) {
      if (!keys.get(ix.programIdIndex)?.equals(PROGRAM)) continue;
      const dec = coder.instruction.decode(Buffer.from(ix.data));
      if (dec?.name !== 'createDecreasePositionMarketRequest') continue;
      if (keys.get(ix.accountKeyIndexes[at('desiredMint')]).toBase58() !== USDC) continue;
      const side = keys.get(ix.accountKeyIndexes[at('collateralCustody')]).toBase58() === USDC_CUSTODY ? 'short' : 'long';
      if (!want[side]) continue;
      want[side] = 0;
      const p = dec.data.params;
      console.log(`${side} close to USDC ${s.signature.slice(0, 16)}… custody ${keys.get(ix.accountKeyIndexes[at('custody')]).toBase58().slice(0, 6)}`);
      console.log('  params', JSON.stringify(Object.fromEntries(Object.entries(p).map(([k, v]) => [k, v?.toString?.() ?? v]))));
      const others = tx.transaction.message.compiledInstructions.map((x) => keys.get(x.programIdIndex).toBase58().slice(0, 8));
      console.log('  instructions:', others.join(', '));
    }
  }
}
