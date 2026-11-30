'use client';

// Sign-in with email, Google or Apple through Privy. Each person gets a Solana wallet that Privy
// creates and keeps for them; it signs Jupiter's orders exactly as a wallet app would, so nothing
// about trading changes. Our own screens are the only confirmation (Privy's wallet popups are off):
// the order ticket already shows the amount, the price and what it pays, and needs a tap.
//
// With no NEXT_PUBLIC_PRIVY_APP_ID the app renders without Privy and offers wallet apps only.

import { memo, useCallback, useEffect, useMemo, useRef } from 'react';
import { PrivyProvider, useLoginWithEmail, useLoginWithOAuth, usePrivy } from '@privy-io/react-auth';
import { useCreateWallet, useFundWallet, useSignMessage, useSignTransaction, useWallets } from '@privy-io/react-auth/solana';
import { createSolanaRpc, createSolanaRpcSubscriptions } from '@solana/kit';
import { RPC_URL, SOLANA_CHAIN } from '@/lib/sol/config';
import type { Embedded, OtpStep } from './Embedded';

const APP_ID = process.env.NEXT_PUBLIC_PRIVY_APP_ID;

const plainAuthError = (e: unknown) => {
  const m = String(e instanceof Error ? e.message : e ?? '');
  if (/invalid.*code|incorrect|wrong/i.test(m)) return 'That code did not match. Check the email and try again.';
  if (/expired/i.test(m)) return 'That code has expired. Send a new one.';
  if (/too many|rate/i.test(m)) return 'Too many tries. Wait a minute, then send a new code.';
  if (/email/i.test(m) && /invalid/i.test(m)) return 'That email address does not look right.';
  return 'Something went wrong signing in. Try again.';
};

function Bridge({ onValue }: { onValue: (v: Embedded) => void }) {
  const { ready, authenticated, user, logout } = usePrivy();
  const { wallets } = useWallets();
  const { signTransaction: privySign } = useSignTransaction();
  const { signMessage: privySignMessage } = useSignMessage();
  const { fundWallet } = useFundWallet();
  const { state: emailState, sendCode, loginWithCode } = useLoginWithEmail();
  const { initOAuth } = useLoginWithOAuth();

  // The account Privy made for this person (not a wallet app they may also have linked).
  const address = useMemo(() => {
    const acct = user?.linkedAccounts?.find((a) => a.type === 'wallet' && 'walletClientType' in a && a.walletClientType === 'privy' && 'chainType' in a && a.chainType === 'solana');
    return acct && 'address' in acct ? (acct.address as string) : null;
  }, [user]);
  const wallet = useMemo(() => wallets.find((w) => w.address === address) ?? null, [wallets, address]);

  // Privy only creates the account's wallet by itself when people sign in through Privy's own
  // window. Our sign-in sheet uses Privy's code and Google/Apple calls directly, and for those Privy
  // creates nothing (docs: "Automatic wallet creation only applies to login via the Privy modal"),
  // so a new person would sit on "Setting up your account" forever. Create it once, here.
  const { createWallet } = useCreateWallet();
  const creating = useRef(false);
  useEffect(() => {
    if (!ready || !authenticated || !user || address || creating.current) return;
    creating.current = true;
    createWallet()
      .catch((e) => { if (!/already/i.test(String(e?.message ?? e))) console.warn('[privy] wallet setup failed', e); })
      .finally(() => { creating.current = false; });
  }, [ready, authenticated, user, address, createWallet]);
  const label = user?.email?.address ?? (user?.google ? 'Google account' : user?.apple ? 'Apple account' : null);

  const otp: OtpStep = (() => {
    switch (emailState.status) {
      case 'sending-code': return 'sending';
      case 'awaiting-code-input': return 'code';
      case 'submitting-code': return 'checking';
      case 'done': return 'done';
      case 'error': return 'error';
      default: return 'idle';
    }
  })();
  const otpError = emailState.status === 'error' ? plainAuthError(emailState.error) : null;

  const need = useCallback(() => {
    if (!wallet) throw new Error('Your account is still being set up. Try again in a moment.');
    return wallet;
  }, [wallet]);

  const value = useMemo<Embedded>(() => ({
    ready,
    signedIn: authenticated,
    address: authenticated ? address : null,
    label,
    otp,
    otpError,
    sendCode: (e) => sendCode({ email: e }),
    checkCode: (code) => loginWithCode({ code }),
    oauth: (provider) => initOAuth({ provider }),
    signOut: () => logout(),
    signTransaction: async (tx) => {
      const out = await privySign({ transaction: tx, wallet: need(), chain: SOLANA_CHAIN, options: { uiOptions: { showWalletUIs: false } } });
      return out.signedTransaction;
    },
    signMessage: async (msg) => (await privySignMessage({ message: msg, wallet: need(), options: { uiOptions: { showWalletUIs: false } } })).signature,
    fund: async (asset, amount) => {
      if (!address) throw new Error('Sign in first.');
      await fundWallet({ address, options: { chain: SOLANA_CHAIN, asset: asset === 'SOL' ? 'native-currency' : 'USDC', amount: String(amount) } });
    },
  }), [ready, authenticated, address, label, otp, otpError, sendCode, loginWithCode, initOAuth, logout, privySign, privySignMessage, fundWallet, need]);

  useEffect(() => { onValue(value); }, [value, onValue]);
  return null;
}

/** Loaded after the page shows (components/sol/Privy.tsx): Privy and its wallet code are about
 *  300 KB compressed, and nobody should wait for them just to look at the board. */
// memo: the root re-renders each time this reports a new value; without it, that re-render would
// reach Privy again and report again, forever.
export default memo(function PrivyInner({ onValue }: { onValue: (v: Embedded) => void }) {
  const rpcs = useMemo(() => ({
    [SOLANA_CHAIN]: {
      rpc: createSolanaRpc(RPC_URL),
      rpcSubscriptions: createSolanaRpcSubscriptions(RPC_URL.replace(/^http/, 'ws')),
      blockExplorerUrl: 'https://solscan.io',
    },
  }), []);
  if (!APP_ID) return null;
  return (
    <PrivyProvider
      appId={APP_ID}
      config={{
        loginMethods: ['email', 'google', 'apple'],
        appearance: { theme: 'light', accentColor: '#121110', walletChainType: 'ethereum-and-solana', showWalletLoginFirst: false, landingHeader: 'Sign in to Sesame' },
        embeddedWallets: { solana: { createOnLogin: 'all-users' }, ethereum: { createOnLogin: 'off' }, showWalletUIs: false },
        solana: { rpcs },
      }}
    >
      <Bridge onValue={onValue} />
    </PrivyProvider>
  );
});
