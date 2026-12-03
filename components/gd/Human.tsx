'use client';

// The "Verified human" mark: World ID proved a unique real person is behind this wallet. Shown
// beside a name wherever people appear, only for those who verified; nothing for anyone else.

import { useIsHuman } from '@/lib/gd/humanClient';

const Seal = ({ s }: { s: number }) => (
  <svg width={s} height={s} viewBox="0 0 24 24" aria-hidden>
    <path fill="currentColor" d="M12 1.8l2.4 1.7 2.9-.2 1 2.8 2.5 1.5-.6 2.9 1.2 2.7-2.1 2 .1 2.9-2.8.9-1.5 2.5-2.9-.6-2.7 1.2-2-2.1-2.9.1-.9-2.8-2.5-1.5.6-2.9L1.6 12l2.1-2-.1-2.9 2.8-.9L7.9 3.7l2.9.6z" />
    <path d="M7.8 12.3l2.8 2.8 5.6-5.8" fill="none" stroke="var(--gd-seal-ink, #000)" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

/** A small seal beside a name; `label` adds the words. Renders nothing for an unverified wallet. */
export function HumanBadge({ owner, label = false, size = 15 }: { owner: string | null | undefined; label?: boolean; size?: number }) {
  const yes = useIsHuman(owner);
  if (!yes) return null;
  return (
    <span className={`gd-human${label ? ' lb' : ''}`} title="Verified human with World ID" aria-label="Verified human">
      <Seal s={size} />{label && <span>human</span>}
    </span>
  );
}
