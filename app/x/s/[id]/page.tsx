import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { slipView } from '@/lib/x/cards';
import '@/components/gd/gd.css';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const v = await slipView((await params).id);
  if (!v) return { title: 'Sesame' };
  const s = v.slip;
  const title = `${s.handle ? `@${s.handle}` : 'A bet'}: $${s.amount} on ${s.pick}`;
  const description = s.practice ? `${s.gameTitle}. A practice bet from X. No real money.` : `${s.gameTitle}. Set from X, inside a $${s.daily} a day limit.`;
  return { title: `${title} · Sesame`, description, openGraph: { title, description }, twitter: { card: 'summary_large_image', title, description } };
}

// A slip's own page: what the link in Sesame's reply opens.
export default async function SlipPage({ params }: { params: Promise<{ id: string }> }) {
  const v = await slipView((await params).id);
  if (!v) notFound();
  const s = v.slip;
  return (
    <div className="gd"><main className="gd-xc">
      <Link href="/gameday" className="gd-xc-brand" aria-label="Sesame">sesame</Link>
      <section className="gd-xc-card">
        <span className="gd-xc-game">{v.league ? `${v.league} · ` : ''}{s.gameTitle}{v.live && <i>Live</i>}</span>
        <h1 className="gd-xc-pick">${s.amount} on {s.pick}</h1>
        <p className="gd-xc-how">{s.practice ? <>A practice bet at odds of <b>{s.odds}</b>.{v.pays ? <> It would pay back <b>{v.pays}</b> of practice money if they win.</> : null}</> : s.behind ? 'Placed once, if they go behind.' : <>Waits for odds of <b>{s.odds}</b> or better.{v.pays ? <> That would pay back <b>{v.pays}</b> if they win.</> : null}</>}</p>
        <Link className="gd-xc-cta" href={`/gameday/${encodeURIComponent(s.gameId)}`}>See the game in Sesame</Link>
        {s.practice ? <Link className="gd-xc-alt" href="/gameday/agent">Link X to see your practice money</Link> : <Link className="gd-xc-alt" href="/gameday/agent">See your bets</Link>}
      </section>
      <p className="gd-xc-foot">{s.practice ? `A practice bet from X${s.handle ? ` by @${s.handle}` : ''}. Practice money is not real money and nothing can be won or lost.` : `Set from X by ${s.handle ? `@${s.handle}` : 'its owner'}, inside their own daily limit.`} 18+ only. Not available in the US, South Korea and a few other countries. Bet only what you can afford to lose.</p>
    </main></div>
  );
}
