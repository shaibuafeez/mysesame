'use client';

// Sign-in with email, Google or Apple through Privy (components/sol/PrivyInner.tsx). Privy brings
// about 2 MB of its own JavaScript (its sign-in frame), so it loads only when it is needed: at once
// for someone with a saved session or coming back from Google or Apple, otherwise the moment
// someone reaches for Sign in (wantPrivy). A first visit never downloads it. While a saved session
// is loading, usePrivyPending() is true, so screens hold a quiet placeholder instead of flashing
// "Sign in" at someone who is already signed in.
//
// With no NEXT_PUBLIC_PRIVY_APP_ID the app renders without Privy and offers wallet apps only.

import dynamic from 'next/dynamic';
import { useEffect, useState, type ReactNode } from 'react';
import { EmbeddedCtx, EmbeddedLoadingCtx, EmbeddedPendingCtx, type Embedded } from './Embedded';

const APP_ID = process.env.NEXT_PUBLIC_PRIVY_APP_ID;
const PrivyInner = dynamic(() => import('./PrivyInner'), { ssr: false });

const NEED = 'sesame:privy';
/** Loads sign-in now: called when someone opens (or reaches for) Sign in. */
export const wantPrivy = () => { if (typeof window !== 'undefined') window.dispatchEvent(new Event(NEED)); };

/** A saved Privy session on this device, or a Google or Apple sign-in coming back to the page. */
function hasSession(): boolean {
  try {
    const keys = /^privy:(token|refresh_token|id_token|pat|state_code|code_verifier|headless_oauth)$/;
    for (const st of [window.localStorage, window.sessionStorage]) for (let i = 0; i < st.length; i++) if (keys.test(st.key(i) ?? '')) return true;
    if (/(?:^|;\s*)privy-(token|session|refresh-token|id-token)=/.test(document.cookie)) return true;
    if (/[?&]privy_oauth_/.test(window.location.search)) return true;
  } catch { return true; /* storage blocked: load it, as before */ }
  return false;
}

export function PrivyRoot({ children }: { children: ReactNode }) {
  const [value, setValue] = useState<Embedded | null>(null);
  // Why sign-in is loading: a saved session (someone may be signed in), or a tap on Sign in.
  // null until the page knows (after the first render), held as "pending" so nobody signed in sees "Sign in".
  const [why, setWhy] = useState<'session' | 'asked' | 'no' | null>(null);
  useEffect(() => {
    const on = () => setWhy((w) => (w === 'session' ? w : 'asked'));
    window.addEventListener(NEED, on);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reads this device's storage, which the server cannot.
    setWhy((w) => w ?? (hasSession() ? 'session' : 'no'));
    return () => window.removeEventListener(NEED, on);
  }, []);
  const want = why === 'session' || why === 'asked';
  // Never wait forever: if Privy cannot start (a blocked domain, a network error), stop waiting.
  const [gaveUp, setGaveUp] = useState(false);
  useEffect(() => { if (!want) return; const t = setTimeout(() => setGaveUp(true), 8000); return () => clearTimeout(t); }, [want]);
  const ready = !!value?.ready || gaveUp;
  // "Pending" holds the header's place only while a saved session may still sign someone in. A tap on
  // Sign in is not pending: the button stays put, and its sheet shows the loading (usePrivyLoading).
  const pending = !!APP_ID && (why === null || why === 'session') && !ready;
  const loading = !!APP_ID && want && !ready;
  return (
    <EmbeddedPendingCtx.Provider value={pending}>
      <EmbeddedLoadingCtx.Provider value={loading}>
        <EmbeddedCtx.Provider value={value}>
          {children}
          {APP_ID && want && <PrivyInner onValue={setValue} />}
        </EmbeddedCtx.Provider>
      </EmbeddedLoadingCtx.Provider>
    </EmbeddedPendingCtx.Provider>
  );
}
