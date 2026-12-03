'use client';

// Accounts for people who have never used crypto.
//
// Sign in with email (a 6-digit code), Google or Apple, and an account is set up for you: a Solana
// wallet that Privy keeps, with no app to install and no seed phrase. People who already use a
// wallet app (Phantom, Backpack, Solflare) can still pick it from the same sheet.
//
// Money is shown in dollars. Every bet also needs a little SOL for Solana's network fee and a
// refundable deposit (lib/sol/balance.ts); signed-in accounts top that up from their own dollars
// without asking (lib/sol/feeKeeper.ts), so nobody is ever told to buy SOL.

import Link from 'next/link';
import { useLockScroll } from '@/lib/gd/lockScroll';
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import QRCode from 'qrcode';
import Character from './Character';
import { AppleMark, CardIcon, EthIcon, MastercardMark, SolanaIcon, UsdcIcon, VisaMark } from './payIcons';
import { createPortal } from 'react-dom';
import type { Wallet } from '@wallet-standard/base';
import { useEmbedded, usePrivyPending } from '@/components/sol/Embedded';
import { useSolWallet } from '@/components/sol/Wallet';
import { refreshBalances, SOL_PER_BET, useBalances } from '@/lib/sol/balance';
import { useFeeKeeper } from '@/lib/sol/feeKeeper';
import { short } from '@/lib/sol/config';
import { money } from '@/lib/gd/client';

// ── a sheet: centred card on a laptop, bottom sheet on a phone ──────────────────────────────────

export function Sheet({ label, onClose, children }: { label: string; onClose: () => void; children: ReactNode }) {
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', esc);
    panel.current?.querySelector<HTMLElement>('input, button:not(.gd-x)')?.focus();
    return () => { document.removeEventListener('keydown', esc); };
  }, [onClose]);
  useLockScroll(true, null);
  if (typeof document === 'undefined') return null;
  return createPortal(
    <div className="gd-portal">
      <div className="gd-modal-bg" onPointerDown={onClose} />
      <div className="gd-modal" role="dialog" aria-modal="true" aria-label={label} ref={panel}>
        <span className="gd-handle" aria-hidden />
        <button type="button" className="gd-x" aria-label="Close" onClick={onClose}>×</button>
        {children}
      </div>
    </div>,
    document.body,
  );
}

const Spin = () => <i className="gd-spin" aria-hidden />;

const G = () => (
  <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3 0 5.8 1.1 7.9 3l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" /><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3 0 5.8 1.1 7.9 3l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" /><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" /><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" /></svg>
);
const A = () => (
  <svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor" aria-hidden><path d="M16.4 12.6c0-2.6 2.1-3.8 2.2-3.9-1.2-1.8-3.1-2-3.7-2-1.6-.2-3.1.9-3.9.9-.8 0-2-.9-3.4-.9-1.7 0-3.3 1-4.2 2.6-1.8 3.1-.5 7.7 1.3 10.2.8 1.2 1.8 2.6 3.1 2.5 1.2 0 1.7-.8 3.2-.8s1.9.8 3.2.8c1.3 0 2.2-1.2 3-2.5.9-1.4 1.3-2.7 1.3-2.8 0 0-2.6-1-2.1-4.1zM13.9 5c.7-.8 1.1-1.9 1-3-1 0-2.1.7-2.8 1.5-.6.7-1.2 1.8-1 2.9 1 .1 2.1-.6 2.8-1.4z" /></svg>
);

// ── signing in ──────────────────────────────────────────────────────────────────────────────────

const WalletGlyph = () => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><rect x="3" y="6" width="18" height="13" rx="3" /><path d="M16 12.5h2M3 9.5h13a2 2 0 002-2V6" /></svg>;
const SOLFLARE = /solflare/i;

/** Solflare, first class. Installed: one tap connects it (with its own icon). On a phone without
 *  it: Sesame opens inside Solflare's browser, already connected there. On a computer: get it. */
