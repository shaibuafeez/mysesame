// What you can bet on, in the order the website's category bar shows it.
export const CATS = [
  { key: 'sports', label: 'Sports' },
  { key: 'esports', label: 'Esports' },
  { key: 'politics', label: 'Politics' },
  { key: 'crypto', label: 'Crypto' },
  { key: 'economics', label: 'Economy' },
  { key: 'culture', label: 'Culture' },
  { key: 'tech', label: 'Tech' },
  { key: 'finance', label: 'Finance' },
  { key: 'weather', label: 'Weather' },
] as const;
export const catLabel = (k: string) => CATS.find((c) => c.key === k)?.label ?? k;
