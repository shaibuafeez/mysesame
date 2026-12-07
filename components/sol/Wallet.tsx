'use client';

// The Solana wallet, through Wallet Standard: Phantom, Solflare, Backpack and any other wallet that
// registers itself show up on their own, with no adapter per wallet. The wallet signs; nothing here
// ever sees a key. Remembers the last wallet used so a returning visitor reconnects silently.
//
// This reads the Wallet Standard registry directly instead of through @wallet-standard/react: one
// badly built extension (a wallet that registers with no accounts list) crashed that hook and took
// the whole page down with it. Here a malformed wallet is skipped and everything else still works.

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { getWallets } from '@wallet-standard/app';
import type { Wallet, WalletAccount } from '@wallet-standard/base';
import { SolanaSignMessage, SolanaSignTransaction } from '@solana/wallet-standard-features';
import { SOLANA_CHAIN, short } from '@/lib/sol/config';
import { useEmbedded } from './Embedded';

const LAST = 'sesame_wallet';

interface Ctx {
  /** How this person is signed in: an account made for them by email/Google/Apple, or a wallet app. */
  kind: 'account' | 'wallet' | null;
  wallets: Wallet[];
  wallet: Wallet | null;
  account: WalletAccount | null;
  address: string | null;
  connecting: boolean;
  connect(w: Wallet, opts?: { silent?: boolean }): Promise<void>;
  /** Stops waiting on a wallet popup that never answered. */
  cancelConnect(): void;
  disconnect(): Promise<void>;
  /** Signs a serialized transaction (raw bytes) and returns the signed bytes. */
  signTransaction(tx: Uint8Array): Promise<Uint8Array>;
  signMessage(msg: Uint8Array): Promise<Uint8Array>;
}

const WalletCtx = createContext<Ctx | null>(null);

/** A wallet we can use: well formed, on Solana mainnet, able to connect and sign. Any wallet that
 *  throws while being inspected is treated as unusable rather than allowed to break the page. */
function usable(w: Wallet): boolean {
  try {
    return typeof w.name === 'string' && Array.isArray(w.accounts) && Array.isArray(w.chains) && !!w.features
      && w.chains.includes(SOLANA_CHAIN) && 'standard:connect' in w.features && SolanaSignTransaction in w.features;
  } catch { return false; }
}

const solAccount = (w: Wallet | null): WalletAccount | null => {
  if (!w) return null;
  try {
    const list = Array.isArray(w.accounts) ? w.accounts : [];
    return list.find((a) => Array.isArray(a?.chains) && a.chains.includes(SOLANA_CHAIN)) ?? list[0] ?? null;
  } catch { return null; }
};

/** Every usable wallet, kept current as extensions register, unregister or switch accounts. */
function useSolanaWallets(): [Wallet[], number] {
  const [state, setState] = useState<[Wallet[], number]>([[], 0]);
  useEffect(() => {
    let reg: ReturnType<typeof getWallets>;
    try { reg = getWallets(); } catch { return; }
    let n = 0;
    const offs = new Map<Wallet, () => void>();
    const refresh = () => {
      let list: Wallet[] = [];
      try { list = reg.get().filter(usable); } catch { /* keep none */ }
      for (const w of list) {
        if (offs.has(w)) continue;
        try {
          const ev = (w.features as any)['standard:events'];
          offs.set(w, ev?.on ? ev.on('change', refresh) : () => {});
        } catch { offs.set(w, () => {}); }
      }
      setState([list, ++n]);
    };
    refresh();
    const a = reg.on('register', refresh);
    const b = reg.on('unregister', refresh);
    return () => { a(); b(); for (const off of offs.values()) { try { off(); } catch { /* fine */ } } };
  }, []);
  return state;
}

