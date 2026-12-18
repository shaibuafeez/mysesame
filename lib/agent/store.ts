// Where agents live on the server: one record per wallet, with the agent's two keys encrypted.
//
// Deployed (VERCEL set, or AGENT_STORE=db): Neon Postgres, table sesame_agents, one JSON record per
// wallet with a version number for safe concurrent updates. Local development: .data/agents.json
// (gitignored), so tests never touch the live database. The encryption key is AGENT_KEYS_SECRET
// (required when deployed; a local file in development).
//
// The agent's keys can only do what Solana lets them: the agent key may move at most the daily
// allowance from the person's Swig wallet, and only into the pocket; the pocket key holds at most
// what has been moved there. Neither can touch the person's own wallet.

import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { neon } from '@neondatabase/serverless';
import { DEFAULT_RULES, type AgentAppId, type AgentEvent, type AgentEventKind, type AgentOrder, type AgentRules } from '@/lib/gd/agent';

export interface AgentRecord {
  owner: string;
  status: 'none' | 'setup' | 'on' | 'paused';
  rules: AgentRules;
  autoBet: boolean;
  /** sha256 of each access token: the website's sign-ins, and the private link for AI apps and
   *  the iPhone app. Raw tokens are never stored, except the link, kept encrypted so its owner can
   *  copy it again. */
  tokens: { hash: string; kind: 'web' | 'link'; at: number }[];
  link: { sealed: string; tail: string } | null;
  /** The agent's money. `kind` 'limits' is our own program (address = allowance, wallet = vault,
   *  perBetCap = the per-bet cap set on Solana); absent or 'swig' is a Swig wallet. */
  swig: { id: string; address: string; wallet: string; pocket: string; fundUsd: number; kind?: 'swig' | 'limits'; perBetCap?: number } | null;
  /** Encrypted secret keys: the agent's Swig role key and the pocket's key. */
  keys: { agent: string; pocket: string } | null;
  setupSignature: string | null;
  orders: AgentOrder[];
  events: AgentEvent[];
  apps: Partial<Record<AgentAppId, number>>;
  /** Money moved into the pocket, for "used today". Solana enforces the real limit. */
  spends: { at: number; amount: number; signature: string }[];
  windowStart: number | null;
  /** A new daily allowance waiting for its Solana transaction to land. */
  pendingDaily?: number | null;
  /** The X account linked to this agent (bet from X). The id is X's own, which never changes. */
  x?: { id: string; handle: string; at: number } | null;
  /** The Solana Breakpoint badge paired to this agent (lib/badgePair.ts): the badge's id, its owner's
   *  id on the badge server, and when the pairing runs out (ms). */
  badge?: { id: string; user: string; until: number } | null;
}

export const blank = (owner: string): AgentRecord => ({
  owner, status: 'none', rules: DEFAULT_RULES, autoBet: false, tokens: [], link: null,
  swig: null, keys: null, setupSignature: null, orders: [], events: [], apps: {}, spends: [], windowStart: null,
});

const useDb = () => !!process.env.DATABASE_URL && (!!process.env.VERCEL || process.env.AGENT_STORE === 'db');

// ── Postgres (Neon) ─────────────────────────────────────────────────────────────────────────────

let client: ReturnType<typeof neon> | null = null;
let ready: Promise<unknown> | null = null;
const sql = () => (client ??= neon(process.env.DATABASE_URL!));
const ensure = () => (ready ??= sql()`create table if not exists sesame_agents (
  owner text primary key,
  data jsonb not null,
  version integer not null default 0,
  updated_at timestamptz not null default now()
)`.catch((e) => { ready = null; throw e; }));

type Row = { data: AgentRecord; version: number };

async function dbGet(owner: string): Promise<Row | null> {
  await ensure();
  const rows = (await sql()`select data, version from sesame_agents where owner = ${owner}`) as Row[];
  return rows[0] ?? null;
}

/** Optimistic update: retries if another request changed the record in between. */
async function dbUpdate<T>(owner: string, fn: (r: AgentRecord) => T): Promise<T> {
  for (let attempt = 0; attempt < 8; attempt++) {
    const row = await dbGet(owner);
    const r = row ? row.data : blank(owner);
    const out = fn(r);
    const json = JSON.stringify(r);
    const done = row
      ? ((await sql()`update sesame_agents set data = ${json}::jsonb, version = version + 1, updated_at = now() where owner = ${owner} and version = ${row.version} returning owner`) as unknown[])
      : ((await sql()`insert into sesame_agents (owner, data) values (${owner}, ${json}::jsonb) on conflict (owner) do nothing returning owner`) as unknown[]);
    if (done.length) return out;
    await new Promise((res) => setTimeout(res, 40 * (attempt + 1)));
  }
  throw new Error('The agent was busy. Try again.');
}

// ── local file (development) ────────────────────────────────────────────────────────────────────

const DIR = path.join(process.cwd(), '.data');
const FILE = path.join(DIR, 'agents.json');
let cache: Record<string, AgentRecord> | null = null;
let cachedAt = 0;
let chain: Promise<unknown> = Promise.resolve();

