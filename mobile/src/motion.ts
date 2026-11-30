// Motion tokens for the app (see the fluid-motion skill). Strong ease-out by default, in-out for
// on-screen moves, an iOS-like curve for sheets, and Apple-style springs (duration ≈ response,
// dampingRatio 1 = no overshoot). Every animation in the app uses these.

import { Easing, makeMutable, ReduceMotion } from 'react-native-reanimated';

export const ease = {
  out: Easing.bezier(0.23, 1, 0.32, 1),
  inOut: Easing.bezier(0.77, 0, 0.175, 1),
  drawer: Easing.bezier(0.32, 0.72, 0, 1),
};

export const dur = { press: 120, fast: 160, base: 220, sheet: 380, screen: 400 } as const;

export const spring = {
  /** Indicators, layout moves: no overshoot. */
  move: { duration: 380, dampingRatio: 1, reduceMotion: ReduceMotion.System },
  /** Sheets and trays rising or settling. */
  sheet: { duration: 380, dampingRatio: 0.9, reduceMotion: ReduceMotion.System },
  /** After a flick that carried momentum. */
  flick: { duration: 420, dampingRatio: 0.82, reduceMotion: ReduceMotion.System },
  /** Small, quick state changes (the tab bar compacting). */
  snappy: { duration: 280, dampingRatio: 1, reduceMotion: ReduceMotion.System },
} as const;

/** 0 = full tab bar, 1 = compact. Screens drive it from their scroll; the bar reads it. */
export const barCompact = makeMutable(0);
