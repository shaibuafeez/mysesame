'use client';

// "Verify with World ID": proves a unique real person is behind this account. Desktop shows a QR
// code to scan with the World ID app; a phone opens the app. The proof is bound to the wallet and
// checked on the server by World's own verifier; one person can verify one account.

import { useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import type { IDKitResult, Preset } from '@worldcoin/idkit';
import { useAgent } from '@/lib/gd/agentClient';
import { markHuman, useIsHuman } from '@/lib/gd/humanClient';
import { worldOnClient } from '@/lib/gd/world';

// World's widget loads only when someone verifies, not with every page.
const IDKitRequestWidget = dynamic(() => import('@worldcoin/idkit').then((m) => m.IDKitRequestWidget), { ssr: false });

type Ctx = {
  on: boolean; human?: boolean; error?: string;
  appId?: `app_${string}`; action?: string; environment?: 'production' | 'staging'; signal?: string;
  rpContext?: { rp_id: string; nonce: string; created_at: number; expires_at: number; signature: string };
};

/** The World ID mark: a ring and its centre. */
export const WorldMark = ({ s = 18 }: { s?: number }) => (
  <svg width={s} height={s} viewBox="0 0 24 24" fill="none" aria-hidden><circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="2.4" /><path d="M3.5 12h11.5a3.2 3.2 0 000-6.4" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" /></svg>
);

export function VerifyHuman({ onDone, className = '' }: { onDone?: () => void; className?: string }) {
  const a = useAgent();
  const human = useIsHuman(a.address);
  const [ctx, setCtx] = useState<Ctx | null>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const token = useRef<string | null>(null);
  const [preset, setPreset] = useState<Preset | null>(null);
  if (!worldOnClient || !a.address || human) return null;

  const start = async () => {
    setErr(''); setBusy(true);
    try {
      token.current = a.token ?? await a.signIn();
      const j = (await fetch('/api/gd/human', { headers: { authorization: `Bearer ${token.current}` }, cache: 'no-store' }).then((r) => r.json())) as Ctx;
      if (j.human) { markHuman(a.address!); onDone?.(); return; }
      if (!j.on || !j.rpContext || !j.appId) throw new Error(j.error || 'World ID is not set up yet.');
      const { proofOfHuman } = await import('@worldcoin/idkit');
      setPreset(proofOfHuman({ signal: j.signal }));
      setCtx(j); setOpen(true);
    } catch (e) { setErr(e instanceof Error ? e.message : 'World ID did not open. Try again.'); }
    finally { setBusy(false); }
  };

  const verify = async (res: IDKitResult) => {
    const r = await fetch('/api/gd/human', { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token.current}` }, body: JSON.stringify(res) });
    if (!r.ok) {
      const j = (await r.json().catch(() => ({}))) as { error?: string };
      setErr(j.error || 'World ID could not confirm that. Try again.');
      throw new Error(j.error || 'not verified');
    }
  };

  return (
    <>
      <button type="button" className={`gd-wid ${className}`} disabled={busy} onClick={() => void start()}>
        <WorldMark />{busy ? 'Opening World ID…' : 'Verify with World ID'}
      </button>
      {err && <p className="gd-note err" role="alert">{err}</p>}
      {ctx?.rpContext && ctx.appId && preset && (
        <IDKitRequestWidget
          open={open} onOpenChange={setOpen}
          app_id={ctx.appId} action={ctx.action ?? 'go-live'} environment={ctx.environment}
          rp_context={ctx.rpContext} allow_legacy_proofs preset={preset}
          handleVerify={verify}
          onSuccess={() => { markHuman(a.address!); setOpen(false); onDone?.(); }}
          onError={(code) => setErr(String(code) === 'user_rejected' ? 'Cancelled in the World ID app.' : 'World ID did not finish. Try again.')}
        />
      )}
    </>
  );
}
