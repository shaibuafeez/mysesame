// Sesame live rooms on Cloudflare: the room server for people going live on a game (src/live.ts).

import { handleLive, type LiveEnv } from './live';
export { Live, Lobby } from './live';

// The live site, its preview deployments, and local development.
const ORIGINS = [/^https:\/\/(www\.)?mysesame\.app$/, /^https:\/\/sesame-[a-z0-9-]+\.vercel\.app$/, /^http:\/\/localhost:\d+$/, /^http:\/\/127\.0\.0\.1:\d+$/];

function cors(origin: string | null): Record<string, string> {
  const ok = origin && ORIGINS.some((r) => r.test(origin));
  return {
    'access-control-allow-origin': ok ? origin! : 'https://mysesame.app',
    'access-control-allow-methods': 'GET,POST,OPTIONS',
    'access-control-allow-headers': 'content-type',
    'vary': 'origin',
  };
}

export default {
  async fetch(req: Request, env: LiveEnv): Promise<Response> {
    const h = cors(req.headers.get('origin'));
    if (req.method === 'OPTIONS') return new Response(null, { headers: h });
    const url = new URL(req.url);
    if (url.pathname.startsWith('/l/')) return handleLive(req, env, h);
    return new Response('not found', { status: 404, headers: h });
  },
};
