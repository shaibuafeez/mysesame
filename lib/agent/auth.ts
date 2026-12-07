// Who is asking. The website proves wallet ownership once by signing a short message; the server
// answers with the agent's private access token. The same token is the "link" an AI app or the
// iPhone app uses, and "Reset link" replaces it. It can ask for bets, cancel them, pause and edit
// the agent's own rules; it can never raise the daily allowance or move money (those need the
// wallet's signature on chain).

import { createPublicKey, verify } from 'node:crypto';
import { PublicKey } from '@solana/web3.js';
import { ownerForToken } from './store';

const SPKI_ED25519 = Buffer.from('302a300506032b6570032100', 'hex');

export { signInText } from '@/lib/gd/agent';

export function verifyOwner(owner: string, message: string, signatureB64: string): boolean {
  const m = /^(?:Sign in to Sesame|Sesame agent)\nWallet: (\S+)\nTime: (\S+)$/.exec(message);
  if (!m || m[1] !== owner) return false;
  const at = Date.parse(m[2]);
  if (!Number.isFinite(at) || Math.abs(Date.now() - at) > 10 * 60_000) return false;
  try {
    const raw = new PublicKey(owner).toBytes();
    const key = createPublicKey({ key: Buffer.concat([SPKI_ED25519, Buffer.from(raw)]), format: 'der', type: 'spki' });
    return verify(null, Buffer.from(message, 'utf8'), key, Buffer.from(signatureB64, 'base64'));
  } catch { return false; }
}

export const bearer = (req: Request) => /^Bearer (\S+)$/.exec(req.headers.get('authorization') ?? '')?.[1] ?? null;

/** The owner a request acts for, from its token, and whether it came through the private link. */
export const ownerOf = (req: Request) => ownerForToken(bearer(req));
