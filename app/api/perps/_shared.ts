import { NextResponse } from 'next/server';
import { PerpsError } from '@/lib/perps/perps';
import { noStore } from '../gd/_shared';

export function perpsFail(e: unknown) {
  if (e instanceof PerpsError) return NextResponse.json({ error: e.message }, { status: 400, headers: noStore });
  console.error('[perps]', e);
  return NextResponse.json({ error: 'Trading is busy right now. Nothing was sent.' }, { status: 503, headers: noStore });
}
