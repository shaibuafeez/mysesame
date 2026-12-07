// Real team badges for every venue. World's own pictures are placeholders (a ball on the team's
// colour), and the big US leagues arrive as abbreviation tiles ("ORL" on blue) from Jupiter and
// Polymarket alike. So:
//   - NBA, NFL and NHL: ESPN's public logo server, keyed by ESPN's own team codes, matched by nickname.
//   - Everything else: Polymarket's public team list for the league, read at most once a day (the
//     fetch cache is shared by every server instance), matched by name.
// A team with no match keeps whatever its venue sent. Nothing here ever holds a screen up for long.

import 'server-only';

export const ESPN: Record<string, Record<string, string>> = {
  nba: {
    hawks: 'atl', celtics: 'bos', nets: 'bkn', hornets: 'cha', bulls: 'chi', cavaliers: 'cle', mavericks: 'dal', nuggets: 'den', pistons: 'det', warriors: 'gs',
    rockets: 'hou', pacers: 'ind', clippers: 'lac', lakers: 'lal', grizzlies: 'mem', heat: 'mia', bucks: 'mil', timberwolves: 'min', pelicans: 'no', knicks: 'ny',
    thunder: 'okc', magic: 'orl', '76ers': 'phi', suns: 'phx', 'trail blazers': 'por', blazers: 'por', kings: 'sac', spurs: 'sa', raptors: 'tor', jazz: 'utah', wizards: 'wsh',
  },
  nfl: {
    cardinals: 'ari', falcons: 'atl', ravens: 'bal', bills: 'buf', panthers: 'car', bears: 'chi', bengals: 'cin', browns: 'cle', cowboys: 'dal', broncos: 'den',
    lions: 'det', packers: 'gb', texans: 'hou', colts: 'ind', jaguars: 'jax', chiefs: 'kc', raiders: 'lv', chargers: 'lac', rams: 'lar', dolphins: 'mia',
    vikings: 'min', patriots: 'ne', saints: 'no', giants: 'nyg', jets: 'nyj', eagles: 'phi', steelers: 'pit', '49ers': 'sf', seahawks: 'sea', buccaneers: 'tb', titans: 'ten', commanders: 'wsh',
  },
  nhl: {
    ducks: 'ana', bruins: 'bos', sabres: 'buf', flames: 'cgy', hurricanes: 'car', blackhawks: 'chi', avalanche: 'col', 'blue jackets': 'cbj', stars: 'dal', 'red wings': 'det',
    oilers: 'edm', panthers: 'fla', kings: 'la', wild: 'min', canadiens: 'mtl', predators: 'nsh', devils: 'nj', islanders: 'nyi', rangers: 'nyr', senators: 'ott',
    flyers: 'phi', penguins: 'pit', sharks: 'sj', kraken: 'sea', blues: 'stl', lightning: 'tb', 'maple leafs': 'tor', mammoth: 'utah', 'hockey club': 'utah', canucks: 'van', 'golden knights': 'vgk', capitals: 'wsh', jets: 'wpg',
  },
};

export const isTile = (u: string | null) => !u || /Team(\+|%20| )Logos/i.test(u);

export function espnLogo(league: string, name: string): string | null {
  const m = ESPN[league.toLowerCase()];
  if (!m) return null;
  const n = name.toLowerCase().trim();
  const key = Object.keys(m).sort((a, b) => b.length - a.length).find((k) => n === k || n.endsWith(` ${k}`));
  return key ? `https://a.espncdn.com/combiner/i?img=/i/teamlogos/${league.toLowerCase()}/500/${m[key]}.png&h=128&w=128` : null;
}

/** World's league codes, as Polymarket's team list names them. */
const PM: Record<string, string> = {
  ucl: 'ucl', uel: 'uel', lig: 'lal', epl: 'epl', seriea: 'sea', bundesliga: 'bun', ligue1: 'fl1', mls: 'mls',
  ncaambb: 'cbb', ncaafb: 'cfb', wnba: 'wnba', mlb: 'mlb',
};
/** Where World says a club's name in English and Polymarket in the club's own language. */
const SAME: Record<string, string> = {
  'bayern munich': 'bayern munchen', 'slavia prague': 'slavia praha', 'bodoe glimt': 'bodo glimt', 'bodo glimt': 'bodo glimt',
  'inter milan': 'inter', 'aek athens': 'aek', lens: 'racing club de lens', 'athletic bilbao': 'athletic club', 'sporting lisbon': 'sporting cp', 'red star belgrade': 'crvena zvezda', 'cologne': 'koln', 'fc cologne': 'koln',
};

