import type { MetadataRoute } from 'next';

const SITE = 'https://mysesame.app';

// The pages that stay put. Games come and go by the hour, so they are left to the board's own links.
export default function sitemap(): MetadataRoute.Sitemap {
  const pages = ['/gameday', '/gameday/live', '/gameday/people', '/gameday/leaders', '/gameday/agent', '/gameday/trade', '/gameday/proof', '/gameday/terms', '/gameday/privacy'];
  return pages.map((p, i) => ({ url: SITE + p, changeFrequency: i < 4 ? 'hourly' : 'weekly', priority: i === 0 ? 1 : 0.6 }));
}
