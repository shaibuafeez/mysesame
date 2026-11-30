// Finds a real "long paid in USDC" open request on Jupiter Perps and prints its swap minimum.
import { Connection, PublicKey } from '@solana/web3.js';
import { BorshCoder } from '@coral-xyz/anchor';
import { readFileSync } from 'node:fs';
const env = Object.fromEntries(readFileSync('.env.local', 'utf8').split('\n').filter((l) => /^[A-Z_]+=/.test(l)).map((l) => [l.split('=')[0], l.slice(l.indexOf('=') + 1).replace(/^"|"$/g, '')]));
const conn = new Connection(env.NEXT_PUBLIC_SOLANA_RPC_URL || 'https://api.mainnet-beta.solana.com', 'confirmed');
const PROGRAM = new PublicKey('PERPHjGBqRHArX4DySjwM6UJHiR3sWAatqfdBS2qQJu');
const USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const idl = JSON.parse(readFileSync('lib/perps/idl.json', 'utf8'));
const coder = new BorshCoder(idl);
const def = idl.instructions.find((i) => i.name === 'createIncreasePositionMarketRequest');
const iMint = def.accounts.findIndex((a) => a.name === 'inputMint');
const iCust = def.accounts.findIndex((a) => a.name === 'custody');
let before; let found = 0;
for (let page = 0; page < 6 && found < 2; page++) {
  const sigs = await conn.getSignaturesForAddress(PROGRAM, { limit: 300, before });
  before = sigs.at(-1)?.signature;
  for (const s of sigs) {
    if (s.err || found >= 2) continue;
    await new Promise((r) => setTimeout(r, 600));
    const tx = await conn.getTransaction(s.signature, { maxSupportedTransactionVersion: 0 }).catch(() => null);
    if (!tx) continue;
    const keys = tx.transaction.message.getAccountKeys({ accountKeysFromLookups: tx.meta?.loadedAddresses });
    for (const ix of tx.transaction.message.compiledInstructions) {
      if (!keys.get(ix.programIdIndex)?.equals(PROGRAM)) continue;
      const dec = coder.instruction.decode(Buffer.from(ix.data));
      if (dec?.name !== 'createIncreasePositionMarketRequest' || !('long' in dec.data.params.side)) continue;
      if (keys.get(ix.accountKeyIndexes[iMint]).toBase58() !== USDC) continue;
      const p = dec.data.params;
      console.log('long paid in USDC:', s.signature.slice(0, 16) + '…', 'custody', keys.get(ix.accountKeyIndexes[iCust]).toBase58().slice(0, 6),
        '| size $' + (Number(p.sizeUsdDelta) / 1e6).toFixed(2), '| USDC in ' + (Number(p.collateralTokenDelta) / 1e6).toFixed(2),
        '| priceSlippage $' + (Number(p.priceSlippage) / 1e6).toFixed(4), '| jupiterMinimumOut', p.jupiterMinimumOut?.toString() ?? 'null');
      found++;
    }
  }
}
if (!found) console.log('none found in recent pages');