function SolflareButton({ onDone }: { onDone: () => void }) {
  const { wallets, connect } = useSolWallet();
  const w = wallets.find((x) => SOLFLARE.test(x.name)) ?? null;
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const phone = /iphone|ipad|ipod|android/i.test(navigator.userAgent);
  const go = async () => {
    setErr('');
    if (w) {
      setBusy(true);
      try { await connect(w); onDone(); }
      catch (e) {
        const m = String(e instanceof Error ? e.message : e);
        setErr(/reject|cancel|denied|declined|closed/i.test(m) ? 'Cancelled in Solflare.' : m === 'timeout' ? 'Solflare did not answer. Open it, unlock it, then try again.' : 'Solflare could not connect. Unlock it and try again.');
      } finally { setBusy(false); }
      return;
    }
    if (phone) window.location.href = `https://solflare.com/ul/v1/browse/${encodeURIComponent(window.location.href)}?ref=${encodeURIComponent(window.location.origin)}`;
    else window.open('https://solflare.com/download', '_blank', 'noopener,noreferrer');
  };
  return (
    <>
      <button type="button" className="gd-pill glass wide gd-oauth gd-sf" disabled={busy} onClick={() => void go()}>
        {busy ? <Spin /> : w?.icon ? <img src={w.icon} alt="" width={18} height={18} /> : <WalletGlyph />}
        {w ? 'Continue with Solflare' : phone ? 'Open in Solflare' : 'Get Solflare'}
      </button>
      {err && <p className="gd-note err" role="alert">{err}</p>}
    </>
  );
}

function WalletList({ onDone }: { onDone: () => void }) {
  const { wallets, connect, connecting } = useSolWallet();
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState('');
  // Solflare has its own button above, so it is not listed twice.
  const list = wallets.filter((w) => !/privy/i.test(w.name) && !SOLFLARE.test(w.name));
  const go = async (w: Wallet) => {
    setErr(''); setBusy(w.name);
    try { await connect(w); onDone(); }
    catch (e) {
      const m = String(e instanceof Error ? e.message : e);
      setErr(/reject|cancel|denied|declined|closed/i.test(m) ? 'Cancelled in your wallet app.' : m === 'timeout' ? `${w.name} did not answer. Open it, unlock it, then try again.` : `${w.name} could not connect. Unlock it and try again.`);
    } finally { setBusy(null); }
  };
  if (!list.length) return <p className="gd-note">No other wallet app found in this browser. <a href="https://phantom.com" target="_blank" rel="noreferrer">Phantom</a> and <a href="https://backpack.app" target="_blank" rel="noreferrer">Backpack</a> work too.</p>;
  return (
    <div className="gd-wl">
      {list.map((w) => (
        <button key={w.name} type="button" className="gd-wl-b" disabled={connecting && busy !== w.name} onClick={() => void go(w)}>
          {w.icon && <img src={w.icon} alt="" width={22} height={22} />}<span>{w.name}</span>{busy === w.name && <Spin />}
        </button>
      ))}
      {err && <p className="gd-note err" role="alert">{err}</p>}
    </div>
  );
}

