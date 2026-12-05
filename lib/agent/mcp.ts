// Sesame as an MCP server, so Claude, ChatGPT or Grok can use your agent. The private link
// (…/api/mcp/<token>) is the only credential: whoever has it can ask the agent for bets and pause
// it, within the same limits; it cannot raise the daily allowance or move money anywhere else.
// Streamable HTTP, JSON responses only (no server-initiated messages).

import { parseAsk, sideLabel, SPORTS, oddsWord, leftToday, losses, usd, sportOf, type AgentAppId } from '@/lib/gd/agent';
import { board, eventView, VenueError } from '@/lib/gd/venue';
import type { Game } from '@/lib/gd/types';
import { getAgent, logEvent, newId, updateAgent } from './store';
import { viewOf } from './view';
import { tickAgent } from './engine';

type Json = Record<string, unknown>;
const PROTOCOLS = ['2025-06-18', '2025-03-26', '2024-11-05'];

export const TOOLS = [
  {
    name: 'whats_on',
    description: 'Games you can bet on right now and soon on Sesame (World markets), with each side\'s decimal odds: a winning $1 bet returns $1 times the odds, stake included.',
    inputSchema: { type: 'object', properties: { sport: { type: 'string', enum: SPORTS.map((s) => s.id), description: 'Only this sport.' }, live_only: { type: 'boolean' } } },
  },
  {
    name: 'agent_status',
    description: 'The agent\'s limits, how much of today\'s allowance is used, its waiting bets and what it did recently.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'ask_agent',
    description: 'Ask the agent to bet, in plain words, on one game. Example: "Back Barcelona at 2.50 or better" or "$5 on the Heat". The agent waits until the odds are at or above the line, then bets once. It refuses anything outside its limits.',
    inputSchema: {
      type: 'object', required: ['game', 'instruction'],
      properties: { game: { type: 'string', description: 'The game id from whats_on, or its teams (e.g. "Barcelona Sevilla").' }, instruction: { type: 'string' } },
    },
  },
  {
    name: 'cancel_bet',
    description: 'Cancel one of the agent\'s waiting bets.',
    inputSchema: { type: 'object', required: ['bet_id'], properties: { bet_id: { type: 'string' } } },
  },
  {
    name: 'pause_agent',
    description: 'Pause the agent (it stops at once) or turn it back on.',
    inputSchema: { type: 'object', required: ['paused'], properties: { paused: { type: 'boolean' } } },
  },
];

const text = (t: string, isError = false) => ({ content: [{ type: 'text', text: t }], ...(isError ? { isError: true } : {}) });
const norm = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N} ]/gu, ' ').replace(/\s+/g, ' ').trim();

function line(g: Game) {
  const prices = g.winner.map((m) => `${sideLabel(m)} ${m.price.buyYes == null ? '–' : oddsWord(m.price.buyYes)}`).join(', ');
  const when = g.live ? 'LIVE' : g.beginAt ? new Date(g.beginAt * (g.beginAt < 1e12 ? 1000 : 1)).toISOString().slice(0, 16).replace('T', ' ') + ' UTC' : '';
  return `- ${g.title} [${g.sport}${when ? `, ${when}` : ''}] id=${g.id}: ${prices}`;
}

/** Jupiter answers "busy" (429) when the request rate is over the plan; wait and try again. */
async function patient<T>(fn: () => Promise<T>): Promise<T> {
  for (let i = 0; ; i++) {
    try { return await fn(); }
    catch (e) {
      if (!(e instanceof VenueError) || e.status !== 429 || i >= 3) throw e;
      await new Promise((r) => setTimeout(r, 1500 * (i + 1)));
    }
  }
}

async function findGame(q: string): Promise<Game | null> {
  if (/^[A-Z]+-\d+/.test(q)) { try { return (await patient(() => eventView(q))).game; } catch { /* fall through */ } }
  const games = (await patient(board)).games;
  const words = norm(q).split(' ').filter((w) => w.length > 2);
  const scored = games.map((g) => ({ g, n: words.filter((w) => norm(`${g.title} ${g.left.name} ${g.right.name}`).includes(w)).length }));
  scored.sort((a, b) => b.n - a.n || Number(b.g.live) - Number(a.g.live));
  return scored[0]?.n ? scored[0].g : null;
}

export function appFromClient(name: unknown): AgentAppId | null {
  const n = String(name ?? '').toLowerCase();
  if (n.includes('claude') || n.includes('anthropic')) return 'claude';
  if (n.includes('openai') || n.includes('chatgpt')) return 'chatgpt';
  if (n.includes('grok') || n.includes('xai')) return 'grok';
  return null;
}

