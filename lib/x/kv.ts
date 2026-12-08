// A small key-value store for the X side: who an X account belongs to, sign-in attempts in
// progress, the relay account's sign-in, and which posts have been handled. Same places as the
// agent store: Postgres when deployed (table sesame_kv), a local file in development.
// `claim` is the one that matters for safety: it writes a key only if it does not exist yet, in one
// step, so a post is acted on once however many times it is read.

import 'server-only';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { neon } from '@neondatabase/serverless';

const inDb = () => !!process.env.DATABASE_URL && (!!process.env.VERCEL || process.env.AGENT_STORE === 'db');
let client: ReturnType<typeof neon> | null = null;
let ready: Promise<unknown> | null = null;
const sql = () => (client ??= neon(process.env.DATABASE_URL!));
const ensure = () => (ready ??= sql()`create table if not exists sesame_kv (
  key text primary key,
  data jsonb not null,
  updated_at timestamptz not null default now()
)`.catch((e) => { ready = null; throw e; }));

const FILE = path.join(process.cwd(), '.data', 'kv.json');
let chain: Promise<unknown> = Promise.resolve();
const load = async (): Promise<Record<string, unknown>> => { try { return JSON.parse(await readFile(FILE, 'utf8')) as Record<string, unknown>; } catch { return {}; } };
const save = async (all: Record<string, unknown>) => { await mkdir(path.dirname(FILE), { recursive: true }); const tmp = `${FILE}.${process.pid}.tmp`; await writeFile(tmp, JSON.stringify(all, null, 1)); await rename(tmp, FILE); };
const local = <T>(fn: (all: Record<string, unknown>) => T | Promise<T>): Promise<T> => { const run = chain.then(async () => { const all = await load(); const out = await fn(all); await save(all); return out; }); chain = run.catch(() => undefined); return run; };

export async function kvGet<T>(key: string): Promise<T | null> {
  if (!inDb()) return ((await load())[key] as T | undefined) ?? null;
  await ensure();
  const rows = (await sql()`select data from sesame_kv where key = ${key}`) as { data: T }[];
  return rows[0]?.data ?? null;
}

export async function kvSet(key: string, data: unknown): Promise<void> {
  if (!inDb()) { await local((all) => { all[key] = data; }); return; }
  await ensure();
  await sql()`insert into sesame_kv (key, data) values (${key}, ${JSON.stringify(data)}::jsonb) on conflict (key) do update set data = excluded.data, updated_at = now()`;
}

export async function kvDel(key: string): Promise<void> {
  if (!inDb()) { await local((all) => { delete all[key]; }); return; }
  await ensure();
  await sql()`delete from sesame_kv where key = ${key}`;
}

/** Writes the key only if nobody has yet. True for the one caller that got it. */
export async function kvClaim(key: string, data: unknown): Promise<boolean> {
  if (!inDb()) return local((all) => { if (key in all) return false; all[key] = data; return true; });
  await ensure();
  const rows = (await sql()`insert into sesame_kv (key, data) values (${key}, ${JSON.stringify(data)}::jsonb) on conflict (key) do nothing returning key`) as unknown[];
  return rows.length > 0;
}
