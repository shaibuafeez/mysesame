import { NextResponse } from 'next/server';
import { isAddress, noStore } from '../_shared';
import { JUP_SWAP, USDC_MINT } from '@/lib/sol/config';

// Network-fee upkeep for signed-in accounts: swaps a little USDC into SOL (or extra SOL back into
// USDC) through Jupiter's Swap API, so a person never has to buy SOL themselves. Only those two
// pairs, only small amounts: this is not a general swap proxy. The person's own account signs.
export const preferredRegion = ['lhr1', 'fra1', 'cdg1'];
export const dynamic = 'force-dynamic';

const SOL_MINT = 'So11111111111111111111111111111111111111112';
const MAX_USDC = 15_000_000; // $15 in USDC base units
const MAX_LAMPORTS = 300_000_000; // 0.3 SOL

const err = (error: string, status = 400) => NextResponse.json({ error }, { status, headers: noStore });

function headers(json = false): Record<string, string> {
  const h: Record<string, string> = {};
  if (json) h['content-type'] = 'application/json';
  if (process.env.JUPITER_API_KEY) h['x-api-key'] = process.env.JUPITER_API_KEY;
  return h;
}

export async function POST(req: Request) {
  const b = await req.json().catch(() => null);
  if (!b || typeof b !== 'object') return err('Bad request.');

  if (b.action === 'order') {
    const { taker, direction } = b;
    const amount = Math.floor(Number(b.amount));
    if (!isAddress(taker)) return err('Bad account.');
    if (direction !== 'toSol' && direction !== 'toUsdc') return err('Bad direction.');
    const [inputMint, outputMint, cap] = direction === 'toSol' ? [USDC_MINT, SOL_MINT, MAX_USDC] : [SOL_MINT, USDC_MINT, MAX_LAMPORTS];
    if (!Number.isFinite(amount) || amount <= 0 || amount > cap) return err('Amount out of range.');
    const q = new URLSearchParams({ inputMint, outputMint, amount: String(amount), taker });
    try {
      const r = await fetch(`${JUP_SWAP}/order?${q}`, { headers: headers(), cache: 'no-store', signal: AbortSignal.timeout(12_000) });
      const j = await r.json().catch(() => null);
      if (!r.ok || !j) return err(j?.error ?? `Swap service answered ${r.status}`, r.status === 429 ? 429 : 502);
      return NextResponse.json({
        transaction: j.transaction ?? null, requestId: j.requestId ?? null, lastValidBlockHeight: j.lastValidBlockHeight ?? null,
        gasless: !!j.gasless, outAmount: j.outAmount ?? null, errorCode: j.errorCode ?? null, errorMessage: j.errorMessage ?? null,
      }, { headers: noStore });
    } catch { return err('Swap service unreachable.', 502); }
  }

  if (b.action === 'execute') {
    const { signedTransaction, requestId, lastValidBlockHeight } = b;
    if (typeof signedTransaction !== 'string' || signedTransaction.length > 4000 || typeof requestId !== 'string' || requestId.length > 200) return err('Bad request.');
    try {
      const r = await fetch(`${JUP_SWAP}/execute`, {
        method: 'POST', headers: headers(true), cache: 'no-store', signal: AbortSignal.timeout(30_000),
        body: JSON.stringify({ signedTransaction, requestId, ...(typeof lastValidBlockHeight === 'string' ? { lastValidBlockHeight } : {}) }),
      });
      const j = await r.json().catch(() => null);
      return NextResponse.json({ status: j?.status ?? 'Failed', signature: j?.signature ?? null, error: j?.error ?? null, code: j?.code ?? null }, { status: r.ok ? 200 : 502, headers: noStore });
    } catch { return err('Swap service unreachable.', 502); }
  }

  return err('Unknown action.');
}
