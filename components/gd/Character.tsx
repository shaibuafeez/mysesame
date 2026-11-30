'use client';

// A bettor as a cartoon character, drawn from their wallet address: the same address always gets
// the same face, hair and colours. Used where people are the subject (the leaderboard and a
// bettor's record). The style ("Adventurer" by Lisa Wischofsky, CC BY 4.0, via DiceBear) is about
// 400 KB, so it loads the first time a character is drawn, not with the page; until then a soft
// disc holds the space.
//
// Only friendly expressions: smiling mouths, and none of the heavy angry brows.

import { useEffect, useState } from 'react';

const MOUTHS = ['variant01', 'variant02', 'variant22', 'variant23', 'variant25', 'variant26', 'variant27', 'variant28', 'variant29', 'variant30'];
const BROWS = ['variant03', 'variant04', 'variant05', 'variant06', 'variant08', 'variant09', 'variant10', 'variant11', 'variant12', 'variant13', 'variant14', 'variant15'];
/** Backgrounds from the paper palette, so a podium of characters reads as one set. */
const BG = ['F6D9C8', 'D8E6F0', 'E3EBD3', 'F1E0F0', 'FBE8B8', 'D9E8E3', 'EADFD3', 'E4E0F5'];

type Draw = (owner: string) => string;
let loading: Promise<Draw> | null = null;
const load = () => (loading ??= Promise.all([import('@dicebear/core'), import('@dicebear/adventurer')]).then(([core, style]) => (owner: string) =>
  core.createAvatar(style, {
    seed: owner, radius: 50, backgroundColor: BG,
    mouth: MOUTHS as never, eyebrows: BROWS as never, glassesProbability: 12, featuresProbability: 20, earringsProbability: 18,
  }).toDataUri()));

const drawn = new Map<string, string>();

export default function Character({ owner, size = 36, ring }: { owner: string; size?: number; ring?: boolean }) {
  const [got, setGot] = useState<{ owner: string; uri: string } | null>(null);
  const uri = drawn.get(owner) ?? (got?.owner === owner ? got.uri : null);
  useEffect(() => {
    if (drawn.has(owner)) return;
    let dead = false;
    void load().then((draw) => {
      const u = draw(owner);
      drawn.set(owner, u);
      if (!dead) setGot({ owner, uri: u });
    });
    return () => { dead = true; };
  }, [owner]);
  const cls = `gd-av gd-char${ring ? ' halo' : ''}`;
  // eslint-disable-next-line @next/next/no-img-element -- a generated data: URI; next/image adds nothing here.
  return uri ? <img className={cls} src={uri} width={size} height={size} alt="" aria-hidden /> : <span className={`${cls} wait`} style={{ width: size, height: size }} aria-hidden />;
}
