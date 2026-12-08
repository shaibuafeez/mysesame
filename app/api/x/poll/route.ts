// Reads new posts at the relay account every minute (vercel.json "x-poll") and turns each into a
// waiting bet for the person who posted it, inside their limits. A private function: only Vercel's
// scheduler can invoke it. Does nothing until the X keys are set and the relay account is signed in.

import { handleSchedule } from '@vercel/schedules';
import { pollOnce } from '@/lib/x/run';

export const dynamic = 'force-dynamic';
export const preferredRegion = ['lhr1', 'fra1', 'cdg1'];
export const maxDuration = 60;

export const POST = handleSchedule(async (meta) => {
  if (Date.now() - meta.scheduledAt.getTime() > 5 * 60_000) return;   // a late delivery: the next is a minute away
  const r = await pollOnce();
  if (r.on && r.read) console.log(`[x-poll] ${meta.executionId}: ${r.read} post(s)`, JSON.stringify(r.outcomes));
});
