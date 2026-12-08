// Sesame as an MCP server, so Claude, ChatGPT or Grok can use your agent. The private link
// (…/api/mcp/<token>) is the only credential: whoever has it can ask the agent for bets and pause
// it, within the same limits; it cannot raise the daily allowance or move money anywhere else.
// Streamable HTTP, JSON responses only (no server-initiated messages).

import { parseAsk, sideLabel, SPORTS, oddsWord, leftToday, losses, usd, sportOf, type AgentAppId } from '@/lib/gd/agent';
import { board, eventView, VenueError } from '@/lib/gd/venue';
import type { Game } from '@/lib/gd/types';
import { ruleText } from '@/lib/gd/rule';
import { REPLAY_FLAG, REPLAY_TEAMS, replayRule, runReplay } from '@/lib/gd/replay';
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
    description: 'Ask the agent to bet, in plain words, on one game. Examples: "Back Barcelona at 2.50 or better", "$5 on the Heat", or, for football, "Back Arsenal if they go a goal behind before the 70th minute, at 2.0 or better". The agent waits until the condition and the odds are met, then bets once with real money. It refuses anything outside its limits. Use replay_rule first to see how a rule behaves without money.',
    inputSchema: {
      type: 'object', required: ['game', 'instruction'],
      properties: { game: { type: 'string', description: 'The game id from whats_on, or its teams (e.g. "Barcelona Sevilla").' }, instruction: { type: 'string' } },
    },
  },
  {
    name: 'replay_rule',
    description: 'A dry run with NO real money and NO real game: plays a rule through a made-up football match (Arsenal v Chelsea, with a scripted score and odds) using the same decision check the real agent runs, and returns what it would do each minute and why. Use it to show how a rule behaves before asking the agent for a real bet. Nothing is placed and nothing is saved.',
    inputSchema: {
      type: 'object', required: ['instruction'],
      properties: {
        instruction: { type: 'string', description: 'The rule in plain words, about Arsenal or Chelsea. Example: "$5 on Arsenal if they go behind before the 70th minute, at 2.0 or better".' },
        daily_budget: { type: 'number', description: 'Dollars a day. Default 20.' },
        per_bet: { type: 'number', description: 'Most on one bet. Default 5.' },
        used_today: { type: 'number', description: 'Dollars of today\'s budget already used. Default 0.' },
      },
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

export async function findGame(q: string): Promise<Game | null> {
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
        logEvent(r, 'order', res.order.when ? `Waiting: ${ruleText(res.order, res.order.pick)}` : `Waiting: ${usd(res.order.amount)} on ${res.order.pick} at ${oddsWord(res.order.below)} or better`);
      });
      void tickAgent(owner, true).catch(() => {});
      return text(`${res.reply} (${game.title}, bet_id=${id})`);
    }
    case 'replay_rule': {
      // A dry run on the scripted match. It reads nothing about the owner and writes nothing.
      const parsed = replayRule(String(args.instruction ?? '').slice(0, 300));
      if (!parsed.ok) return text(`${REPLAY_FLAG}\n${parsed.why}`, true);
      const n = (x: unknown, d: number) => (typeof x === 'number' && x >= 0 && x <= 100_000 ? x : d);
      const budget = { perBet: n(args.per_bet, 5), daily: n(args.daily_budget, 20), usedToday: n(args.used_today, 0), lossesToday: 0, stopAfter: 2 };
      const run = runReplay(parsed.rule, budget, 90, parsed.side);
      return text([
        REPLAY_FLAG,
        `Made-up match: ${REPLAY_TEAMS.left} v ${REPLAY_TEAMS.right}. The score and odds are scripted; the decisions use the agent's real rule check.`,
        `Rule: ${ruleText(parsed.rule, parsed.pick)}`,
        `Budget: ${usd(budget.daily)} a day, ${usd(budget.perBet)} a bet, ${usd(budget.usedToday)} used.`,
        ...run.lines.map((l) => `${l.minute}' ${l.text}`),
        `Result: ${run.placedAt != null ? `one ${usd(parsed.rule.amount)} bet in minute ${run.placedAt} (in the replay only)` : 'no bet'}.`,
        'Nothing was placed. A real rule is set with ask_agent on a real game.',
      ].join('\n'));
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
        instructions: 'Sesame is a live sports prediction market on Solana. Use whats_on to find games and prices, ask_agent to have the user\'s agent bet within their limits, and agent_status to see what it is doing. Odds are decimal: a winning $1 bet returns $1 times the odds. replay_rule shows how a rule behaves on a made-up match with no money; say clearly that it is a replay. Never promise wins.',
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
