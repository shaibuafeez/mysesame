import { RPC_URL, USDC_MINT } from '@/lib/sol/config';
import { fail, isAddress, ok } from '../_shared';
import { VenueError } from '@/lib/gd/venue';

// An account's dollars (USDC) and SOL, read server side. Browsers calling Solana's public RPC
// directly get rate limited (403), and every open tab polling it would make that worse; here
// each address is read at most once every 8 seconds, whoever asks.
export const dynamic = 'force-dynamic';

const cache = new Map<string, { at: number; body: { usdc: number; sol: number } }>();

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
    const [lamports, tokens] = await Promise.all([
      rpc<{ value: number }>('getBalance', [owner, { commitment: 'confirmed' }]),
      rpc<{ value: { account: { data: { parsed: { info: { tokenAmount: { uiAmount: number | null } } } } } }[] }>(
        'getTokenAccountsByOwner', [owner, { mint: USDC_MINT }, { encoding: 'jsonParsed', commitment: 'confirmed' }]),
    ]);
    const body = { usdc: tokens.value.reduce((s, a) => s + (a.account.data.parsed.info.tokenAmount.uiAmount ?? 0), 0), sol: lamports.value / 1e9 };
    cache.set(owner, { at: Date.now(), body });
    if (cache.size > 5000) cache.clear();
    return ok(body);
  } catch {
    return fail(new VenueError('Could not read the balance right now.', 'rpc', 502));
  }
}