async function callTool(owner: string, app: AgentAppId | null, name: string, args: Json) {
  switch (name) {
    case 'whats_on': {
      const sport = typeof args.sport === 'string' ? args.sport : null;
      const games = (await patient(board)).games
        .filter((g) => g.winner.length > 0 && (!sport || sportOf(g) === sport) && (!args.live_only || g.live))
        .sort((a, b) => Number(b.live) - Number(a.live) || b.volumeUsd - a.volumeUsd)
        .slice(0, 25);
      return text(games.length ? games.map(line).join('\n') : 'Nothing open right now for that.');
    }
    case 'agent_status': {
      const v = await viewOf(await getAgent(owner), true);
      if (v.status === 'none' || v.status === 'setup') return text('The agent is not turned on yet. The owner turns it on in Sesame.');
      const games = SPORTS.filter((s) => v.rules.games.includes(s.id)).map((s) => s.label).join(', ');
      const waiting = v.orders.filter((o) => o.status === 'waiting').map((o) => `- ${o.pick} at ${oddsWord(o.below)} or better, ${usd(o.amount)} (${o.gameTitle}) bet_id=${o.id}`);
      const recent = v.events.slice(0, 6).map((e) => `- ${e.text}`);
      return text([
        `Status: ${v.status === 'on' ? 'on' : 'paused'}`,
        `Today: ${usd(v.usedToday)} of ${usd(v.rules.daily)} used, ${usd(leftToday(v))} left (Solana enforces the daily limit)`,
        `Rules: up to ${usd(v.rules.perBet)} a bet; ${games}; stops after ${losses(v.rules.stopAfter)}`,
        `Waiting bets:\n${waiting.join('\n') || '- none'}`,
        `Recent:\n${recent.join('\n') || '- nothing yet'}`,
      ].join('\n'));
    }
    case 'ask_agent': {
      const q = String(args.game ?? ''), instruction = String(args.instruction ?? '').slice(0, 300);
      const game = await findGame(q);
      if (!game) return text(`No game matched "${q}". Use whats_on to see the games and their ids.`, true);
      const v = await viewOf(await getAgent(owner), true);
      const res = parseAsk(instruction, game, v);
      if (!res.ok) return text(res.reply, true);
      const id = newId();
      await updateAgent(owner, (r) => {
        r.orders.unshift({ ...res.order, id, createdAt: Date.now(), status: 'waiting', via: app ?? 'sesame' });
        r.orders = r.orders.slice(0, 100);
        logEvent(r, 'order', `Waiting: ${usd(res.order.amount)} on ${res.order.pick} at ${oddsWord(res.order.below)} or better`);
      });
      void tickAgent(owner, true).catch(() => {});
      return text(`${res.reply} (${game.title}, bet_id=${id})`);
    }
    case 'cancel_bet': {
      const ok = await updateAgent(owner, (r) => {
        const o = r.orders.find((x) => x.id === args.bet_id);
        if (!o || o.status !== 'waiting') return false;
        o.status = 'cancelled';
        logEvent(r, 'cancelled', `Cancelled: ${o.pick} at ${oddsWord(o.below)} or better`);
        return true;
      });
      return ok ? text('Cancelled.') : text('That bet is not waiting any more.', true);
    }
    case 'pause_agent': {
      const paused = !!args.paused;
      const out = await updateAgent(owner, (r) => {
        if (r.status !== 'on' && r.status !== 'paused') return 'The agent is not turned on yet.';
        if (paused && r.status === 'on') { r.status = 'paused'; logEvent(r, 'paused', 'Paused'); }
        if (!paused && r.status === 'paused') { r.status = 'on'; logEvent(r, 'resumed', 'Turned back on'); }
        return paused ? 'Paused. It will not place any bets.' : 'On.';
      });
      return text(out);
    }
    default:
      return text(`Unknown tool ${name}.`, true);
  }
}

/** One JSON-RPC message in, one response out (null for notifications). */
export async function handle(owner: string, msg: Json, appHint: AgentAppId | null = null): Promise<Json | null> {
  const id = msg.id ?? null;
  const method = String(msg.method ?? '');
  const params = (msg.params ?? {}) as Json;
  const reply = (result: unknown) => ({ jsonrpc: '2.0', id, result });
  const fail = (code: number, message: string) => ({ jsonrpc: '2.0', id, error: { code, message } });
  if (id === null || id === undefined) return null; // notifications (initialized, cancelled, …)

  switch (method) {
    case 'initialize': {
      const app = appFromClient((params.clientInfo as Json | undefined)?.name);
      if (app) await updateAgent(owner, (r) => { if (!r.apps[app]) logEvent(r, 'app', `${app === 'chatgpt' ? 'ChatGPT' : app === 'grok' ? 'Grok' : 'Claude'} connected`); r.apps[app] = Date.now(); });
      const asked = String(params.protocolVersion ?? '');
      return reply({
        protocolVersion: PROTOCOLS.includes(asked) ? asked : PROTOCOLS[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: 'sesame', title: 'Sesame', version: '1.0.0' },
        instructions: 'Sesame is a live sports prediction market on Solana. Use whats_on to find games and prices, ask_agent to have the user\'s agent bet within their limits, and agent_status to see what it is doing. Prices are in cents per $1 share. Never promise wins.',
      });
    }
    case 'ping': return reply({});
    case 'tools/list': return reply({ tools: TOOLS });
    case 'tools/call': {
      const name = String(params.name ?? '');
      // Which app is asking: from the request, else the one that connected most recently.
      const apps = (await getAgent(owner)).apps;
      const recent = (Object.entries(apps) as [AgentAppId, number][]).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
      try { return reply(await callTool(owner, appHint ?? recent, name, (params.arguments ?? {}) as Json)); }
      catch (e) {
        // Jupiter's own words when it is the cause (busy, closed market); otherwise a plain apology.
        if (e instanceof VenueError) return reply(text(`${e.message} Nothing was placed.`, true));
        console.error('[mcp]', name, e);
        return reply(text('Something went wrong on Sesame. Nothing was placed.', true));
      }
    }
    default: return fail(-32601, `Method not found: ${method}`);
  }
}
