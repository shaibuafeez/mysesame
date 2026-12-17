import { describe, expect, it } from 'vitest';
import { clock, dayLabel, daysFrom, kickoffAt } from './time';

// Spurs v Cavaliers: 01:00 UTC on 16 Dec 2026. "Now" is 22:00 UTC on 15 Dec.
const BEGIN = Date.UTC(2026, 11, 16, 1, 0) / 1000;
const NOW = Date.UTC(2026, 11, 15, 22, 0);

describe('one kickoff, written in each reader\'s timezone', () => {
  it('UTC: tomorrow at 01:00', () => {
    expect(kickoffAt(BEGIN, NOW, 'UTC')).toBe('Tomorrow 01:00');
  });
  it('Lagos (UTC+1): tomorrow at 02:00', () => {
    expect(kickoffAt(BEGIN, NOW, 'Africa/Lagos')).toBe('Tomorrow 02:00');
  });
  it('Nairobi (UTC+3): 04:00, and already the 16th there, so today', () => {
    expect(kickoffAt(BEGIN, NOW, 'Africa/Nairobi')).toBe('04:00');
    expect(dayLabel(BEGIN * 1000, NOW, 'Africa/Nairobi')).toBe('Today');
  });
  it('New York (UTC-5): still the 15th, 20:00 today', () => {
    expect(kickoffAt(BEGIN, NOW, 'America/New_York')).toBe('20:00');
  });
  it('the clock and the day count agree with the kickoff', () => {
    expect(clock(BEGIN * 1000, 'Africa/Lagos')).toBe('02:00');
    expect(daysFrom(BEGIN * 1000, NOW, 'Africa/Lagos')).toBe(1);
    expect(daysFrom(BEGIN * 1000 + 3 * 86_400_000, NOW, 'UTC')).toBe(4);
  });
  it('no time, no label', () => {
    expect(kickoffAt(null, NOW, 'UTC')).toBe('');
  });
});