export function SolanaWalletProvider({ children }: { children: ReactNode }) {
  const [wallets, version] = useSolanaWallets();
  const [name, setName] = useState<string | null>(null);
  const [connecting, setConnecting] = useState(false);
  const wallet = wallets.find((w) => w.name === name) ?? null;
  const account = solAccount(wallet);
  void version; // a change event re-renders so the account above is read fresh

  // A wallet popup that is closed, blocked or never opens leaves connect() pending forever, so every
  // attempt has a deadline, and only the latest attempt may change state. A silent reconnect never
  // shows "Connecting…": the page stays usable while it runs in the background.
  const attempt = useRef(0);
  const connect = useCallback(async (w: Wallet, opts: { silent?: boolean } = {}) => {
    const f = (w.features as any)['standard:connect'];
    const id = ++attempt.current;
    if (!opts.silent) setConnecting(true);
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        f.connect(opts.silent ? { silent: true } : undefined),
        new Promise((_, no) => { timer = setTimeout(() => no(new Error('timeout')), opts.silent ? 8000 : 60000); }),
      ]);
      if (id !== attempt.current) return;
      if (!solAccount(w)) throw new Error(opts.silent ? 'silent' : 'no-account');
      setName(w.name);
      try { localStorage.setItem(LAST, w.name); } catch { /* private window */ }
    } finally {
      clearTimeout(timer);
      if (id === attempt.current) setConnecting(false);
    }
  }, []);

  const cancelConnect = useCallback(() => { attempt.current++; setConnecting(false); }, []);

  const disconnect = useCallback(async () => {
    if (wallet) {
      try { await (wallet.features as any)['standard:disconnect']?.disconnect(); } catch { /* the wallet may not support it */ }
    }
    setName(null);
    try { localStorage.removeItem(LAST); } catch { /* fine */ }
  }, [wallet]);

  // Reconnect silently to the wallet used last time, once it has registered.
  const tried = useRef(false);
  useEffect(() => {
    if (tried.current || name) return;
    let last: string | null = null;
    try { last = localStorage.getItem(LAST); } catch { /* fine */ }
    const w = last ? wallets.find((x) => x.name === last) : null;
    if (!w) return;
    tried.current = true;
    void connect(w, { silent: true }).catch(() => {});
  }, [wallets, name, connect]);

  const signTransaction = useCallback(async (tx: Uint8Array) => {
    if (!wallet || !account) throw new Error('Connect a Solana wallet first.');
    const f = (wallet.features as any)[SolanaSignTransaction];
    const [out] = await f.signTransaction({ account, transaction: tx, chain: SOLANA_CHAIN });
    return out.signedTransaction as Uint8Array;
  }, [wallet, account]);

  const signMessage = useCallback(async (msg: Uint8Array) => {
    if (!wallet || !account) throw new Error('Connect a Solana wallet first.');
    const f = (wallet.features as any)[SolanaSignMessage];
    if (!f) throw new Error(`${wallet.name} cannot sign messages.`);
    const [out] = await f.signMessage({ account, message: msg });
    return out.signature as Uint8Array;
  }, [wallet, account]);

  // Someone signed in with email, Google or Apple uses the account made for them; it takes
  // precedence over a wallet app, which stays available to anyone who prefers one.
  const emb = useEmbedded();
  const embAddress = emb?.signedIn ? emb.address : null;
  // Development only: localStorage['sesame.dev.wallet'] stands in for a signed-in wallet, so the
  // live flows can be tested in a headless browser. It cannot sign, and a production build skips it.
  const [devAddr, setDevAddr] = useState<string | null>(null);
  useEffect(() => {
    if (process.env.NODE_ENV !== 'development') return;
    const t = setTimeout(() => { try { setDevAddr(localStorage.getItem('sesame.dev.wallet')); } catch { /* private mode */ } }, 0);
    return () => clearTimeout(t);
  }, []);
  const noSign = async (): Promise<never> => { throw new Error('The test wallet cannot sign.'); };
  const value: Ctx = devAddr
    ? { kind: 'account', wallets, wallet: null, account: null, address: devAddr, connecting: false, connect, cancelConnect, disconnect, signTransaction: noSign, signMessage: noSign }
    : embAddress && emb
    ? { kind: 'account', wallets, wallet: null, account: null, address: embAddress, connecting: false, connect, cancelConnect, disconnect: emb.signOut, signTransaction: emb.signTransaction, signMessage: emb.signMessage }
    : { kind: account ? 'wallet' : null, wallets, wallet, account, address: account?.address ?? null, connecting, connect, cancelConnect, disconnect, signTransaction, signMessage };
  return <WalletCtx.Provider value={value}>{children}</WalletCtx.Provider>;
}

