// The MCP endpoint behind each agent's private link: /api/mcp/<token>. See lib/agent/mcp.ts.

import { NextResponse } from 'next/server';
import { ownerForToken } from '@/lib/agent/store';
import { appFromClient, handle } from '@/lib/agent/mcp';

export const dynamic = 'force-dynamic';
export const preferredRegion = ['lhr1', 'fra1', 'cdg1'];

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
  'Access-Control-Allow-Headers': 'content-type, accept, mcp-protocol-version, mcp-session-id, authorization',
  'Cache-Control': 'no-store',
};

export function OPTIONS() { return new NextResponse(null, { status: 204, headers: CORS }); }

/** No server-to-client stream: answers come back on each POST. */
export function GET() { return new NextResponse(null, { status: 405, headers: { ...CORS, Allow: 'POST' } }); }

export async function POST(req: Request, ctx: { params: Promise<{ token: string }> }) {
  const { token } = await ctx.params;
  const who = await ownerForToken(token);
  if (!who) return NextResponse.json({ jsonrpc: '2.0', id: null, error: { code: -32001, message: 'This Sesame link is not valid any more. Copy a new one in Sesame.' } }, { status: 404, headers: CORS });
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== 'object') return NextResponse.json({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }, { status: 400, headers: CORS });
  const app = appFromClient(req.headers.get('user-agent'));
  const msgs = Array.isArray(body) ? body : [body];
  const out = (await Promise.all(msgs.map((m) => handle(who.owner, m, app)))).filter(Boolean);
  if (!out.length) return new NextResponse(null, { status: 202, headers: CORS });
  return NextResponse.json(Array.isArray(body) ? out : out[0], { headers: CORS });
}
