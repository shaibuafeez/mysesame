// Verified humans: wallets that proved with World ID that a unique real person is behind them.
// One person, one wallet: a World ID nullifier (the same for one person and one action, and
// unlinkable to anything else) can belong to only one wallet. Going live and appearing as a
// verified host need it, so a farm of fake accounts cannot fake a following or a track record.
//
// Stored in Postgres (Neon) on the deployed site, in .data/humans.json in development.

import 'server-only';
import { neon } from '@neondatabase/serverless';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';

export interface Human { owner: string; nullifier: string; level: string; at: number }

const dbOn = () => !!process.env.DATABASE_URL && (!!process.env.VERCEL || process.env.AGENT_STORE === 'db');

let client: ReturnType<typeof neon> | null = null;
let ready: Promise<unknown> | null = null;
const sql = () => (client ??= neon(process.env.DATABASE_URL!));
const ensure = () => (ready ??= sql()`create table if not exists sesame_humans (
  owner text primary key,
  nullifier text not null unique,
  level text not null,
  verified_at timestamptz not null default now()
)`.catch((e) => { ready = null; throw e; }));

const FILE = path.join(process.cwd(), '.data', 'humans.json');
async function readAll(): Promise<Record<string, Human>> {
  try { return JSON.parse(await readFile(FILE, 'utf8')) as Record<string, Human>; } catch { return {}; }
}
async function writeAll(all: Record<string, Human>) {
  await mkdir(path.dirname(FILE), { recursive: true });
  const tmp = `${FILE}.${process.pid}.tmp`;
  await writeFile(tmp, JSON.stringify(all, null, 1));
  await rename(tmp, FILE);
}

// Who is verified changes rarely: a short memory keeps badges cheap on busy screens.
const memo = new Map<string, { at: number; v: boolean }>();

/** Of `owners`, the ones that are verified humans. */
export async function humansAmong(owners: string[]): Promise<Set<string>> {
  const want = [...new Set(owners)].slice(0, 200);
  const out = new Set<string>();
  const ask: string[] = [];
  for (const o of want) {
    const m = memo.get(o);
    if (m && Date.now() - m.at < 60_000) { if (m.v) out.add(o); } else ask.push(o);
  }
  if (ask.length) {
    let found: string[] = [];
    if (dbOn()) {
      await ensure();
      found = ((await sql()`select owner from sesame_humans where owner = any(${ask})`) as { owner: string }[]).map((r) => r.owner);
    } else {
      const all = await readAll();
      found = ask.filter((o) => !!all[o]);
    }
    const hit = new Set(found);
    for (const o of ask) { memo.set(o, { at: Date.now(), v: hit.has(o) }); if (hit.has(o)) out.add(o); }
  }
  return out;
}

export const isHuman = async (owner: string) => (await humansAmong([owner])).has(owner);

/** Records a verified human. `taken` when this person already verified another wallet. */
export async function addHuman(owner: string, nullifier: string, level: string): Promise<'ok' | 'taken'> {
  if (dbOn()) {
    await ensure();
    const other = (await sql()`select owner from sesame_humans where nullifier = ${nullifier}`) as { owner: string }[];
    if (other.length && other[0].owner !== owner) return 'taken';
    await sql()`insert into sesame_humans (owner, nullifier, level) values (${owner}, ${nullifier}, ${level})
      on conflict (owner) do update set nullifier = excluded.nullifier, level = excluded.level, verified_at = now()`;
  } else {
    const all = await readAll();
    const other = Object.values(all).find((h) => h.nullifier === nullifier);
    if (other && other.owner !== owner) return 'taken';
    all[owner] = { owner, nullifier, level, at: Date.now() };
    await writeAll(all);
  }
  memo.set(owner, { at: Date.now(), v: true });
  return 'ok';
}