export function useSolWallet(): Ctx {
  const c = useContext(WalletCtx);
  if (!c) throw new Error('useSolWallet outside SolanaWalletProvider');
  return c;
}

const connectError = (e: unknown, name: string) => {
  const m = String(e instanceof Error ? e.message : e);
  if (/reject|cancel|denied|declined|closed/i.test(m)) return 'Cancelled in your wallet.';
  if (m === 'timeout') return `${name} did not answer. Open ${name}, unlock it, then try again.`;
  if (m === 'no-account') return `${name} has no Solana account open. Switch to one, then try again.`;
  return `${name} could not connect. Unlock it and try again.`;
};

/** The connect pill. With one wallet installed it connects in one tap; with several it lists them.
 *  While a wallet popup is open the pill says so, and tapping it again stops waiting. */
export function ConnectWallet({ label = 'Connect wallet', className = '' }: { label?: string; className?: string }) {
  const { wallets, address, wallet, connecting, connect, cancelConnect, disconnect } = useSolWallet();
  const [open, setOpen] = useState(false);
  const [err, setErr] = useState('');
  const [mine, setMine] = useState<string | null>(null);
  const wrap = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open && !err) return;
    const off = (e: PointerEvent) => { if (!wrap.current?.contains(e.target as Node)) { setOpen(false); setErr(''); } };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); setErr(''); } };
    document.addEventListener('pointerdown', off);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', off); document.removeEventListener('keydown', esc); };
  }, [open, err]);

  const go = async (w: Wallet) => {
    setErr(''); setMine(w.name);
    try { await connect(w); setOpen(false); }
    catch (e) { setErr(connectError(e, w.name)); setOpen(true); }
    finally { setMine(null); }
  };

  if (address) {
    return (
      <div className={`sw-wrap ${className}`} ref={wrap}>
        <button type="button" className="sw-pill on" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
          {wallet?.icon && <img src={wallet.icon} alt="" width={18} height={18} />}<span className="mono">{short(address)}</span>
        </button>
        {open && (
          <div className="sw-menu" role="menu">
            <button type="button" role="menuitem" onClick={() => { void navigator.clipboard?.writeText(address); setOpen(false); }}>Copy address</button>
            <button type="button" role="menuitem" onClick={() => { void disconnect(); setOpen(false); }}>Disconnect</button>
          </div>
        )}
      </div>
    );
  }

  const waiting = connecting && mine;
  const onPill = () => {
    if (connecting) { cancelConnect(); setMine(null); setOpen(false); return; }
    if (wallets.length === 1) { void go(wallets[0]); return; }
    setErr(''); setOpen((o) => !o);
  };
  return (
    <div className={`sw-wrap ${className}`} ref={wrap}>
      <button type="button" className={`sw-pill${waiting ? ' wait' : ''}`} onClick={onPill} aria-expanded={open} aria-busy={!!waiting}>
        {waiting ? <><i className="sw-spin" aria-hidden />Approve in {mine}<span className="sw-x">Cancel</span></> : label}
      </button>
      {(open || err) && (
        <div className="sw-menu" role="menu">
          {wallets.length === 0 ? (
            <p className="sw-none">No Solana wallet found. Install <a href="https://phantom.com" target="_blank" rel="noreferrer">Phantom</a>, <a href="https://solflare.com" target="_blank" rel="noreferrer">Solflare</a> or <a href="https://backpack.app" target="_blank" rel="noreferrer">Backpack</a>, then refresh.</p>
          ) : wallets.map((w) => (
            <button key={w.name} type="button" role="menuitem" disabled={!!waiting} onClick={() => void go(w)}>
              {w.icon && <img src={w.icon} alt="" width={20} height={20} />}{w.name}
            </button>
          ))}
          {err && <p className="sw-err" role="alert">{err}</p>}
        </div>
      )}
    </div>
  );
}
