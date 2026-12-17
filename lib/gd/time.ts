// One place for clock times and dates. Times travel as UTC everywhere (unix seconds from the
// venues, milliseconds in the browser) and are written in the reader's own timezone, by these
// helpers only, so a game shows the same kickoff on the board, the Feed, the game page and the room.
//
// The server runs on UTC, so while it renders and while the page hydrates, times are written in
// UTC (the HTML and the first browser render must agree). Every component that prints a time calls
// useTz() (useNow() calls it too), which re-renders it in the device's timezone right after.

import { useSyncExternalStore } from 'react';

const noSub = () => () => {};
const utc = () => 'UTC';
let deviceZone: string | null = null;
const device = (): string => {
  if (deviceZone) return deviceZone;
  try { deviceZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch { deviceZone = 'UTC'; }
  return deviceZone;
};

// The zone of the render in progress: set by useTz() at the top of each component that prints a time.
let zone = 'UTC';

/** The timezone to write times in: UTC on the server and while hydrating, the device's own after. */
export function useTz(): string {
  const tz = useSyncExternalStore(noSub, device, utc);
  zone = tz;
  return tz;
}

/** The zone the current render writes times in (see useTz). */
export const tzNow = () => zone;

/** "20:00", 24-hour, for a time in milliseconds. */
export const clock = (ms: number, tz = zone) => new Date(ms).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: tz });
/** "20:00:05". */
export const clockSec = (ms: number, tz = zone) => new Date(ms).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone: tz });
/** "15 Dec", with the year only when asked. */
export const dayMonth = (ms: number, tz = zone, year = false) => new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', ...(year ? { year: 'numeric' } : {}), timeZone: tz });
/** "Tuesday 15 December", with the year only when asked. */
export const longDay = (ms: number, tz = zone, year = false) => new Date(ms).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', ...(year ? { year: 'numeric' } : {}), timeZone: tz });
/** "Wed 16 Dec". */
export const shortDay = (ms: number, tz = zone) => new Date(ms).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: tz });

/** Calendar days from `now` to `ms`, counted in the zone the times are written in. */
export function daysFrom(ms: number, now: number, tz = zone): number {
  const ymd = (t: number) => Date.parse(new Date(t).toLocaleDateString('en-CA', { timeZone: tz }));
  return Math.round((ymd(ms) - ymd(now)) / 86_400_000);
}

/** "Today", "Tomorrow" or "Wed 16 Dec". */
export function dayLabel(ms: number, now: number, tz = zone): string {
  const d = daysFrom(ms, now, tz);
  return d === 0 ? 'Today' : d === 1 ? 'Tomorrow' : shortDay(ms, tz);
}

/** A kickoff from unix seconds: "20:00" today, "Tomorrow 20:00", or "Wed 16 Dec 20:00". */
export function kickoffAt(unix: number | null, now: number, tz = zone): string {
  if (!unix) return '';
  const ms = unix * 1000;
  const t = clock(ms, tz);
  const d = daysFrom(ms, now, tz);
  if (d === 0) return t;
  if (d === 1) return `Tomorrow ${t}`;
  return `${shortDay(ms, tz)} ${t}`;
}

/** The same year as `now`, in the zone the times are written in. */
export const sameYear = (ms: number, now: number, tz = zone) =>
  new Date(ms).toLocaleDateString('en-GB', { year: 'numeric', timeZone: tz }) === new Date(now).toLocaleDateString('en-GB', { year: 'numeric', timeZone: tz });
