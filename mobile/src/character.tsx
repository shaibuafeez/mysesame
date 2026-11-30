// A bettor as a cartoon character drawn from their wallet address, exactly as on the website:
// the same address always gets the same face, with only friendly expressions. "Adventurer" by
// Lisa Wischofsky, CC BY 4.0, via DiceBear.

import { createAvatar } from '@dicebear/core';
import * as adventurer from '@dicebear/adventurer';
import { memo, useMemo } from 'react';
import { SvgXml } from 'react-native-svg';

const MOUTHS = ['variant01', 'variant02', 'variant22', 'variant23', 'variant25', 'variant26', 'variant27', 'variant28', 'variant29', 'variant30'];
const BROWS = ['variant03', 'variant04', 'variant05', 'variant06', 'variant08', 'variant09', 'variant10', 'variant11', 'variant12', 'variant13', 'variant14', 'variant15'];
const BG = ['F6D9C8', 'D8E6F0', 'E3EBD3', 'F1E0F0', 'FBE8B8', 'D9E8E3', 'EADFD3', 'E4E0F5'];
const cache = new Map<string, string>();

function svgFor(owner: string): string {
  let s = cache.get(owner);
  if (!s) {
    s = createAvatar(adventurer, {
      seed: owner, radius: 50, backgroundColor: BG,
      mouth: MOUTHS as never, eyebrows: BROWS as never, glassesProbability: 12, featuresProbability: 20, earringsProbability: 18,
    }).toString();
    cache.set(owner, s);
  }
  return s;
}

export const Character = memo(function Character({ owner, size = 40 }: { owner: string; size?: number }) {
  const xml = useMemo(() => svgFor(owner), [owner]);
  return <SvgXml xml={xml} width={size} height={size} />;
});