function SignInSheet({ onClose }: { onClose: () => void }) {
  const emb = useEmbedded();
  const pending = usePrivyPending();
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [walletsPick, setWallets] = useState<boolean | null>(null);
  // Until the person chooses, the wallet list is open only when email sign-in is not available.
  const wallets = walletsPick ?? (!emb && !pending);
  const [oauthBusy, setOauthBusy] = useState<'google' | 'apple' | null>(null);
  const [err, setErr] = useState('');

  const okEmail = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim());
  const send = async () => {
    if (!emb || !okEmail) return;
    setErr(''); setCode('');
    try { await emb.sendCode(email.trim()); setSentTo(email.trim()); }
    catch { setErr('We could not send a code to that address. Check it and try again.'); }
  };
  const check = async (c: string) => {
    if (!emb || c.length !== 6) return;
    setErr('');
    try { await emb.checkCode(c); } catch { /* emb.otpError says why */ }
  };
  const oauth = async (p: 'google' | 'apple') => {
    if (!emb) return;
    setErr(''); setOauthBusy(p);
    try { await emb.oauth(p); } catch (e) {
      const name = p === 'google' ? 'Google' : 'Apple';
      // "disallowed_login_method": the provider is switched off in the Privy dashboard, so retrying cannot help.
      setErr(/not allowed|disallowed/i.test(String((e as Error)?.message ?? e)) ? `${name} sign-in is not available yet. Use your email instead.` : `${name} sign-in did not finish. Try again.`);
      setOauthBusy(null);
    }
  };

  // Sign-in is still loading (it loads after the page): a moment's spinner, not the wallet list.
  if (pending && !emb) {
    return <Sheet label="Sign in" onClose={onClose}><div className="gd-si-wait"><Spin /></div></Sheet>;
  }

  // Signed in, account still being made: Privy creates the wallet right after the first sign-in.
  if (emb?.signedIn && !emb.address) {
    return (
      <Sheet label="Setting up your account" onClose={onClose}>
        <div className="gd-si-wait"><Spin /><h2>Setting up your account</h2><p className="gd-note">This takes a few seconds, once.</p></div>
      </Sheet>
    );
  }

  return (
    <Sheet label="Sign in" onClose={onClose}>
      {sentTo && emb ? (
        <div className="gd-si">
          <h2>Check your email</h2>
          <p className="sub">We sent a 6-digit code to <b>{sentTo}</b>.</p>
          <input
            className="gd-in code" inputMode="numeric" autoComplete="one-time-code" aria-label="6-digit code" placeholder="000000" maxLength={6} value={code}
            onChange={(e) => { const c = e.target.value.replace(/\D/g, '').slice(0, 6); setCode(c); if (c.length === 6) void check(c); }}
          />
          {(emb.otpError || err) && <p className="gd-note err" role="alert">{err || emb.otpError}</p>}
          <button type="button" className="gd-pill ink wide" disabled={code.length !== 6 || emb.otp === 'checking'} onClick={() => void check(code)}>
            {emb.otp === 'checking' ? <><Spin />Signing in…</> : 'Sign in'}
          </button>
          <p className="gd-si-alt">
            <button type="button" onClick={() => void send()}>Send a new code</button>
            <span aria-hidden>·</span>
            <button type="button" onClick={() => { setSentTo(null); setCode(''); setErr(''); }}>Use a different email</button>
          </p>
        </div>
      ) : (
        <div className="gd-si">
          <h2>{emb ? 'Sign in to bet' : 'Connect a wallet to bet'}</h2>
          {emb && (
            <>
              <p className="sub">Use your email. We set up your account for you, with nothing to install.</p>
              <form onSubmit={(e) => { e.preventDefault(); void send(); }}>
                <input className="gd-in" type="email" autoComplete="email" inputMode="email" placeholder="you@example.com" aria-label="Email address" value={email} onChange={(e) => setEmail(e.target.value)} />
                <button type="submit" className="gd-pill ink wide" disabled={!okEmail || emb.otp === 'sending'}>
                  {emb.otp === 'sending' ? <><Spin />Sending your code…</> : 'Continue with email'}
                </button>
              </form>
              <div className="gd-or"><span>or</span></div>
              <button type="button" className="gd-pill glass wide gd-oauth" disabled={!!oauthBusy} onClick={() => void oauth('google')}>{oauthBusy === 'google' ? <Spin /> : <G />}Continue with Google</button>
              <button type="button" className="gd-pill glass wide gd-oauth" disabled={!!oauthBusy} onClick={() => void oauth('apple')}>{oauthBusy === 'apple' ? <Spin /> : <A />}Continue with Apple</button>
              <SolflareButton onDone={onClose} />
              {err && <p className="gd-note err" role="alert">{err}</p>}
            </>
          )}
          {!emb && <SolflareButton onDone={onClose} />}
          {emb ? (
            <button type="button" className="gd-si-more" aria-expanded={wallets} onClick={() => setWallets(!wallets)}>
              I already use a crypto wallet <span aria-hidden>{wallets ? '−' : '+'}</span>
            </button>
          ) : <p className="sub">Pick the Solana wallet app you use.</p>}
          {wallets && <WalletList onDone={onClose} />}
          <p className="gd-fine">
            Betting is not available in the US, South Korea and a few other countries.
          </p>
        </div>
      )}
    </Sheet>
  );
}

