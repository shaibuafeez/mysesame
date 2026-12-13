import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { cardView } from '@/lib/x/cards';
import '@/components/gd/gd.css';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const v = await cardView((await params).id);
  if (!v) return { title: 'Sesame' };
  const title = `${v.card.pick} to win${v.odds ? ` at ${v.odds}` : ''}`;
  const description = `${v.card.gameTitle}. Comment “yes $5” under the post to bet, inside your own limit.`;
  return { title: `${title} · Sesame`, description, openGraph: { title, description }, twitter: { card: 'summary_large_image', title, description } };
}

// A bet card's own page: what the link in the post opens.
export default async function CardPage({ params }: { params: Promise<{ id: string }> }) {
  const v = await cardView((await params).id);
  if (!v) notFound();
  const { card: c } = v;
  const post = c.tweetId ? `https://x.com/i/status/${c.tweetId}` : null;
  return (
    <div className="gd"><main className="gd-xc">
      <Link href="/gameday" className="gd-xc-brand" aria-label="Sesame">sesame</Link>
      <section className="gd-xc-card">
        <span className="gd-xc-game">{v.league ? `${v.league} · ` : ''}{c.gameTitle}{v.live && <i>Live</i>}</span>
        <h1 className="gd-xc-pick">{c.pick} to win</h1>
        <div className={c.other ? 'gd-xc-sides' : 'gd-xc-sides one'}>
          <div className="yes"><b>Yes</b><span>{v.odds ?? 'No offers'}</span><em>{c.yes} {c.yes === 1 ? 'bet' : 'bets'}</em></div>
          {c.other && <div className="no"><b>No</b><span>{v.otherOdds ?? 'No offers'}</span><em>{c.no} {c.no === 1 ? 'bet' : 'bets'}</em></div>}
        </div>
        <p className="gd-xc-how">Comment <b>yes $5</b> under the post{c.other ? <> to back {c.pick}, or <b>no $5</b> to back {c.other}</> : null}.</p>
        {post && <a className="gd-xc-cta" href={post}>Open the post on X</a>}
        <Link className={post ? 'gd-xc-alt' : 'gd-xc-cta'} href={`/gameday/${encodeURIComponent(c.gameId)}`}>See the game in Sesame</Link>
      </section>
      <p className="gd-xc-foot">{c.practice ? 'This is a practice card. Bets use practice money, not real money, and nothing can be won or lost.' : 'Bets come from your own agent, inside your daily limit. Link X in Sesame first.'} 18+ only. Not available in the US, South Korea and a few other countries. Bet only what you can afford to lose.</p>
    </main></div>
  );
}
