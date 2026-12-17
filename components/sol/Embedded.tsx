'use client';

// The account a person gets by signing in with email, Google or Apple. Underneath it is a Solana
// wallet that Privy creates and keeps for them, so they never install an app or see a seed phrase.
// This file holds only the shape and the hook; components/sol/Privy.tsx fills it in when the app
// has a Privy App ID. Without one, the value is null and the app offers wallet apps only.

import { createContext, useContext } from 'react';

export type OtpStep = 'idle' | 'sending' | 'code' | 'checking' | 'done' | 'error';

export interface Embedded {
  /** Privy has loaded and knows whether someone is signed in. */
  ready: boolean;
  signedIn: boolean;
  /** The Solana address of the signed-in person's account, once it exists. */
  address: string | null;
  /** What to call the account in the menu: their email, or "Google account". */
  label: string | null;
  otp: OtpStep;
  otpError: string | null;
  sendCode(email: string): Promise<void>;
  checkCode(code: string): Promise<void>;
  oauth(provider: 'google' | 'apple'): Promise<void>;
  signOut(): Promise<void>;
  signTransaction(tx: Uint8Array): Promise<Uint8Array>;
  signMessage(msg: Uint8Array): Promise<Uint8Array>;
  /** Opens card / Apple Pay funding for this account, in the asset's own units (dollars for USDC,
   *  SOL for SOL). Rejects if the person leaves, or if funding is not turned on for the app. */
  fund(asset: 'SOL' | 'USDC', amount: number): Promise<void>;
}

export const EmbeddedCtx = createContext<Embedded | null>(null);

export const useEmbedded = () => useContext(EmbeddedCtx);

/** True while a saved session may still sign someone in: hold a placeholder, not "Sign in". */
export const EmbeddedPendingCtx = createContext(false);
export const usePrivyPending = () => useContext(EmbeddedPendingCtx);

/** True while sign-in itself is loading, whatever started it (a saved session or a tap on Sign in). */
export const EmbeddedLoadingCtx = createContext(false);
export const usePrivyLoading = () => useContext(EmbeddedLoadingCtx);
