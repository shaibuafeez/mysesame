import { NextResponse, type NextRequest } from 'next/server';

// One origin per domain: www.<domain> redirects to <domain>.
//
// Google sign-in returns to the page's own origin, and Google only accepts origins registered on
// the OAuth client. The bare domains are registered; the www ones were not, so sign-in from a www
// address died on "Access blocked: This app's request is invalid". A wallet session is also
// stored per origin, so the same person on www and bare looked like two different users.
export function proxy(req: NextRequest) {
  const host = req.headers.get('host') ?? '';
  if (!host.startsWith('www.')) return NextResponse.next();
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
