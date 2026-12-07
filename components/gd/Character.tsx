'use client';

// A bettor as a drawn person, made from their wallet address: the same address always gets the
// same face, everywhere. The style is "Notionists" by Zoish (CC0, via DiceBear), the head and
// shoulders zoomed so the face fills a circle on sand. Never a photo of a real face. The style
// loads the first time a face is drawn, not with the page; until then the sand disc holds the space.

import { useEffect, useState } from 'react';

type Draw = (owner: string) => string;
let loading: Promise<Draw> | null = null;
const load = () => (loading ??= Promise.all([import('@dicebear/core'), import('@dicebear/notionists')]).then(([core, style]) => (owner: string) =>
  core.createAvatar(style, { seed: owner || 'someone' }).toDataUri()));

const drawn = new Map<string, string>();

function useFace(owner: string): string | null {
  const [got, setGot] = useState<{ owner: string; uri: string } | null>(null);
  const uri = drawn.get(owner) ?? (got?.owner === owner ? got.uri : null);
  useEffect(() => {
    if (drawn.has(owner)) return;
    let dead = false;
    void load().then((draw) => {
      const u = draw(owner);
      drawn.set(owner, u);
      if (drawn.size > 400) drawn.delete(drawn.keys().next().value as string);
      if (!dead) setGot({ owner, uri: u });
    });
    return () => { dead = true; };
  }, [owner]);
  return uri;
}

/** One person in a circle `size` pixels across. */
export default function Character({ owner, size = 36, ring }: { owner: string; size?: number; ring?: boolean }) {
  const uri = useFace(owner);
  // The zoom is in percent (gd.css), so a circle that a layout resizes still frames the face.
  return (
    <span className={`gd-av gd-char${ring ? ' halo' : ''}${uri ? '' : ' wait'}`} style={{ width: size, height: size }} aria-hidden>
      {/* eslint-disable-next-line @next/next/no-img-element -- a generated data: URI; next/image adds nothing here. */}
      {uri && <img src={uri} alt="" />}
    </span>
  );
}

/** A person filling a picture card: head and shoulders standing on the card's bottom edge. */
export function CharacterArt({ owner, width, height }: { owner: string; width: number; height: number }) {
  const uri = useFace(owner);
  const z = width * 1.18;
  // eslint-disable-next-line @next/next/no-img-element -- a generated data: URI; next/image adds nothing here.
  return uri ? <img className="gd-char-art" src={uri} alt="" aria-hidden width={z} height={z} style={{ left: (width - z) / 2, top: height - z + width * 0.04 }} /> : null;
}
