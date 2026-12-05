// How Sesame writes odds, money, times and names: the same rules as the website (lib/gd/client.ts
// and components/gd/parts.tsx), so a game reads identically on the phone and on the web.

import type { Game, Mkt, Position, Score, Team } from '../../lib/gd/types';

export const money = (n: number | null | undefined, dp = 2) => (n == null ? '-' : `${n < 0 ? '−' : ''}$${Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: dp, maximumFractionDigits: dp })}`);
export const signed = (n: number | null | undefined) => (n == null ? '-' : `${n > 0 ? '+' : n < 0 ? '−' : ''}$${Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
// Odds, the way sportsbooks write them (a 62¢ price is 1.61): the website's own formatter.
export { oddsText as odds } from '../../lib/gd/odds';
import { oddsText } from '../../lib/gd/odds';
/** What cashing out pays right now, at the best offer (fees come off in the quote). */
export const cashOutUsd = (p: Pick<Position, 'contracts' | 'sellPrice'>) => (p.sellPrice != null && p.contracts > 0 ? p.contracts * p.sellPrice : null);
/** A held bet in a sportsbook's words: "Staked $10.00 at 2.44 · returns $24.39 if right". */
export const betLine = (p: Pick<Position, 'costUsd' | 'avgPrice' | 'payoutUsd'>) =>
  `Staked ${money(p.costUsd)}${p.avgPrice ? ` at ${oddsText(p.avgPrice)}` : ''} · returns ${money(p.payoutUsd)} if right`;
export const pct = (x: number | null | undefined) => (x == null ? '-' : x < 0.01 ? '<1%' : x > 0.99 ? '>99%' : `${Math.round(x * 100)}%`);

export function compact(n: number): string {
  const a = Math.abs(n), sgn = n < 0 ? '−' : '';
  if (a >= 1e9) return `${sgn}$${(a / 1e9).toFixed(a >= 1e10 ? 0 : 1)}B`;
  if (a >= 1e6) return `${sgn}$${(a / 1e6).toFixed(a >= 1e7 ? 0 : 1)}M`;
  if (a >= 1e3) return `${sgn}$${(a / 1e3).toFixed(a >= 1e4 ? 0 : 1)}k`;
  return `${sgn}$${a.toFixed(a >= 100 ? 0 : 2)}`;
}
export const signedCompact = (n: number) => `${n > 0 ? '+' : ''}${compact(n)}`;
/** A count of coins or shares, short: 33k, 1.2M, 31.70. No dollar sign. */
export const units = (n: number) => compact(n).replace('$', '');
export const tone = (n: number) => (n > 0.004 ? 'up' : n < -0.004 ? 'dn' : '') as 'up' | 'dn' | '';

export function kickoff(unix: number | null, now: number): string {
  if (!unix) return '';
  const d = new Date(unix * 1000);
  const t = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  const day = new Date(now); day.setHours(0, 0, 0, 0);
  const diff = Math.floor((d.getTime() - day.getTime()) / 86400_000);
  if (diff === 0) return t;
  if (diff === 1) return `Tomorrow ${t}`;
  return `${d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })} ${t}`;
}

export function countdown(unix: number | null, now: number): string {
  if (!unix) return '';
  const m = Math.round((unix * 1000 - now) / 60000);
  if (m <= 0) return 'starting';
  if (m < 60) return `in ${m}m`;
  const h = Math.floor(m / 60), r = m % 60;
  return h >= 24 ? '' : `in ${h}h${r ? ` ${r}m` : ''}`;
}

export function periodLabel(s: Score): string {
  const p = (s.period || '').toUpperCase();
  if (s.ended || p === 'FT' || /final/i.test(s.status || '')) return 'Final';
  if (p === 'HT') return 'Half-time';
  if (p === 'SUS' || /suspend/i.test(s.status || '')) return 'Suspended';
  if (/^S\d$/.test(p)) return `Set ${p.slice(1)}`;
  if (/^Q\d$/.test(p)) return `Q${p.slice(1)}${s.elapsed ? ` ${s.elapsed}` : ''}`;
  if (/^P\d$/.test(p)) return `Period ${p.slice(1)}${s.elapsed ? ` ${s.elapsed}` : ''}`;
  if (/^[12]H$/.test(p)) return s.elapsed ? `${s.elapsed}'` : p === '1H' ? 'First half' : 'Second half';
  if (/OT/.test(p)) return s.period!.replace(/^End /, 'End of ');
  return [s.period, s.elapsed].filter(Boolean).join(' ') || 'Live';
}

