import { RPC_URL, USDC_MINT } from '@/lib/sol/config';

// World pays winning bets in CASH, its settlement dollar; it counts as money to bet with.
const CASH_MINT = 'CASHx9KJUStyftLFWGvEVf59SGeG9sh5FfcnZMVPCASH';
import { fail, isAddress, ok } from '../_shared';
import { VenueError } from '@/lib/gd/venue';

// An account's dollars (USDC, and CASH from World payouts) and SOL, read server side. Browsers calling Solana's public RPC
// directly get rate limited (403), and every open tab polling it would make that worse; here
// each address is read at most once every 8 seconds, whoever asks.
export const dynamic = 'force-dynamic';

type Body = { usdc: number; cash: number; sol: number };
const cache = new Map<string, { at: number; body: Body }>();
type TokenRows = { value: { account: { data: { parsed: { info: { tokenAmount: { uiAmount: number | null } } } } } }[] };
const sum = (t: TokenRows) => t.value.reduce((s, a) => s + (a.account.data.parsed.info.tokenAmount.uiAmount ?? 0), 0);

async function rpc<T>(method: string, params: unknown[]): Promise<T> {
  const r = await fetch(RPC_URL, { method: 'POST', headers: { 'content-type': 'application/json' }, cache: 'no-store', signal: AbortSignal.timeout(8000), body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) });
  const j = await r.json();
  if (j?.error) throw new Error(j.error.message ?? 'rpc error');
  return j.result as T;
}

export async function GET(req: Request) {
  const owner = new URL(req.url).searchParams.get('owner');
  if (!isAddress(owner)) return fail(new VenueError('Unknown account.', 'bad_owner', 400));
  const hit = cache.get(owner);
  if (hit && Date.now() - hit.at < 8_000) return ok(hit.body);
  try {
    const [lamports, usdc, cash] = await Promise.all([
      rpc<{ value: number }>('getBalance', [owner, { commitment: 'confirmed' }]),
      rpc<TokenRows>('getTokenAccountsByOwner', [owner, { mint: USDC_MINT }, { encoding: 'jsonParsed', commitment: 'confirmed' }]),
      rpc<TokenRows>('getTokenAccountsByOwner', [owner, { mint: CASH_MINT }, { encoding: 'jsonParsed', commitment: 'confirmed' }]).catch(() => ({ value: [] }) as TokenRows),
    ]);
    const body: Body = { usdc: sum(usdc), cash: sum(cash), sol: lamports.value / 1e9 };
    cache.set(owner, { at: Date.now(), body });
    if (cache.size > 5000) cache.clear();
    return ok(body);
  } catch {
    return fail(new VenueError('Could not read the balance right now.', 'rpc', 502));
  }
}
