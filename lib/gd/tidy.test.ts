import { describe, expect, it } from 'vitest';
import { inOrder, isStock, tidyLabel, tidyTitle } from './tidy';

describe('tidyLabel', () => {
  it('rounds order-book edges', () => {
    expect(tidyLabel('Above $119,999.99')).toBe('Above $120,000');
    expect(tidyLabel('$115.01 or above')).toBe('$115 or above');
    expect(tidyLabel('27,500 to 27,999.99')).toBe('27,500 to 28,000');
    expect(tidyLabel('Above $4.60')).toBe('Above $4.60');
  });
  it('says Fed moves in plain words', () => {
    expect(tidyLabel('25 bps increase')).toBe('Up 0.25%');
    expect(tidyLabel('50+ bps increase')).toBe('Up 0.5% or more');
    expect(tidyLabel('25 bps decrease')).toBe('Down 0.25%');
    expect(tidyLabel('No change')).toBe('No change');
  });
  it('leaves names alone', () => {
    expect(tidyLabel('J.D. Vance')).toBe('J.D. Vance');
    expect(tidyLabel('Spider-Man: Brand New Day')).toBe('Spider-Man: Brand New Day');
  });
});

describe('tidyTitle', () => {
  it('drops analyst shorthand but keeps dates', () => {
    expect(tidyTitle('US Inflation 2026 Peak (CPI YoY)')).toBe('US Inflation 2026 Peak');
    expect(tidyTitle('US Unemployment 2026 Peak (U3)')).toBe('US Unemployment 2026 Peak');
    expect(tidyTitle('Venezuela Head of State (End of 2026)')).toBe('Venezuela Head of State (End of 2026)');
    expect(tidyTitle('Best AI Model (End of 2026)')).toBe('Best AI Model (End of 2026)');
  });
});

describe('inOrder', () => {
  const L = (...xs: string[]) => xs.map((label) => ({ label }));
  it('puts a ladder of levels low to high', () => {
    expect(inOrder(L('Above 6.0%', 'Above 6.5%', 'Above 4.5%')).map((x) => x.label)).toEqual(['Above 4.5%', 'Above 6.0%', 'Above 6.5%']);
    expect(inOrder(L('Exactly 0 cuts', 'Exactly 8 cuts', 'Exactly 1 cut')).map((x) => x.label)).toEqual(['Exactly 0 cuts', 'Exactly 1 cut', 'Exactly 8 cuts']);
  });
  it('keeps names and mixed answers likeliest first', () => {
    expect(inOrder(L('J.D. Vance', 'Marco Rubio')).map((x) => x.label)).toEqual(['J.D. Vance', 'Marco Rubio']);
    expect(inOrder(L('1st hottest', '2nd hottest', '6th or cooler')).map((x) => x.label)).toEqual(['1st hottest', '2nd hottest', '6th or cooler']);
  });
});

describe('isStock', () => {
  it('spots World stock category pictures only', () => {
    expect(isStock('https://m.world.xyz/img/economics.png')).toBe(true);
    expect(isStock('https://m.world.xyz/img/BTC.png')).toBe(false);
    expect(isStock('https://m.world.xyz/politics/republican.png')).toBe(false);
    expect(isStock(null)).toBe(true);
  });
});
