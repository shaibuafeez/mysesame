import { NextResponse, type NextRequest } from 'next/server';

// One origin per domain: www.<domain> redirects to <domain>.
//
// Google sign-in returns to the page's own origin, and Google only accepts origins registered on
// the OAuth client. The bare domains are registered; the www ones were not, so sign-in from a www
// address died on "Access blocked: This app's request is invalid". A wallet session is also
// stored per origin, so the same person on www and bare looked like two different users.
// Pages under /gameday that are real, besides games. A game's address is its venue id: World's
// start "WX" and Jupiter's start "POLY-". Anything else under /gameday is not a page, and gets a
// true 404 here (a page that streams cannot change its status once it has started).
const GAMEDAY_PAGES = new Set(['agent', 'book', 'c', 'leaders', 'live', 'people', 'preview-money', 'privacy', 'proof', 'q', 'room', 'terms', 'trade']);
const isGameId = (s: string) => /^(WX[A-Z0-9]|POLY-\d)[A-Za-z0-9_-]{2,100}$/.test(s);

export function proxy(req: NextRequest) {
  const host = req.headers.get('host') ?? '';
  if (!host.startsWith('www.')) {
    // /demo is the practice-mode link we give out: real games and odds, pretend money, no sign-in.
    if (/^\/demo\/?$/.test(req.nextUrl.pathname)) return NextResponse.redirect(new URL('/gameday?demo=1', req.url), 307);
    const seg = req.nextUrl.pathname.match(/^\/gameday\/([^/]+)\/?$/)?.[1];
    if (seg && !GAMEDAY_PAGES.has(seg) && !isGameId(decodeURIComponent(seg))) return NextResponse.rewrite(new URL('/gameday/not-found-page', req.url), { status: 404 });
    return NextResponse.next();
  }
  const url = req.nextUrl.clone();
  url.host = host.slice(4);
  url.port = '';
  url.protocol = 'https:';
  return NextResponse.redirect(url, 308);
}

export const config = {
  // Pages only; API routes and static assets are served wherever they are asked for.
  matcher: ['/((?!api/|_next/|.*\\.[a-zA-Z0-9]+$).*)'],
};
