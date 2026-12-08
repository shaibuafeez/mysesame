'use client';

import { useMemo, useSyncExternalStore } from 'react';
import { AgentValueProvider, type AgentApi } from '@/lib/gd/agentClient';
import { DEFAULT_RULES, type AgentView } from '@/lib/gd/agent';
import type { Game } from '@/lib/gd/types';
import { useGD } from '@/components/gd/GD';
import { AgentConnect, AgentStrip, Approve, AskSheet, Controls, LimitReached, Limits, Ready } from '@/components/gd/Agent';

const now = Date.now();
const view: AgentView = {
  owner: 'Preview1111111111111111111111111111111111', status: 'on',
  rules: { daily: 20, perBet: 5, games: ['football'], stopAfter: 2 }, autoBet: false,
  swig: { address: 'S', wallet: 'W', pocket: 'P' }, usedToday: 5, refillsAt: now + 14 * 3600_000, pocketUsd: 15,
  orders: [{ id: 'o1', createdAt: now, gameId: 'g', gameTitle: 'Barcelona vs. Sevilla', marketId: 'm', pick: 'Barcelona', below: 0.4, amount: 5, status: 'waiting', via: 'sesame' }],
  events: [
    { id: 'e2', at: now - 3 * 60_000, kind: 'blocked', text: '$5 on Inter blocked by Solana' },
    { id: 'e1', at: now - 40 * 60_000, kind: 'placed', text: '$5 on Barcelona at 2.63' },
    { id: 'e0', at: now - 5 * 3600_000, kind: 'on', text: 'Turned on with $20 a day' },
  ],
  apps: [{ id: 'claude', connectedAt: now }, { id: 'chatgpt', connectedAt: null }, { id: 'grok', connectedAt: null }],
  linkTail: 'a7k3', now,
};

export function Preview({ s }: { s: string }) {
  const { board } = useGD();
  const api = useMemo<AgentApi>(() => ({
    address: view.owner, token: 'sk_preview', view: s === 'connect' ? { ...view, x: { relay: 'mysesame', handle: null } } : s === 'connectx' ? { ...view, x: { relay: 'mysesame', handle: 'afeez' } } : view, err: null, reload: async () => {}, signIn: async () => 'sk_preview',
    act: (async () => view) as AgentApi['act'],
    turnOn: async () => view, quoteSetup: async () => ({ transaction: '', costSol: 0.046, fundUsd: 20, at: Date.now() }),
    ask: async () => ({ reply: 'Done. $5 on Barcelona when the odds reach 2.50.', order: null, view }),
    fund: async () => view, withdraw: async () => 15, changeDaily: async () => view,
  }), [s]);
  const mounted = useSyncExternalStore(() => () => {}, () => true, () => false);
  const game: Game | undefined = board?.games.find((g) => g.winner.length >= 2);
  if (!mounted) return null;
  if (s === 'connect' || s === 'connectx') return <AgentValueProvider value={api}><AgentConnect /></AgentValueProvider>;
  return (
    <AgentValueProvider value={api}>
      <main className="gd-main gd-ag-main">
        {s === 'limits' && <Limits initial={DEFAULT_RULES} onDone={() => {}} />}
        {s === 'approve' && <><Limits initial={view.rules} onDone={() => {}} /><Approve rules={view.rules} onClose={() => {}} onDone={() => {}} /></>}
        {s === 'ready' && <Ready v={{ ...view, usedToday: 0 }} onDone={() => {}} />}
        {s === 'controls' && <Controls v={view} onEdit={() => {}} />}
        {s === 'paused' && <Controls v={{ ...view, status: 'paused' }} onEdit={() => {}} />}
        {s === 'limit' && <><Controls v={{ ...view, usedToday: 20 }} onEdit={() => {}} /><LimitReached v={{ ...view, usedToday: 20, refillsAt: now + 166 * 60_000 }} e={view.events[0]} onClose={() => {}} /></>}
        {s === 'strip' && <AgentStrip />}
        {s === 'edit' && <Limits initial={view.rules} editing onDone={() => {}} onCancel={() => {}} />}
        {s === 'ask' && game && <AskSheet game={game} onClose={() => {}} />}
      </main>
    </AgentValueProvider>
  );
}