export function statusOf(g: Game, s: Score | undefined | null, now: number): { live: boolean; text: string } {
  if (s?.ended) return { live: false, text: 'Final' };
  if (s && (s.live || g.live)) return { live: true, text: periodLabel(s) };
  if (g.live) return { live: true, text: 'Live' };
  return { live: false, text: kickoff(g.beginAt, now) };
}

export const leadOf = (s?: Score | null): [boolean, boolean] => {
  if (!s?.left || !s?.right || /\s/.test(s.left)) return [false, false];
  return [Number(s.left) > Number(s.right), Number(s.right) > Number(s.left)];
};

export const shortName = (n: string) => n.replace(/\s+(FC|SC|AFC|EC|CF|CD|AC)$/i, '').replace(/^(FC|AA|CSD|CD|SC)\s+/i, '');
export function sideName(t: Team, sport: string): string {
  if (sport === 'Tennis' && !t.name.includes('/') && /\s/.test(t.name)) return t.name.trim().split(/\s+/).pop()!;
  return shortName(t.name);
}
export const gameName = (title: string) => title.replace(/^[^:]{2,40}:\s+/, '').replace(/\s*\(BO\d+\)(\s+-\s+.*)?$/i, '').replace(/\s*\([^)]*\)\s*$/, '').replace(/\s+vs\.?\s+/i, ' v ');

export function kindOf(url: string | null): 'tile' | 'crest' | 'flag' | 'mono' {
  if (!url) return 'mono';
  if (/country-flags/i.test(url)) return 'flag';
  if (/Team(\+|%20| )Logos/i.test(url)) return 'tile';
  return 'crest';
}

/** The winner markets as left, draw, right, each with its chance (null when nobody is offering). */
export function sides(g: Game): { m: Mkt; pct: number | null; name: string; draw: boolean }[] {
  return g.winner.map((m) => {
    const p = m.price.buyYes;
    const ok = p != null && p > 0.005 && p < 0.995;
    const draw = /^draw$/i.test(m.title);
    return { m, pct: ok ? Math.round(p! * 100) : null, draw, name: draw ? 'Draw' : m.title };
  });
}

export function sideLabel(p: Pick<Position, 'isYes' | 'marketTitle'>): string {
  const t = p.marketTitle || 'This market';
  if (/^draw$/i.test(t)) return p.isYes ? 'Draw' : 'No draw';
  return p.isYes ? t : `Not ${t}`;
}

export const shortAddr = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;

export function closes(iso: string | null, now: number): string {
  if (!iso) return 'Open until it settles';
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return 'Open until it settles';
  const d = Math.round((t - now) / 86_400_000);
  if (d < 1) return 'Closes today';
  if (d < 14) return `Closes in ${d} day${d === 1 ? '' : 's'}`;
  return `Closes ${new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: new Date(t).getFullYear() === new Date(now).getFullYear() ? undefined : 'numeric' })}`;
}

export function marketName(m: Mkt): string {
  const n = m.yesLabel && !/^yes$/i.test(m.yesLabel) ? m.yesLabel : m.title;
  return n.replace(/^O\s+(?=\d)/, 'Over ').replace(/^U\s+(?=\d)/, 'Under ');
}

const TYPE: Record<string, string> = {
  moneyline: 'Winner', spreads: 'Spread', totals: 'Total', both_teams_to_score: 'Both teams score',
  soccer_halftime_result: 'Half-time result', soccer_second_half_result: 'Second-half result', soccer_first_to_score: 'First to score',
  soccer_team_totals: 'Team totals', first_half_totals: 'First-half total', both_teams_to_score_first_half: 'Both score, first half',
  soccer_first_half_team_totals: 'First-half team totals', total_corners: 'Corners', soccer_exact_score: 'Exact score',
  tennis_set_totals: 'Sets', tennis_set_winner: 'Set winner', tennis_completed_match: 'Match completed',
};
const ORDER = ['moneyline', 'spreads', 'totals', 'both_teams_to_score', 'soccer_halftime_result', 'soccer_first_to_score', 'soccer_team_totals', 'first_half_totals', 'total_corners', 'tennis_set_winner', 'tennis_set_totals', 'soccer_exact_score'];
export const typeLabel = (t: string | null) => (t ? TYPE[t] ?? t.replace(/^(soccer|tennis)_/, '').replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase()) : 'Other');
export const typeRank = (t: string | null) => { const i = ORDER.indexOf(t ?? ''); return i < 0 ? 99 : i; };
