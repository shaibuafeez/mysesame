// The AI connector's replay tool: answers with the flag first, places nothing, and needs no agent.
import { expect, it, vi } from 'vitest';
vi.mock('server-only', () => ({}));
vi.mock('@/lib/gd/venue', () => ({ board: async () => ({ games: [] }), eventView: async () => { throw new Error('no'); }, VenueError: class extends Error {} }));
vi.mock('./store', () => ({ getAgent: async () => ({ apps: {} }), updateAgent: async () => { throw new Error('replay must not write'); }, logEvent: () => {}, newId: () => 'x' }));
vi.mock('./view', () => ({ viewOf: async () => ({}) }));
vi.mock('./engine', () => ({ tickAgent: async () => { throw new Error('replay must not run the agent'); } }));

it('replays a rule over MCP without placing or saving anything', async () => {
  const { handle, TOOLS } = await import('./mcp');
  expect(TOOLS.some((t) => t.name === 'replay_rule')).toBe(true);
  const res = await handle('owner', { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'replay_rule', arguments: { instruction: '$5 on Arsenal if they go behind before the 70th minute, at 2.0 or better' } } });
  const out = (res as { result: { content: { text: string }[]; isError?: boolean } }).result;
  expect(out.isError).toBeUndefined();
  const t = out.content[0].text;
  expect(t.startsWith('Replay. Simulated events, no real funds.')).toBe(true);
  expect(t).toContain("24' Bet placed in the replay: $5 at odds 2.60.");
  expect(t).toContain('Result: one $5 bet in minute 24 (in the replay only).');
  expect(t).toContain('Nothing was placed.');
});
