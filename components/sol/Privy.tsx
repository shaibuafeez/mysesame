'use client';

// Sign-in with email, Google or Apple through Privy (components/sol/PrivyInner.tsx). Privy is
// loaded after the page has shown, not before: the board renders at once, and the account appears
// a moment later. Until then usePrivyPending() is true, so screens can hold a quiet placeholder
// instead of flashing "Sign in" at someone who is already signed in.
//
// With no NEXT_PUBLIC_PRIVY_APP_ID the app renders without Privy and offers wallet apps only.

import dynamic from 'next/dynamic';
import { useEffect, useState, type ReactNode } from 'react';
import { EmbeddedCtx, EmbeddedPendingCtx, type Embedded } from './Embedded';

const APP_ID = process.env.NEXT_PUBLIC_PRIVY_APP_ID;
const PrivyInner = dynamic(() => import('./PrivyInner'), { ssr: false });

export function PrivyRoot({ children }: { children: ReactNode }) {
  const [value, setValue] = useState<Embedded | null>(null);
  // Never wait forever: if Privy cannot start (a blocked domain, a network error), stop waiting.
  const [gaveUp, setGaveUp] = useState(false);
  useEffect(() => { const t = setTimeout(() => setGaveUp(true), 8000); return () => clearTimeout(t); }, []);
  const pending = !!APP_ID && !value?.ready && !gaveUp;
  return (
    <EmbeddedPendingCtx.Provider value={pending}>
      <EmbeddedCtx.Provider value={value}>
        {children}
        {APP_ID && <PrivyInner onValue={setValue} />}
      </EmbeddedCtx.Provider>
    </EmbeddedPendingCtx.Provider>
  );
}