/** "Sign in" anywhere on game day. Opens the sheet; closes itself once someone is signed in. */
export function SignInButton({ label = 'Sign in', className = '', children }: { label?: string; className?: string; children?: ReactNode }) {
  const { address } = useSolWallet();
  const [open, setOpen] = useState(false);
  if (address && open) setOpen(false);
  if (address) return null;
  return (
    <>
      <button type="button" className={`gd-pill ink ${className}`} onClick={() => setOpen(true)}>{children ?? label}</button>
      {open && <SignInSheet onClose={() => setOpen(false)} />}
    </>
  );
}

// ── adding money ────────────────────────────────────────────────────────────────────────────────

const ADD_EVENT = 'gd:add-money';
/** Opens the add-money sheet from anywhere (the ticket, the account menu). */
export const openAddMoney = () => window.dispatchEvent(new Event(ADD_EVENT));

const AMOUNTS = [20, 50, 100];
/** Card partners will not take less than this. */
const MIN_CARD = 20;
const MAX_CARD = 2000;

/** Phones get a number pad on the sheet instead of the system keyboard. */
const PAD_Q = '(max-width: 760px) and (pointer: coarse)';
function usePad() {
  return useSyncExternalStore(
    (cb) => { const m = window.matchMedia(PAD_Q); m.addEventListener('change', cb); return () => m.removeEventListener('change', cb); },
    () => window.matchMedia(PAD_Q).matches,
    () => false,
  );
}
const hasApplePay = () => {
  try { return !!(window as unknown as { ApplePaySession?: { canMakePayments(): boolean } }).ApplePaySession?.canMakePayments(); } catch { return false; }
};

/** The account address as a QR code, drawn from the code's own modules (no image, no network). */
function Qr({ text }: { text: string }) {
  const m = useMemo(() => QRCode.create(text, { errorCorrectionLevel: 'M' }).modules, [text]);
  const cells: ReactNode[] = [];
  for (let r = 0; r < m.size; r++) for (let c = 0; c < m.size; c++) if (m.get(r, c)) cells.push(<rect key={`${r}.${c}`} x={c} y={r} width={1.02} height={1.02} />);
  return <svg className="qr" viewBox={`0 0 ${m.size} ${m.size}`} role="img" aria-label="QR code of your account address" shapeRendering="crispEdges">{cells}</svg>;
}

