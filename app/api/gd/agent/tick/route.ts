// Runs every agent's waiting bets on a Vercel Schedule (vercel.json "agent-tick"). A private
// function: only Vercel's scheduler can invoke it, so there is no secret to keep. While an owner
// has Sesame open, GET /api/gd/agent also runs their agent every 10 s; this covers the rest.

import { handleSchedule } from '@vercel/schedules';
import { tickAll } from '@/lib/agent/engine';
import { liveBookWallet } from '@/lib/gd/venue';

export const dynamic = 'force-dynamic';
export const preferredRegion = ['lhr1', 'fra1', 'cdg1'];
export const maxDuration = 300;

export const POST = handleSchedule(async (meta) => {
  // A late delivery after an outage: skip it, the next run is minutes away.
  if (Date.now() - meta.scheduledAt.getTime() > 20 * 60_000) return;
  const [n] = await Promise.all([
    tickAll(),
    // Keeps "See someone's live bets" warm: the wallet it shows is refreshed here every run.
    liveBookWallet().catch(() => null),
  ]);
  console.log(`[agent-tick] ${meta.executionId}: ${n} agent(s) with waiting bets`);
});
