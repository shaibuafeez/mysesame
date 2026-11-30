'use client';

// What is on offer at each price, drawn under the ticket's amount. Each bar is one price level of
// the side being bought; the ink fill is the part a bet of this size would take, so a bet that walks
// up through several prices shows it before the quote. The venue's quote is still what counts.

import { cents, compact, money, nearBest, useDepth, walk } from '@/lib/gd/client';

export default function Depth({ marketId, isYes, amount }: { marketId: string; isYes: boolean; amount: number }) {
  const { data } = useDepth(marketId);
  if (!data || data.marketId !== marketId) return null;
  const levels = (isYes ? data.yes : data.no).filter((l) => l.price < 0.995);
  if (!levels.length) return null;
  const show = levels.slice(0, 5);
  const maxUsd = Math.max(...show.map((l) => l.price * l.size));
  const w = amount >= 1 ? walk(levels, amount) : null;
  const near = nearBest(levels, 0.02);
  const best = levels[0].price;
  // What the bet takes from each level, in dollars, in order.
  const took = show.reduce<{ left: number; out: number[] }>((acc, l) => {
    const t = Math.max(0, Math.min(l.price * l.size, acc.left));
    return { left: acc.left - t, out: [...acc.out, t] };
  }, { left: amount, out: [] }).out;
  const slips = w?.avg != null && w.avg - best >= 0.01;
  return (
    <div className="gd-depth" aria-label="What is on offer at each price">
      <div className="hd">
        <span className="k">On offer</span>
        <span className="sub">{compact(near)} within 2¢ of {cents(best)}</span>
      </div>
      <div className="lv">
        {show.map((l, i) => {
          const usd = l.price * l.size;
          return (
            <div key={l.price} className={`row${took[i] > 0 ? ' hit' : ''}`}>
              <span className="p d">{cents(l.price)}</span>
              <span className="bar">
                <i style={{ width: `${Math.max(3, (usd / maxUsd) * 100)}%` }} />
                {took[i] > 0 && <b style={{ width: `${Math.max(2, (took[i] / maxUsd) * 100)}%` }} />}
              </span>
              <span className="s">{compact(usd)}</span>
            </div>
          );
        })}
      </div>
      {w && amount >= 5 && (
        <p className={`gd-note${w.short || slips ? ' warn' : ''}`}>
          {w.short ? `Only ${money(w.spent)} is on offer on this side right now, less than your ${money(amount)}.`
            : slips ? `${money(amount)} is more than the best price holds, so it would average about ${cents(w.avg)}. A smaller bet gets ${cents(best)}.`
              : `${money(amount)} fills at ${cents(w.avg)} on this book.`}
        </p>
      )}
    </div>
  );
}