const Check = ({ size = 22 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
);

type View = 'amount' | 'crypto' | 'waiting' | 'done';
/** Fixed data for the development preview page (no wallet needed). */
export type AddMoneyPreview = { address: string; usdc: number; card: boolean; view?: View };

function AddMoneySheet({ onClose, preview }: { onClose: () => void; preview?: AddMoneyPreview }) {
  const w = useSolWallet();
  const emb = useEmbedded();
  const address = preview?.address ?? w.address;
  const live = useBalances(preview ? null : address).data;
  const data = preview ? { usdc: preview.usdc, sol: 0, solUsd: null, at: 0 } : live;
  const canCard = preview ? preview.card : w.kind === 'account' && !!emb;
  const pad = usePad();
  const [view, setView] = useState<View>(preview?.view ?? (canCard ? 'amount' : 'crypto'));
  const [amt, setAmt] = useState('50');
  const [from, setFrom] = useState<number | null>(null);
  const [err, setErr] = useState('');
  const [copied, setCopied] = useState(false);
  const amount = Math.min(MAX_CARD, Number(amt) || 0);
  const [applePay] = useState(hasApplePay);

  // Waiting for the card payment to land: done once the balance has risen by (nearly) the amount.
  if (view === 'waiting' && from != null && data && data.usdc >= from + amount * 0.9) setView('done');
  useEffect(() => {
    if (view !== 'waiting' || !address) return;
    const t = setInterval(() => void refreshBalances(address), 5000);
    return () => clearInterval(t);
  }, [view, address]);

  if (!address) return null;

  const press = (k: string) => {
    setErr('');
    setAmt((v) => {
      if (k === 'del') return v.slice(0, -1);
      if (k === '.' && v.includes('.')) return v;
      if (/\.\d\d$/.test(v)) return v;
      const next = v === '0' && k !== '.' ? k : v + k;
      return Number(next) > MAX_CARD ? v : next;
    });
  };

  // Card, Apple Pay, or (with Privy's cross-chain bridging) USDC from an Ethereum or Base wallet:
  // all three open Privy's own payment screen.
  const pay = async (usd = amount) => {
    if (!emb || usd < MIN_CARD) return;
    setErr(''); setFrom(data?.usdc ?? 0); setAmt(String(usd));
    try { await emb.fund('USDC', usd); setView('waiting'); void refreshBalances(address); }
    catch (e) {
      setFrom(null);
      if (!/close|cancel|exit|abort/i.test(String(e instanceof Error ? e.message : e))) setErr('Card payments are not available right now. Deposit crypto instead.');
    }
  };

  const copy = () => { void navigator.clipboard?.writeText(address).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1600); }); };
  const share = () => { void navigator.share?.({ text: address }).catch(() => {}); };
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  return (
    <Sheet label="Add money" onClose={onClose}>
      {view === 'amount' && (
        <div className="gd-am2">
          <h2>Add money</h2>
          <div className="amt">
            {pad
              ? <output aria-live="polite"><span>$</span>{amt || '0'}</output>
              : <label><span className="gd-sr">Amount in dollars</span><span aria-hidden>$</span>
                  <input inputMode="decimal" value={amt} size={Math.max(1, amt.length)} onChange={(e) => { setErr(''); const v = e.target.value.replace(/[^\d.]/g, ''); if (Number(v) <= MAX_CARD) setAmt(v); }} />
                </label>}
            <small>Balance {data ? money(data.usdc) : '…'}</small>
          </div>
          <div className="chips">
            {AMOUNTS.map((n) => <button key={n} type="button" aria-pressed={amount === n} onClick={() => { setErr(''); setAmt(String(n)); }}>${n}</button>)}
          </div>
          {pad && (
            <div className="pad">
              {['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', 'del'].map((k) => (
                <button key={k} type="button" aria-label={k === 'del' ? 'Delete' : k === '.' ? 'Decimal point' : k} onClick={() => press(k)}>
                  {k === 'del' ? <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M9 5h11v14H9l-6-7z" /><path d="M13 9.5l5 5M18 9.5l-5 5" /></svg> : k}
                </button>
              ))}
            </div>
          )}
          <div className="methods" role="radiogroup" aria-label="How to pay">
            <button type="button" role="radio" aria-checked="true" className="method on">
              {applePay
                ? <span className="ic apple"><AppleMark size={18} /></span>
                : <span className="ic card"><CardIcon size={34} /></span>}
              <b>{applePay ? 'Apple Pay' : 'Card'}</b>
              <span className="marks"><VisaMark /><MastercardMark /></span>
            </button>
            <button type="button" role="radio" aria-checked="false" className="method" onClick={() => setView('crypto')}>
              <span className="ic coin"><UsdcIcon size={34} /><i><SolanaIcon size={16} round /></i></span>
              <b>Crypto</b>
              <span className="sub">USDC</span>
              <svg className="chev" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M9 6l6 6-6 6" /></svg>
            </button>
          </div>
          {err && <p className="gd-note err" role="alert">{err}</p>}
          <button type="button" className="gd-pill ink wide go" disabled={amount < MIN_CARD} onClick={() => void pay()}>
            {amount < MIN_CARD ? `At least $${MIN_CARD}` : `Add ${money(amount, amount % 1 ? 2 : 0)}`}
          </button>
        </div>
      )}

      {view === 'crypto' && (
        <div className="gd-am2">
          <div className="top">
            {canCard && <button type="button" className="back" aria-label="Back" onClick={() => setView('amount')}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M15 5l-7 7 7 7" /></svg></button>}
            <h2>Deposit USDC</h2>
          </div>
          <div className="qrbox"><Qr text={address} /></div>
          <div className="addr"><b className="mono">{short(address)}</b><span className="net"><UsdcIcon size={18} />USDC on<SolanaIcon size={18} round />Solana only</span></div>
          <div className={`two${canShare ? '' : ' one'}`}>
            {canShare && <button type="button" className="gd-pill glass" onClick={share}>Share</button>}
            <button type="button" className="gd-pill ink" onClick={copy}>{copied ? 'Copied' : 'Copy address'}</button>
          </div>
          {canCard && (
            <button type="button" className="method" onClick={() => void pay(Math.max(MIN_CARD, amount))}>
              <span className="ic coin"><EthIcon size={34} /></span>
              <b>Ethereum or Base</b>
              <svg className="chev" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M9 6l6 6-6 6" /></svg>
            </button>
          )}
          {err && <p className="gd-note err" role="alert">{err}</p>}
        </div>
      )}

      {view === 'waiting' && (
        <div className="gd-am2 center">
          <i className="gd-spin big" aria-hidden />
          <h2>Adding {money(amount, amount % 1 ? 2 : 0)}</h2>
          <small>This can take a few minutes.</small>
          <button type="button" className="gd-pill glass wide go" onClick={onClose}>Close</button>
        </div>
      )}

      {view === 'done' && (
        <div className="gd-am2 center">
          <span className="ok"><Check size={40} /></span>
          <h2>{money(amount, amount % 1 ? 2 : 0)} added</h2>
          <small>Balance {data ? money(data.usdc) : '…'}</small>
          <button type="button" className="gd-pill ink wide go" onClick={onClose}>Start betting</button>
        </div>
      )}
    </Sheet>
  );
}

/** Development only: the sheet in a given state, against fixed data. */
export function AddMoneyDemo(p: AddMoneyPreview) {
  const mounted = useSyncExternalStore(() => () => {}, () => true, () => false);
  return mounted ? <AddMoneySheet key={p.view} preview={p} onClose={() => {}} /> : null;
}

/** Rendered once on each game day page; listens for openAddMoney(), and keeps signed-in accounts
 *  topped up with the little SOL each bet needs. */
export function AddMoneyHost() {
  const [open, setOpen] = useState(false);
  const { address, kind } = useSolWallet();
  const emb = useEmbedded();
  const sign = kind === 'account' && emb && emb.address === address ? emb.signTransaction : null;
  useFeeKeeper(address, sign);
  useEffect(() => {
    const on = () => setOpen(true);
    window.addEventListener(ADD_EVENT, on);
    return () => window.removeEventListener(ADD_EVENT, on);
  }, []);
  return open ? <AddMoneySheet onClose={() => setOpen(false)} /> : null;
}

// ── the account pill in the header ──────────────────────────────────────────────────────────────

export function AccountMenu() {
  const { address, kind, wallet, disconnect } = useSolWallet();
  const emb = useEmbedded();
  const pending = usePrivyPending();
  const { data } = useBalances(address);
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const off = (e: PointerEvent) => { if (!wrap.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', off);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', off); document.removeEventListener('keydown', esc); };
  }, [open]);

  if (!address) return pending ? <span className="gd-acct-sk" aria-hidden /> : <SignInButton label="Sign in" className="sm" />;
  const who = kind === 'account' ? (emb?.label ?? 'Your account') : `${wallet?.name ?? 'Wallet'} · ${short(address)}`;
  const bets = data ? Math.floor(data.sol / SOL_PER_BET) : null;
  return (
    <div className="gd-acct-w" ref={wrap}>
      <button type="button" className="gd-acct" aria-expanded={open} aria-label={`Your account, balance ${data ? money(data.usdc) : 'loading'}`} onClick={() => setOpen((o) => !o)}>
        <span className="bal">{data ? money(data.usdc) : '…'}</span>
        <span className="av face" aria-hidden><Character owner={address} size={30} /></span>
      </button>
      {open && (
        <div className="gd-acct-m" role="menu">
          <div className="who">{who}</div>
          <div className="big"><b>{data ? money(data.usdc) : '…'}</b><span>to bet</span></div>
          {bets != null && bets < 1 && kind === 'wallet' && <div className="fee need">Needs a little SOL for network fees</div>}
          <button type="button" className="gd-pill ink wide" role="menuitem" onClick={() => { setOpen(false); openAddMoney(); }}>Add money</button>
          <Link href="/gameday/book" role="menuitem" onClick={() => setOpen(false)}>Your bets and record</Link>
          <button type="button" role="menuitem" onClick={() => { setOpen(false); window.dispatchEvent(new Event('gd:limits')); }}>Your limits</button>
          <button type="button" role="menuitem" onClick={() => { void navigator.clipboard?.writeText(address); setOpen(false); }}>Copy account address</button>
          <button type="button" role="menuitem" onClick={() => { setOpen(false); void disconnect(); }}>Sign out</button>
        </div>
      )}
    </div>
  );
}
