// Checks our Jupiter Perps address rules against real recent requests on mainnet: finds open and
// close market requests, decodes them with the program's own interface, re-derives every derived
// address from our rules, and prints whether each matches.  node scripts/perps-verify.mjs
import { Connection, PublicKey } from '@solana/web3.js';
import { BorshCoder } from '@coral-xyz/anchor';
import { getAssociatedTokenAddressSync } from '@solana/spl-token';
import { readFileSync } from 'node:fs';
const env = Object.fromEntries(readFileSync('.env.local', 'utf8').split('\n').filter((l) => /^[A-Z_]+=/.test(l)).map((l) => [l.split('=')[0], l.slice(l.indexOf('=') + 1).replace(/^"|"$/g, '')]));
const conn = new Connection(env.NEXT_PUBLIC_SOLANA_RPC_URL || 'https://api.mainnet-beta.solana.com', 'confirmed');
const PROGRAM = new PublicKey('PERPHjGBqRHArX4DySjwM6UJHiR3sWAatqfdBS2qQJu');
const idl = JSON.parse(readFileSync('lib/perps/idl.json', 'utf8'));
const coder = new BorshCoder(idl);
const pda = (seeds) => PublicKey.findProgramAddressSync(seeds, PROGRAM)[0];
const u64 = (n) => { const b = Buffer.alloc(8); b.writeBigUInt64LE(BigInt(n.toString())); return b; };

const sigs = await conn.getSignaturesForAddress(PROGRAM, { limit: 400 });
let seen = { inc: 0, dec: 0 };
for (const s of sigs) {
  if (s.err) continue;
  if (seen.inc >= 2 && seen.dec >= 2) break;
  await new Promise((r) => setTimeout(r, 700));
  const tx = await conn.getTransaction(s.signature, { maxSupportedTransactionVersion: 0 }).catch(() => null);
  if (!tx) continue;
  const keys = tx.transaction.message.getAccountKeys({ accountKeysFromLookups: tx.meta?.loadedAddresses });
  for (const ix of tx.transaction.message.compiledInstructions) {
    if (!keys.get(ix.programIdIndex)?.equals(PROGRAM)) continue;
    const dec = coder.instruction.decode(Buffer.from(ix.data));
    if (!dec || !/^create(Increase|Decrease)PositionMarketRequest$/.test(dec.name)) continue;
    const isInc = dec.name.startsWith('createIncrease');
    if ((isInc && seen.inc >= 2) || (!isInc && seen.dec >= 2)) continue;
    if (isInc && dec.data.params.sizeUsdDelta.toString() === '0') continue; // want a real open, not a top-up
    const def = idl.instructions.find((i) => i.name === dec.name);
    const acc = Object.fromEntries(def.accounts.map((a, i) => [a.name, keys.get(ix.accountKeyIndexes[i])]));
    const p = dec.data.params;
    // side: from params (increase) or from the position account (decrease)
    let side = p.side ? (('long' in p.side) ? 1 : ('short' in p.side) ? 2 : 0) : null;
    if (side == null) {
      const info = await conn.getAccountInfo(acc.position);
      if (info) { const posAcc = coder.accounts.decode('Position', info.data); side = ('long' in posAcc.side) ? 1 : 2; }
    }
    const want = {
      perpetuals: pda([Buffer.from('perpetuals')]),
      eventAuthority: pda([Buffer.from('__event_authority')]),
      position: side ? pda([Buffer.from('position'), acc.owner.toBuffer(), acc.pool.toBuffer(), acc.custody.toBuffer(), acc.collateralCustody.toBuffer(), Buffer.from([side])]) : null,
      positionRequest: pda([Buffer.from('position_request'), acc.position.toBuffer(), u64(p.counter), Buffer.from([isInc ? 1 : 2])]),
    };
    want.positionRequestAta = getAssociatedTokenAddressSync(isInc ? acc.inputMint : acc.desiredMint, acc.positionRequest, true);
    console.log(`\n${dec.name}  ${s.signature.slice(0, 16)}…  side=${side === 1 ? 'long' : side === 2 ? 'short' : '?'}`);
    for (const [k, v] of Object.entries(want)) console.log(`  ${k.padEnd(18)} ${v && acc[k] && v.equals(acc[k]) ? 'MATCH' : 'DIFF '} ${acc[k]?.toBase58().slice(0, 10)}…`);
    console.log(`  referral = ${acc.referral.toBase58()}  (owner? ${acc.referral.equals(acc.owner)}, program? ${acc.referral.equals(PROGRAM)})`);
    console.log(`  params: ${JSON.stringify(Object.fromEntries(Object.entries(p).map(([k, v]) => [k, v?.toString?.() ?? JSON.stringify(v)])))}`);
    console.log(`  input/desired mint: ${(isInc ? acc.inputMint : acc.desiredMint).toBase58().slice(0, 10)}…  custody ${acc.custody.toBase58().slice(0, 6)} collateral ${acc.collateralCustody.toBase58().slice(0, 6)}`);
    if (isInc) seen.inc++; else seen.dec++;
  }
}
console.log('\nseen', seen);
