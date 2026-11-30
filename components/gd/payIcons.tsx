// Marks for the ways to add money: the USDC coin, the Solana mark, card networks and Apple Pay.
// Drawn inline so they render instantly and never depend on someone else's image host.

import { useId } from 'react';

export function UsdcIcon({ size = 24 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden>
      <circle cx="16" cy="16" r="16" fill="#2775CA" />
      <path d="M11.2 8.6a9 9 0 000 14.8M20.8 8.6a9 9 0 010 14.8" fill="none" stroke="#FFFFFF" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M18.6 13.2c-.3-1.2-1.3-1.9-2.6-1.9-1.6 0-2.7.8-2.7 2 0 1.3 1 1.8 2.8 2.2 1.9.4 2.9 1 2.9 2.4 0 1.3-1.2 2.2-3 2.2-1.6 0-2.8-.8-3-2.1M16 9.6v1.7M16 20.6v1.8" fill="none" stroke="#FFFFFF" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
}

export function SolanaIcon({ size = 24, round = false }: { size?: number; round?: boolean }) {
  const id = useId();
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden>
      <defs>
        <linearGradient id={id} x1="4" y1="27" x2="28" y2="5" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#9945FF" />
          <stop offset="1" stopColor="#14F195" />
        </linearGradient>
      </defs>
      {round && <circle cx="16" cy="16" r="16" fill="#000000" />}
      <g fill={`url(#${id})`} transform={round ? 'translate(5.5 6.5) scale(.66)' : undefined}>
        <path d="M8 6h21l-4.5 4.5H3.5z" />
        <path d="M3.5 13.75h21L29 18.25H8z" />
        <path d="M8 21.5h21L24.5 26H3.5z" />
      </g>
    </svg>
  );
}

export function MastercardMark({ height = 18 }: { height?: number }) {
  return (
    <svg height={height} viewBox="0 0 38 24" aria-hidden>
      <rect width="38" height="24" rx="5" fill="#FFFFFF" />
      <circle cx="15" cy="12" r="7" fill="#EB001B" />
      <circle cx="23" cy="12" r="7" fill="#F79E1B" />
      <path d="M19 6.3a7 7 0 010 11.4 7 7 0 010-11.4z" fill="#FF5F00" />
    </svg>
  );
}

export function VisaMark({ height = 18 }: { height?: number }) {
  return (
    <svg height={height} viewBox="0 0 38 24" aria-hidden>
      <rect width="38" height="24" rx="5" fill="#FFFFFF" />
      <text x="19" y="16.6" textAnchor="middle" fontFamily="Arial, Helvetica, sans-serif" fontSize="11.5" fontWeight="900" fontStyle="italic" fill="#1A1F71" letterSpacing="-.2">VISA</text>
    </svg>
  );
}

export function AppleMark({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <path d="M16.4 12.6c0-2.6 2.1-3.8 2.2-3.9-1.2-1.8-3.1-2-3.7-2-1.6-.2-3.1.9-3.9.9-.8 0-2-.9-3.4-.9-1.7 0-3.3 1-4.2 2.6-1.8 3.1-.5 7.7 1.3 10.2.9 1.2 1.9 2.6 3.2 2.6 1.3-.1 1.8-.8 3.3-.8 1.5 0 2 .8 3.4.8 1.4 0 2.3-1.3 3.1-2.5 1-1.4 1.4-2.8 1.4-2.9 0 0-2.7-1-2.7-4.1zM13.9 5c.7-.9 1.2-2 1-3.2-1 0-2.3.7-3 1.6-.7.8-1.3 2-1.1 3.1 1.2.1 2.3-.6 3.1-1.5z" />
    </svg>
  );
}

export function CardIcon({ size = 34 }: { size?: number }) {
  const id = useId();
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden>
      <defs>
        <linearGradient id={`${id}c`} x1="9" y1="13" x2="14" y2="17" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#F3D58A" />
          <stop offset="1" stopColor="#C89B3C" />
        </linearGradient>
      </defs>
      <circle cx="16" cy="16" r="16" fill="#0A0A0A" />
      <circle cx="16" cy="16" r="15.5" fill="none" stroke="#FFFFFF" strokeOpacity=".14" />
      <rect x="6.5" y="9.5" width="19" height="13" rx="2.6" fill="#FFFFFF" />
      <rect x="9" y="12.6" width="4.6" height="3.6" rx=".9" fill={`url(#${id}c)`} />
      <rect x="9" y="18.6" width="8" height="1.3" rx=".65" fill="#8A8F99" />
      <path d="M20.6 12.9a3 3 0 010 4M22.2 11.8a4.6 4.6 0 010 6.2" fill="none" stroke="#6B707A" strokeWidth=".9" strokeLinecap="round" />
    </svg>
  );
}

export function EthIcon({ size = 24 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden>
      <circle cx="16" cy="16" r="16" fill="#627EEA" />
      <path d="M16.5 5v8.1l6.8 3.1z" fill="#FFFFFF" fillOpacity=".6" />
      <path d="M16.5 5L9.7 16.2l6.8-3.1z" fill="#FFFFFF" />
      <path d="M16.5 21.4V27l6.8-9.4z" fill="#FFFFFF" fillOpacity=".6" />
      <path d="M16.5 27v-5.6l-6.8-3.8z" fill="#FFFFFF" />
      <path d="M16.5 20.1l6.8-3.9-6.8-3.1z" fill="#FFFFFF" fillOpacity=".2" />
      <path d="M9.7 16.2l6.8 3.9v-7z" fill="#FFFFFF" fillOpacity=".6" />
    </svg>
  );
}
