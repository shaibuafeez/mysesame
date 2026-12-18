// The proof page's numbers. Every one is counted from Sesame's own records at the moment the page
// is read, and every bet listed carries the Solana transaction that placed it. Nothing is estimated
// and nothing is filled in: a count of zero is shown as zero.

import 'server-only';
import { usd } from '@/lib/gd/agent';
import { everyAgent } from '@/lib/agent/store';
import { LIMITS_PROGRAM_ID } from '@/lib/agent/limits';

export interface Receipt { at: number; text: string; signature: string; from: 'Sesame' | 'X' | 'AI app' | 'Badge' }
export interface Proof {
  at: number;
  /** People who turned an agent on (its wallet exists on Solana). */
  agents: number;
  /** Bets agents placed, each with a transaction. */
  bets: number;
  /** Dollars in those bets. */
  staked: number;
  /** Bets the limits stopped. */
  refused: number;
  /** Newest first. */
  receipts: Receipt[];
  limitsProgram: string;
}

let memo: { at: number; v: Proof } | null = null;

export async function proof(): Promise<Proof> {
  if (memo && Date.now() - memo.at < 60_000) return memo.v;
  const all = await everyAgent().catch(() => []);
  const receipts: Receipt[] = [];
  let staked = 0;
  let refused = 0;
  for (const r of all) {
    for (const o of r.orders ?? []) {
      if (o.status !== 'placed' || !o.signature) continue;
      staked += o.amount;
      const from = o.via === 'x' ? 'X' : o.via === 'sesame' ? 'Sesame' : o.via === 'badge' ? 'Badge' : 'AI app';
      receipts.push({ at: o.placedAt ?? o.createdAt, text: `${usd(o.amount)} on ${o.pick}, ${o.gameTitle}`, signature: o.signature, from });
    }
    refused += (r.events ?? []).filter((e) => e.kind === 'blocked').length;
  }
  receipts.sort((a, b) => b.at - a.at);
  const v: Proof = {
    at: Date.now(),
    agents: all.filter((r) => r.swig).length,
    bets: receipts.length,
    staked: Math.round(staked * 100) / 100,
    refused,
    receipts: receipts.slice(0, 60),
    limitsProgram: LIMITS_PROGRAM_ID.toBase58(),
  };
  memo = { at: Date.now(), v };
  return v;
}

/** Sesame Limits on mainnet, with real USDC: a scripted run from the deploy wallet (onchain/mainnet-proof.json). */
export const LIMITS_MAINNET: { what: string; result: 'Allowed' | 'Refused'; signature: string }[] = [
  { what: 'Open an allowance: $20 a day, $5 a bet', result: 'Allowed', signature: 'mXeSFx7K1JXe5RLh3aZAgJR6BeZwEDVoHT7NKPN1jDQ1RDkBeNAMkX9HHdoZtjU79Tpe5cUds97BhjmEabAvkvg' },
  { what: 'A $6 stake, over the $5 cap', result: 'Refused', signature: '42sduM8PYG8wRXbihbzB24NhGfUcCz3TvSkKRQFBgtxNbi39FHQMP3BMPbg8bTR43Gm7hdUhRqr7DJVFmKX2AE7c' },
  { what: 'Put $5 in the vault', result: 'Allowed', signature: '2kTpMg5TWG4SFL4w4Ti2ShrudHfMUwdARrs7sBA6t5vKWAJMpg7w4Nn5rtwN6MWZqPFzpqkjMUhtr6fbwyQhMYHJ' },
  { what: 'A $5 stake', result: 'Allowed', signature: '2LifRyQfS62uWmuw9LVp64GpoEqkv563oxpAMyN3G47uuUhoWX4oqBWt2gLoDk5Gg1uXL1eXQuGGDtrJcgBFCQWh' },
  { what: 'The owner cancels', result: 'Allowed', signature: '4up9bPqBpttLmuSmwwAcoTQqurToLJYrVfV8bc9t9WrC15aRibnurLHspd8aufb1ZEK1WKVyFPN9vJrCSGX2W4Z' },
  { what: 'A $1 stake after the cancel', result: 'Refused', signature: '4Ter3RaG8CXsHfme4E2gLMdtcXMv9ZY4Hqqvht5tXYWH7iZuQ9sBFyPNmuTUvMZsqWJNzwXWGecc1FVhG1UXHmYJ' },
];

/** Sesame Limits on devnet: the public transactions from the README. */
export const LIMITS_DEVNET: { what: string; result: 'Allowed' | 'Refused'; signature: string }[] = [
  { what: 'Open an allowance: $20 a day, $5 a bet', result: 'Allowed', signature: '3sDUaCpcfyngVvRTFNUno49LdapdH9sciJXCCDyNmKuFLwWH6afP4XfgKNbmBWoe6GLeVc87reU8iE2FWC3W1Epz' },
  { what: 'A $5 stake', result: 'Allowed', signature: '4vxVu12hVHyZxSbbeVGYSgL2xSFmTUbUtbnjWdbZEnqi4K7RcbbR96eCRtY2iRDWDmXPYiCkhMwptBLpwJSLgeWS' },
  { what: 'A $6 stake, over the $5 cap', result: 'Refused', signature: '4rCKqNsMdHQUZrSffTBtqewKnSnHfvHqXvFn3ucmqEcSZgVwy88K3ngWXNCPDhdkQjEGqiD22fWBoLYgMpWsQb8Q' },
  { what: 'The owner cancels', result: 'Allowed', signature: '4rgYo7tvj1xpvJeDs92uTNDUc9XT2Zps98FMu8UzT2EduFDvy4FVqHtSNyCYdkunJw3iz9URpk3ZF8mQV93E9amQ' },
  { what: 'A $1 stake after the cancel', result: 'Refused', signature: '2R1HWBKzadUQ1NvGedQKRZxjMJsPkfXbovuw1PFWYr6dFBGk7ckxWhf9FQcdTXArMfqzNVpJA6bcJBi7EYt67d3g' },
];
