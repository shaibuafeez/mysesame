import Link from 'next/link';
import { SesameLogo } from './Mark';

/** "Nothing here", in the app's own style, with the two ways back: live games and practice mode.
 *  `bare` is for addresses outside /gameday, which render without the app's header. */
export function NotFoundView({ bare = false }: { bare?: boolean }) {
  const body = (
    <main className={`gd-main gd-nf${bare ? ' bare' : ''}`}>
      {bare && <Link href="/gameday" className="gd-brand" aria-label="Sesame, the board"><SesameLogo size={32} /></Link>}
      <div className="c">
        <div className="m">
          <span className="k">404</span>
          <h1 className="d">Nothing here.</h1>
          <p>This page has moved, ended or never existed.</p>
        </div>
        <div className="b">
          <Link href="/gameday/live" className="gd-pill ink">See live games</Link>
          <Link href="/gameday?demo=1" className="gd-pill glass">Try practice mode</Link>
        </div>
      </div>
    </main>
  );
  return bare ? <div className="gd gd-nf-page">{body}</div> : body;
}
