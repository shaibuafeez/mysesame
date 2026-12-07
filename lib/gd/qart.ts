// Real pictures for questions. World sends one stock picture per category (a green chart for every
// economy question, a ballot box for every election), so a page of questions all look the same.
// Polymarket lists most of the same questions with their own art, and many answers with their own
// picture too (each candidate's face, each company's logo). So each question is looked up once in
// Polymarket's public search, matched by its words, and the art is used only when the match is
// close. The fetch cache is shared by every server instance for a day; nothing waits long for it.

import 'server-only';
import type { Topic } from './types';

export { isStock } from './tidy';

const MONTHS: Record<string, string> = { jan: 'january', feb: 'february', mar: 'march', apr: 'april', jun: 'june', jul: 'july', aug: 'august', sep: 'september', sept: 'september', oct: 'october', nov: 'november', dec: 'december' };
const STOP = new Set(['the', 'of', 'in', 'on', 'a', 'an', 'by', 'end', 'will', 'be', 'who', 'what', 'which', 'how', 'to', 'for', 'at', 'before', 'after', 'is', 'and', 's', 'get', 'has', 'have', 'year', 'top', 'than', 'or', 'many', 'much']);
const isYear = (w: string) => /^(19|20)\d\d$/.test(w);

export const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/&/g, ' and ').replace(/\./g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const words = (s: string) => norm(s.replace(/\([^)]*\)/g, ' ')).split(' ').filter(Boolean).map((w) => MONTHS[w] ?? w).filter((w) => !STOP.has(w));

/** How well a Polymarket title matches World's. Years must agree and at least two real words must
 *  be shared. Read with the rest of its page (`df`: how many of the page's titles use each word),
 *  rare words count for more, so "Highest temperature in Chengdu" never stands in for Las Vegas just
 *  because both say "highest temperature". Read alone, at most one real word may differ either way. */
function score(world: string, pm: string, df?: Map<string, number>): number {
  const a = words(world), b = new Set(words(pm));
  const ya = a.filter(isYear), yb = [...b].filter(isYear);
  if (ya.length && yb.length && !ya.some((y) => b.has(y))) return 0;
  const real = a.filter((w) => !isYear(w));
  const hit = real.filter((w) => b.has(w)).length;
  if (hit < Math.min(2, real.length)) return 0;
  if (df) {
    const wt = (w: string) => 1 / (df.get(w) ?? 1);
    const total = a.reduce((n, w) => n + wt(w), 0);
    return total ? a.filter((w) => b.has(w)).reduce((n, w) => n + wt(w), 0) / total : 0;
  }
  const text = (w: string) => !/^\d+$/.test(w);
  const sa = new Set(a);
  const misses = a.filter((w) => text(w) && !b.has(w)).length + [...b].filter((w) => text(w) && !sa.has(w)).length;
  return misses <= 1 ? a.filter((w) => b.has(w)).length / a.length : 0;
}

interface PmMarket { groupItemTitle?: string; question?: string; image?: string }
interface PmEvent { title?: string; image?: string; markets?: PmMarket[] }
export interface Art { image: string | null; answers: Map<string, string> }

interface Found { at: number; close: PmEvent | null; events: PmEvent[] }
const memo = new Map<string, Found>();
const DAY = 86_400_000;

async function search(q: string): Promise<PmEvent[]> {
  const url = `https://gamma-api.polymarket.com/public-search?q=${encodeURIComponent(q)}&limit_per_type=6&events_status=active`;
  const r = await fetch(url, { next: { revalidate: 86_400 }, signal: AbortSignal.timeout(6_000) });
  if (!r.ok) return [];
  const j = (await r.json()) as { events?: PmEvent[] };
  return Array.isArray(j.events) ? j.events.map((e) => ({ title: e.title, image: e.image, markets: (e.markets ?? []).map((m) => ({ groupItemTitle: m.groupItemTitle, image: m.image })) })) : [];
}

/** Each answer's own picture, when Polymarket has one for an answer of the same name (and it is not
 *  just the question's picture again). Only answers that are names (people, companies, films) get
 *  one; levels and dates do not. Keyed by the normalized answer name. */
function answerArt(events: PmEvent[], labels: string[]): Map<string, string> {
  const out = new Map<string, string>();
  const want = labels.filter((l) => !/\d/.test(l)).map(norm).filter((k) => k.length >= 3);
  if (!want.length) return out;
  for (const e of events) {
    for (const m of e.markets ?? []) {
      const name = norm(m.groupItemTitle ?? '');
      if (name.length < 3 || !m.image || m.image === e.image) continue;
      const nw = name.split(' ');
      for (const k of want) {
        if (out.has(k)) continue;
        // "Gemini (Google)" has Polymarket's "Google"; "J.D. Vance" is "JD Vance".
        const kw = new Set(k.split(' '));
        if (k === name || (name.length >= 4 && nw.every((w) => kw.has(w)))) out.set(k, m.image);
      }
    }
  }
  return out;
}

async function find(t: Topic, df?: Map<string, number>): Promise<Found> {
  const q = t.title.replace(/\([^)]*\)/g, ' ').replace(/[^\p{L}\p{N}$%\s.-]/gu, ' ').replace(/\s+/g, ' ').trim();
  const events = await search(q).catch(() => [] as PmEvent[]);
  const best = events.map((e) => ({ e, s: score(t.title, e.title ?? '', df) })).sort((a, b) => b.s - a.s)[0];
  return { at: Date.now(), close: best && best.s >= (df ? 0.6 : 0.5) ? best.e : null, events };
}

/** The art known for a question, without waiting. Answers are matched by name across every result
 *  (a face is the same face in any question), the close match first. */
export function knownArt(t: Topic, labels: string[]): Art | null {
  const f = memo.get(t.id);
  if (!f) return null;
  const order = f.close ? [f.close, ...f.events.filter((e) => e !== f.close)] : f.events;
  return { image: f.close?.image ?? null, answers: labels.length > 1 ? answerArt(order, labels) : new Map() };
}

/** Look up many questions, a few at a time, giving up waiting after `ms` (the rest finish in the
 *  background and are ready for the next read). */
export async function warmArt(ts: Topic[], ms: number): Promise<void> {
  const todo = ts.filter((t) => { const f = memo.get(t.id); return !f || Date.now() - f.at > DAY; });
  if (!todo.length) return;
  // Word counts across the whole page, when there is a page to compare with.
  let df: Map<string, number> | undefined;
  if (ts.length >= 3) {
    df = new Map();
    for (const t of ts) for (const w of new Set(words(t.title))) df.set(w, (df.get(w) ?? 0) + 1);
  }
  let i = 0;
  const worker = async () => { while (i < todo.length) { const t = todo[i++]; memo.set(t.id, await find(t, df)); } };
  const all = Promise.all(Array.from({ length: Math.min(6, todo.length) }, worker));
  await Promise.race([all, new Promise((r) => setTimeout(r, ms))]);
}
