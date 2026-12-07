// The agent reads odds the way a fan writes them, and still understands the older cents phrasing.
import { expect, it } from 'vitest';
import { targetPrice } from '@/lib/gd/agent';
const p = (t: string) => { const v = targetPrice(t); return typeof v === 'number' ? Math.round(v * 10000) / 10000 : v; };
it('reads odds and cents', () => {
  expect(p('Back Barcelona at 2.50 or better')).toBe(0.4);
  expect(p('$5 on the Heat when the odds reach 3')).toBe(0.3333);
  expect(p('$5 on Sinner @ 2.1')).toBe(0.4762);
  expect(p('Arsenal 2.5 or better')).toBe(0.4);
  expect(p('odds of 4 on draw')).toBe(0.25);
  expect(p('Back Barcelona if they drop under 40¢')).toBe(0.4);
  expect(p('put $3 on the Heat below 35c')).toBe(0.35);
  expect(p('$5 on Sinner under 50')).toBe(0.5);
  expect(p('put $5 on Arsenal')).toBe(null);
  expect(p('$2.50 on Arsenal')).toBe(null);
  expect(p('$7.50 on Arsenal at 1.8')).toBe(0.5556);
  expect(p('Arsenal at 0.5')).toBe('bad');
});
