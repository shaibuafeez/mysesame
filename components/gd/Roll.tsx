'use client';

// A number that rolls instead of jumping: each digit is a column of 0-9 that slides to its new
// value, so when a price moves only the digits that changed travel. Non-digits (¢, %, $, commas)
// stay still. Columns are keyed from the right so "9¢" → "10¢" adds a column instead of
// shuffling every digit. Screen readers get the plain text.

const DIGITS = '0123456789';

export function Roll({ text }: { text: string }) {
  const chars = [...text];
  return (
    <span className="gd-roll" aria-label={text} role="text">
      {chars.map((ch, i) => {
        const k = chars.length - i;
        if (!/\d/.test(ch)) return <span key={`s${k}${ch}`} className="ch" aria-hidden>{ch}</span>;
        return (
          <span key={`d${k}`} className="col" aria-hidden>
            <span className="strip" style={{ transform: `translateY(${-Number(ch) * 10}%)` }}>
              {[...DIGITS].map((d) => <span key={d}>{d}</span>)}
            </span>
          </span>
        );
      })}
    </span>
  );
}
