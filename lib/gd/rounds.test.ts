import { describe, expect, it } from 'vitest';
import { clock, isUpDown, upDownSide } from './rounds';

describe('upDownSide', () => {
  it('names both sides of each round length', () => {
    expect(upDownSide('BTC price up in next 5 mins?', true)).toBe('Bitcoin up, 5 min');
    expect(upDownSide('BTC price up in next 15 mins?', false)).toBe('Bitcoin down, 15 min');
    expect(upDownSide('BTC price up in next 60 mins?', true)).toBe('Bitcoin up, 1 hour');
    expect(upDownSide('ETH price up in next 1 hour?', false)).toBe('Ethereum down, 1 hour');
  });
  it('leaves every other market alone', () => {
    expect(upDownSide('Bitcoin above $200,000 in 2026', true)).toBeNull();
    expect(upDownSide('Monaco', true)).toBeNull();
    expect(isUpDown('')).toBe(false);
  });
});

describe('clock', () => {
  it('counts down in minutes and seconds', () => {
    expect(clock(247_000)).toBe('4:07');
    expect(clock(400)).toBe('0:01');
    expect(clock(-5)).toBe('0:00');
    expect(clock(3_729_000)).toBe('1:02:09');
  });
});