const clean = (s: string) => s.toLowerCase().replace(/ø/g, 'o').replace(/æ/g, 'ae').replace(/ß/g, 'ss').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
/** Without the club-type words ("FC", "CF", "SSC"...), so "Venezia FC" and "Venezia" meet. */
const core = (s: string) => clean(s).replace(/\b(fc|cf|afc|sc|ac|ssc|as|ss|us|rc|cd|ud|sd|rcd|fk|sk|bk|kv|if|sv|vfb|vfl|tsg|club|calcio|de|futbol)\b/g, ' ').replace(/\s+/g, ' ').trim();

export interface Crest { logo: string; color: string | null }
const DAY = 86_400_000;
const lists = new Map<string, { at: number; idx: Map<string, Crest> }>();
const loading = new Map<string, Promise<void>>();
const found = new Map<string, Crest | null>();

function load(pm: string): Promise<void> {
  const cur = lists.get(pm);
  if (cur && Date.now() - cur.at < DAY) return Promise.resolve();
  const busy = loading.get(pm);
  if (busy) return busy;
  const p = (async () => {
    const pages = await Promise.all(Array.from({ length: 16 }, (_, i) =>
      fetch(`https://gamma-api.polymarket.com/teams?league=${pm}&limit=100&offset=${i * 100}`, { signal: AbortSignal.timeout(8000), next: { revalidate: 86_400 } })
        .then((r) => (r.ok ? r.json() : [])).catch(() => [])));
    const idx = new Map<string, Crest>();
    for (const t of (pages as unknown[]).flat() as { name?: string; alias?: string; logo?: string; color?: string }[]) {
      if (!t?.logo || !t?.name) continue;
      const c: Crest = { logo: String(t.logo), color: /^#[0-9a-f]{6}$/i.test(t.color ?? '') ? t.color! : null };
      for (const k of [t.name, t.alias, t.alias ? `${t.alias} ${t.name}` : null]) {
        if (!k) continue;
        for (const kk of [clean(k), core(k)]) if (kk && !idx.has(kk)) idx.set(kk, c);
      }
    }
    if (idx.size) {
      lists.set(pm, { at: Date.now(), idx });
      for (const k of found.keys()) if (k.startsWith(`${pm}|`)) found.delete(k);
    }
  })().finally(() => loading.delete(pm));
  loading.set(pm, p);
  return p;
}

/** Words that make a different school, not a nickname: "Illinois State", "Cornell College", "Alabama A&M". */
const OTHER = new Set(['state', 'st', 'tech', 'college', 'wesleyan', 'christian', 'baptist', 'southern', 'northern', 'eastern', 'western', 'central', 'am',
  'poly', 'pacific', 'lutheran', 'methodist', 'international', 'upstate', 'valley', 'duluth', 'morris', 'crookston', 'mankato', 'springfield', 'tyler', 'pembroke', 'huntsville', 'a']);

/** A school on its own ("Denver") against a school and nickname ("Denver Pioneers"): one more word
 *  wins; two more words only when just one team fits, so "Kansas" never becomes "Kansas State". */
function byNickname(idx: Map<string, Crest>, c: string): Crest | null {
  if (c.length < 3) return null;
  const words = c.split(' ').length;
  const two: Crest[] = [];
  for (const [k, v] of idx) {
    if (!k.startsWith(`${c} `)) continue;
    const rest = k.split(' ').slice(words);
    if (OTHER.has(rest[0])) continue;
    if (rest.length === 1) return v;
    if (rest.length === 2 && !two.includes(v)) two.push(v);
  }
  return two.length === 1 ? two[0] : null;
}

/** The real badge for a team, if one is known: ESPN for the US leagues, Polymarket for the rest. */
export function crestFor(league: string, name: string): Crest | null {
  const l = league.toLowerCase();
  const espn = espnLogo(l, name);
  if (espn) return { logo: espn, color: null };
  const pm = PM[l];
  if (!pm) return null;
  const list = lists.get(pm);
  if (!list || Date.now() - list.at > DAY) void load(pm).catch(() => {});
  if (!list) return null;
  const key = `${pm}|${name}`;
  if (found.has(key)) return found.get(key)!;
  const c = clean(name), k = SAME[c] ?? SAME[core(c)] ?? c;
  const hit = list.idx.get(k) ?? list.idx.get(core(k)) ?? byNickname(list.idx, core(k));
  found.set(key, hit ?? null);
  if (found.size > 5000) found.clear();
  return hit ?? null;
}

/** Load the lists for these leagues, waiting at most `waitMs` (a slow list fills in on a later read). */
export async function warmCrests(leagues: string[], waitMs: number): Promise<void> {
  const ps = [...new Set(leagues.map((l) => PM[l.toLowerCase()]).filter(Boolean))].map((pm) => load(pm).catch(() => {}));
  if (!ps.length) return;
  await Promise.race([Promise.all(ps), new Promise((r) => setTimeout(r, waitMs))]);
}