/** Re-reads the file when something else changed it (another dev worker, a test). */
async function load(): Promise<Record<string, AgentRecord>> {
  const m = await stat(FILE).then((s) => s.mtimeMs, () => 0);
  if (cache && m <= cachedAt) return cache;
  try { cache = JSON.parse(await readFile(FILE, 'utf8')) as Record<string, AgentRecord>; } catch { cache = cache ?? {}; }
  cachedAt = m;
  return cache;
}

async function save(all: Record<string, AgentRecord>) {
  await mkdir(DIR, { recursive: true });
  const tmp = `${FILE}.${process.pid}.tmp`;
  await writeFile(tmp, JSON.stringify(all, null, 1));
  await rename(tmp, FILE);
  cachedAt = await stat(FILE).then((s) => s.mtimeMs, () => Date.now());
}

// ── the store ───────────────────────────────────────────────────────────────────────────────────

export async function getAgent(owner: string): Promise<AgentRecord> {
  if (useDb()) return (await dbGet(owner))?.data ?? blank(owner);
  return (await load())[owner] ?? blank(owner);
}

/** Read-modify-write one record. */
export function updateAgent<T>(owner: string, fn: (r: AgentRecord) => T): Promise<T> {
  if (useDb()) return dbUpdate(owner, fn);
  const run = chain.then(async () => {
    const all = await load();
    const r = all[owner] ?? blank(owner);
    const out = fn(r);
    all[owner] = r;
    await save(all);
    return out;
  });
  chain = run.catch(() => undefined);
  return run;
}

/** Agents that are on (the engine's working set). */
export async function allAgents(): Promise<AgentRecord[]> {
  if (useDb()) {
    await ensure();
    return ((await sql()`select data from sesame_agents where data->>'status' = 'on'`) as { data: AgentRecord }[]).map((r) => r.data);
  }
  return Object.values(await load());
}

/** Every agent record, on or not (the proof page counts from these). */
export async function everyAgent(): Promise<AgentRecord[]> {
  if (useDb()) {
    await ensure();
    return ((await sql()`select data from sesame_agents`) as { data: AgentRecord }[]).map((r) => r.data);
  }
  return Object.values(await load());
}

/** Removes one record (test clean-up). */
export async function deleteAgent(owner: string): Promise<void> {
  if (useDb()) { await ensure(); await sql()`delete from sesame_agents where owner = ${owner}`; return; }
  const run = chain.then(async () => { const all = await load(); delete all[owner]; await save(all); });
  chain = run.catch(() => undefined);
  await run;
}

// ── access tokens ───────────────────────────────────────────────────────────────────────────────

export const hashToken = (t: string) => createHash('sha256').update(t).digest('hex');
export const newToken = () => `sk_${randomBytes(24).toString('base64url')}`;

export async function ownerForToken(token: string | null): Promise<{ owner: string; kind: 'web' | 'link' } | null> {
  if (!token || !token.startsWith('sk_')) return null;
  const h = hashToken(token);
  if (useDb()) {
    await ensure();
    const rows = (await sql()`select owner, t->>'kind' as kind from sesame_agents, jsonb_array_elements(data->'tokens') t where t->>'hash' = ${h} limit 1`) as { owner: string; kind: 'web' | 'link' }[];
    return rows[0] ?? null;
  }
  for (const r of Object.values(await load())) {
    const t = r.tokens.find((x) => x.hash === h);
    if (t) return { owner: r.owner, kind: t.kind };
  }
  return null;
}

/** Adds a sign-in token (keeps the five newest) and returns it. */
export function addWebToken(r: AgentRecord): string {
  const t = newToken();
  r.tokens = [{ hash: hashToken(t), kind: 'web' as const, at: Date.now() }, ...r.tokens.filter((x) => x.kind === 'web').slice(0, 4), ...r.tokens.filter((x) => x.kind === 'link')];
  return t;
}

// ── events ──────────────────────────────────────────────────────────────────────────────────────

export function logEvent(r: AgentRecord, kind: AgentEventKind, text: string, signature?: string) {
  r.events.unshift({ id: randomBytes(6).toString('hex'), at: Date.now(), kind, text, ...(signature ? { signature } : {}) });
  r.events = r.events.slice(0, 60);
}

export const newId = () => randomBytes(6).toString('hex');

// ── key encryption (AES-256-GCM) ────────────────────────────────────────────────────────────────

async function secret(): Promise<Buffer> {
  const env = process.env.AGENT_KEYS_SECRET;
  if (env) return createHash('sha256').update(env).digest();
  if (process.env.VERCEL || useDb()) throw new Error('AGENT_KEYS_SECRET is not set.');
  const f = path.join(DIR, 'secret');
  try { return Buffer.from(await readFile(f, 'utf8'), 'hex'); } catch {
    const k = randomBytes(32);
    await mkdir(DIR, { recursive: true });
    await writeFile(f, k.toString('hex'), { mode: 0o600 });
    return k;
  }
}

export async function seal(plain: Uint8Array): Promise<string> {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', await secret(), iv);
  const body = Buffer.concat([c.update(plain), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), body]).toString('base64');
}

export async function unseal(sealed: string): Promise<Uint8Array> {
  const b = Buffer.from(sealed, 'base64');
  const d = createDecipheriv('aes-256-gcm', await secret(), b.subarray(0, 12));
  d.setAuthTag(b.subarray(12, 28));
  return new Uint8Array(Buffer.concat([d.update(b.subarray(28)), d.final()]));
}
