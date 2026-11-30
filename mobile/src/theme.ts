// Sesame's look on iOS, matching the website: warm paper and ink in light, true black in dark.
// The phone's appearance setting picks the theme. Type is the phone's own system
// font (San Francisco); F holds the weights.

import { useColorScheme, type TextStyle } from 'react-native';

const light = {
  dark: false,
  bg: '#F5F3EF', card: '#FFFFFF', soft: '#F7F5F1', track: '#ECE9E3', track2: '#E2DDD5',
  ink: '#121110', ink2: '#6B655C', ink3: '#8A8379', ink4: '#A39C92', ink5: '#C9C3B9',
  line: 'rgba(18,17,16,0.07)', vm: '#E8461F', up: '#1F8A57', dn: '#B8442B',
  onInk: '#FFFFFF', inkbox: '#121110', raise: '#FFFFFF', press: '#EEEAE3',
  glass: 'rgba(255,255,255,0.78)', sheet: 'rgba(255,255,255,0.96)', shadow: '#121110',
};
const dark: typeof light = {
  dark: true,
  bg: '#000000', card: '#141414', soft: '#171717', track: '#2A2A2A', track2: '#333333',
  ink: '#FFFFFF', ink2: '#AEAEB2', ink3: '#8E8E93', ink4: '#6C6C70', ink5: '#48484A',
  line: 'rgba(255,255,255,0.09)', vm: '#FF5B34', up: '#3CC383', dn: '#FF6B4A',
  onInk: '#000000', inkbox: '#1F1F1F', raise: '#2A2A2A', press: '#262626',
  glass: 'rgba(28,28,30,0.82)', sheet: 'rgba(20,20,20,0.97)', shadow: '#000000',
};
export type Theme = typeof light;

export function useTheme(): Theme {
  return useColorScheme() === 'dark' ? dark : light;
}

export const F = {
  display: { fontWeight: '700' },
  displayBold: { fontWeight: '700' },
  displaySemi: { fontWeight: '600' },
  body: { fontWeight: '400' },
  bodyMed: { fontWeight: '500' },
  bodySemi: { fontWeight: '600' },
  bodyBold: { fontWeight: '700' },
} as const satisfies Record<string, TextStyle>;

export const R = { card: 24, tile: 26, pill: 999, btn: 16 } as const;
