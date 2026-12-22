// The agent's actions. Every one except `session` needs the owner's token (Authorization: Bearer).
//   session  { owner, message, signature }  wallet-signed sign-in → { token }
//   setup    { rules }                       → { transaction, costSol, fundUsd } for the wallet to sign
//   confirm  { signature }                   → view, once the Swig wallet is on Solana
//   power    { on }                          pause or resume (stops the agent at once)
//   rules    { rules, autoBet? }             agent rules; the daily allowance needs a new approval
//   ask      { gameId, text }                → { reply, order?, view }
//   cancel   { orderId }
//   link     { reset? }                      → { token } the private link for AI apps and the app
//   x-connect {}                             → { url } to approve on X; x-disconnect {} unlinks
//   badge-check { code }                     → { badge } the Solana Breakpoint badge a pairing code is for
//   badge-pair { code, pin }                 pairs that badge with this agent for 24 hours (website only)
//   badge-unpair {}                          ends the badge's pairing
// Website only (they end in a wallet signature):
//   fund     { usd }                         → { transaction } more USDC into the agent's Swig wallet
//   withdraw {}                              sweeps the pocket back now → { swept, transaction|null, vaultUsd }
//   daily    { daily }                       → { transaction } a new daily allowance on Solana
//   applied  { kind, signature, usd? }       after the wallet sent one of those: verify, then record

import { NextResponse } from 'next/server';
import { AGENTS_OFF, DAILY_CHOICES, REAL_AGENTS, oddsWord, parseAsk, sideLabel, usd, validRules, type AgentAppId } from '@/lib/gd/agent';
import { eventView } from '@/lib/gd/venue';
import { ownerOf, verifyOwner } from '@/lib/agent/auth';
import { addWebToken, getAgent, hashToken, logEvent, newId, newToken, seal, unseal, updateAgent } from '@/lib/agent/store';
import { buildDailyUpdate, buildFund, buildSetup, buildVaultWithdraw, landed, SetupError, setupLanded, sweepPocket } from '@/lib/agent/swig';
import * as L from '@/lib/agent/limitsWallet';
import { forgetBalance, viewOf } from '@/lib/agent/view';
import { betsBlocked, countryOf, isAddress, noStore } from '../../_shared';
import { pair, readCode, unpair, validCode, validPin } from '@/lib/badgePair';
import { startAuth, USER_SCOPES } from '@/lib/x/api';
import { X, xOn } from '@/lib/x/config';
import { cardPost, newCardId, type Card } from '@/lib/x/card';
import { kvDel, kvGet, kvSet } from '@/lib/x/kv';
import { playOf } from '@/lib/x/play';
import { Keypair } from '@solana/web3.js';

export const dynamic = 'force-dynamic';
export const preferredRegion = ['lhr1', 'fra1', 'cdg1'];

const say = (error: string, status = 400) => NextResponse.json({ error }, { status, headers: noStore });
const ok = (data: unknown) => NextResponse.json(data, { headers: noStore });
const APP_IDS: AgentAppId[] = ['claude', 'chatgpt', 'grok'];
const BLOCKED = 'Betting is not available where you are.';

export async function POST(req: Request, ctx: { params: Promise<{ action: string }> }) {
  const { action } = await ctx.params;
  const b = (await req.json().catch(() => null)) ?? {};

  if (action === 'session') {
    if (!isAddress(b.owner) || typeof b.message !== 'string' || typeof b.signature !== 'string') return say('Sign in again.');
    if (!verifyOwner(b.owner, b.message, b.signature)) return say('That signature did not match this wallet.', 401);
    const token = await updateAgent(b.owner, (r) => addWebToken(r));
    return ok({ token });
  }

  const who = await ownerOf(req);
  if (!who) return say('Sign in again.', 401);
  const owner = who.owner;
  const app = APP_IDS.find((a) => a === req.headers.get('x-sesame-app')) ?? null;

  try {
    switch (action) {
      case 'setup': {
        if (!REAL_AGENTS) return say(AGENTS_OFF, 403);
        if (betsBlocked(req)) return say(BLOCKED, 403);
        const rules = validRules(b.rules);
        if (!rules) return say('Pick a daily limit, a per-bet amount and at least one sport.');
        const cur = await getAgent(owner);
        if (cur.status === 'on' || cur.status === 'paused') return say('Your agent is already set up.');
        // New agents run on our own limits program once it is live (AGENT_LIMITS=1); Swig otherwise.
        const onLimits = L.useLimitsProgram();
        const s = onLimits ? await L.buildSetup(owner, rules.daily, rules.perBet, rules.daily) : await buildSetup(owner, rules.daily, rules.daily);
        const [agentSealed, pocketSealed] = await Promise.all([seal(s.agentSecret), seal(s.pocketSecret)]);
        await updateAgent(owner, (r) => {
          r.status = 'setup';
          r.rules = rules;
          r.swig = { id: s.id, address: s.swig, wallet: s.wallet, pocket: s.pocket, fundUsd: rules.daily, ...(onLimits ? { kind: 'limits' as const, perBetCap: rules.perBet } : {}) };
          r.keys = { agent: agentSealed, pocket: pocketSealed };
        });
        return ok({ transaction: s.transaction, costSol: s.costSol, fundUsd: rules.daily });
      }

      case 'confirm': {
        if (typeof b.signature !== 'string') return say('Nothing to confirm.');
        const r0 = await getAgent(owner);
        if (!r0.swig || !r0.keys) return say('Start the setup again.');
        const agentPub = Keypair.fromSecretKey(await unseal(r0.keys.agent)).publicKey.toBase58();
        let landed = false;
        for (let i = 0; i < 12 && !landed; i++) {
          landed = r0.swig.kind === 'limits' ? await L.setupLanded(owner, agentPub) : await setupLanded(owner, r0.swig.address, agentPub);
          if (!landed) await new Promise((res) => setTimeout(res, 1500));
        }
        if (!landed) return say('Solana has not confirmed the setup yet. Try again in a moment.', 409);
        const r = await updateAgent(owner, (r) => {
          if (r.status !== 'on') logEvent(r, 'on', `Turned on with ${usd(r.rules.daily)} a day`, b.signature);
          r.status = 'on';
          r.setupSignature = b.signature;
          return r;
        });
        forgetBalance(owner);
        return ok(await viewOf(r, true));
      }

      case 'power': {
        const r = await updateAgent(owner, (r) => {
          if (!r.swig || r.status === 'setup' || r.status === 'none') throw new SetupError('Turn your agent on first.');
          const on = !!b.on;
          if (on && r.status === 'paused') { r.status = 'on'; logEvent(r, 'resumed', 'Turned back on'); }
          if (!on && r.status === 'on') { r.status = 'paused'; logEvent(r, 'paused', 'Paused'); }
          return r;
        });
        return ok(await viewOf(r, true));
      }

      case 'rules': {
        const rules = validRules(b.rules);
        if (!rules) return say('Those limits are not allowed.');
        const r = await updateAgent(owner, (r) => {
          if (r.swig && rules.daily !== r.rules.daily) throw new SetupError('The daily limit changes on Solana, with your wallet’s approval. Change it on the website.');
          if (r.swig?.kind === 'limits' && rules.perBet > (r.swig.perBetCap ?? 0)) throw new SetupError(`Solana caps each bet at ${usd(r.swig.perBetCap ?? 0)}. Raising it needs your wallet’s approval.`);
          r.rules = rules;
          if (typeof b.autoBet === 'boolean') r.autoBet = b.autoBet;
          logEvent(r, 'rules', 'Rules changed');
          return r;
        });
        return ok(await viewOf(r, true));
      }

      case 'ask': {
        // A person on their own device (the website or the iPhone app). Asks relayed by an AI app
        // arrive from that app's servers, so their country is not the person's.
        if (!app && betsBlocked(req)) return say(BLOCKED, 403);
        if (typeof b.gameId !== 'string' || typeof b.text !== 'string') return say('Which game?');
        const [{ game }, cur] = await Promise.all([eventView(b.gameId), getAgent(owner)]);
        const v = await viewOf(cur, true);
        const res = parseAsk(b.text.slice(0, 300), game, v);
        if (!res.ok) return ok({ reply: res.reply, order: null, view: v });
        const r = await updateAgent(owner, (r) => {
          const order = { ...res.order, id: newId(), createdAt: Date.now(), status: 'waiting' as const, via: app ?? ('sesame' as const) };
          r.orders.unshift(order);
          r.orders = r.orders.slice(0, 100);
          logEvent(r, 'order', `Waiting: ${usd(order.amount)} on ${order.pick} at ${oddsWord(order.below)} or better`);
          return r;
        });
        return ok({ reply: res.reply, order: r.orders[0], view: await viewOf(r, true) });
      }

      case 'cancel': {
        const r = await updateAgent(owner, (r) => {
          const o = r.orders.find((x) => x.id === b.orderId);
          if (!o || o.status !== 'waiting') throw new SetupError('That bet is no longer waiting.');
          o.status = 'cancelled';
          logEvent(r, 'cancelled', `Cancelled: ${o.pick} at ${oddsWord(o.below)} or better`);
          return r;
        });
        return ok(await viewOf(r, true));
      }

      // Bet from X: link this agent to the person's X account (they approve on X), or unlink it.
      case 'x-connect': {
        if (!xOn()) return say('Bet from X is not switched on yet.', 404);
        if (who.kind === 'link') return say('Link X from the website.', 403);
        const { state, verifier, url } = startAuth(USER_SCOPES);
        await kvSet(`x:auth:${state}`, { kind: 'user', owner, verifier, at: Date.now(), ret: typeof b.returnTo === 'string' && /^\/gameday\/[A-Za-z0-9_-]{1,120}$/.test(b.returnTo) ? b.returnTo : undefined });
        return ok({ url });
      }
      // A bet card for X: one game, one side. Returns the words to post; comments under that post
      // become bets for whoever comments, from their own agent and limits.
      case 'x-card': {
        if (!xOn()) return say('Bet from X is not switched on yet.', 404);
        if (typeof b.gameId !== 'string' || typeof b.marketId !== 'string') return say('Which game and side?');
        const cur = await getAgent(owner);
        if (!cur.x) return say('Link your X account first.');
        const { game } = await eventView(b.gameId);
        const side = game.winner.find((m) => m.id === b.marketId);
        if (!side || sideLabel(side) === 'Draw') return say('Pick a team.');
        const rest = game.winner.filter((m) => m.id !== side.id);
        const card: Card = { id: newCardId(), gameId: game.id, gameTitle: game.title, pick: sideLabel(side), other: rest.length === 1 ? sideLabel(rest[0]) : null, by: owner, createdAt: Date.now(), practice: b.practice === true, tweetId: null, conversationId: null, yes: 0, no: 0 };
        await kvSet(`x:card:${card.id}`, card);
        await kvSet(`x:lastcard:${owner}`, { id: card.id });
        const text = cardPost(card, X.relayHandle);
        return ok({ id: card.id, text, caption: cardPost(card, X.relayHandle, { own: cur.x.handle?.toLowerCase() === X.relayHandle.toLowerCase() }), postUrl: `https://x.com/intent/post?text=${encodeURIComponent(text)}` });
      }
      case 'x-card-get': {
        // How a card this person made is doing: whether its post was seen, and the bets under it.
        const id = typeof b.id === 'string' ? b.id.toUpperCase() : '';
        const c = /^[2-9A-HJ-NP-Z]{6}$/.test(id) ? await kvGet<Card>(`x:card:${id}`) : null;
        if (!c || c.by !== owner) return ok({ card: null });
        // A card made before the newest one was tracked: looking at it is enough to track it.
        if (!c.tweetId && !(await kvGet<{ id: string }>(`x:lastcard:${owner}`))) await kvSet(`x:lastcard:${owner}`, { id: c.id });
        return ok({ card: { id: c.id, pick: c.pick, practice: !!c.practice, yes: c.yes, no: c.no, tweetId: c.tweetId, text: cardPost(c, X.relayHandle), caption: cardPost(c, X.relayHandle, { own: (await getAgent(owner)).x?.handle?.toLowerCase() === X.relayHandle.toLowerCase() }) } });
      }
      case 'x-play': {
        // The practice money this person built up by commenting on X, once they have linked that account.
        const cur = await getAgent(owner);
        if (!cur.x) return ok({ play: null });
        return ok({ play: await playOf(cur.x.id) });
      }
      case 'x-disconnect': {
        const cur = await getAgent(owner);
        if (cur.x) await kvDel(`x:user:${cur.x.id}`);
        const r = await updateAgent(owner, (r) => { if (r.x) { logEvent(r, 'app', `X unlinked: @${r.x.handle}`); r.x = null; } return r; });
        return ok(await viewOf(r, true));
      }

      // The Solana Breakpoint badge (lib/badgePair.ts). Pairing happens here, on the person's own
      // phone or computer, so this is where their country is checked; it lasts 24 hours.
      case 'badge-check': {
        if (!validCode(b.code)) return say('That code is not right. Show a new one on the badge.');
        const c = await readCode(b.code);
        if (!c) return say('That code has run out. Show a new one on the badge.');
        return ok({ badge: c.badge });
      }
      case 'badge-pair': {
        if (who.kind !== 'web') return say('Pair the badge from the website.', 403);
        if (!REAL_AGENTS) return say(AGENTS_OFF, 403);
        if (betsBlocked(req)) return say(BLOCKED, 403);
        if (!validCode(b.code)) return say('That code is not right. Show a new one on the badge.');
        if (!validPin(b.pin)) return say('Pick a 4-digit PIN.');
        const cur = await getAgent(owner);
        if (!cur.swig || (cur.status !== 'on' && cur.status !== 'paused')) return say('Turn your agent on first.');
        const link = await pair(b.code, owner, b.pin, countryOf(req));
        if (!link) return say('That code has run out. Show a new one on the badge.');
        const old = cur.badge && cur.badge.user !== link.user ? cur.badge.user : null;
        if (old) await unpair(old);
        const r = await updateAgent(owner, (r) => {
          r.badge = { id: link.badge, user: link.user, until: link.until };
          logEvent(r, 'app', `Badge ${link.badge} paired for 24 hours`);
          return r;
        });
        return ok(await viewOf(r, true));
      }
      case 'badge-unpair': {
        const cur = await getAgent(owner);
        if (cur.badge) await unpair(cur.badge.user);
        const r = await updateAgent(owner, (r) => { if (r.badge) { logEvent(r, 'app', `Badge ${r.badge.id} unpaired`); r.badge = null; } return r; });
        return ok(await viewOf(r, true));
      }

      case 'link': {
        if (who.kind === 'link' && b.reset) return say('Reset the link from the website.', 403);
        const cur = await getAgent(owner);
        if (cur.link && !b.reset) return ok({ token: Buffer.from(await unseal(cur.link.sealed)).toString('utf8') });
        const token = newToken();
        const sealed = await seal(Buffer.from(token, 'utf8'));
        await updateAgent(owner, (r) => {
          r.tokens = [...r.tokens.filter((t) => t.kind === 'web'), { hash: hashToken(token), kind: 'link', at: Date.now() }];
          r.link = { sealed, tail: token.slice(-4) };
          if (b.reset) { r.apps = {}; logEvent(r, 'app', 'Link reset. Connected apps were signed out.'); }
        });
        return ok({ token });
      }

      case 'fund':
      case 'withdraw':
      case 'daily':
      case 'applied': {
        if (who.kind !== 'web') return say('Do this on the website, where your wallet can approve it.', 403);
        const cur = await getAgent(owner);
        if (!cur.swig || !cur.keys || (cur.status !== 'on' && cur.status !== 'paused')) return say('Turn your agent on first.');

        if (action === 'fund') {
          const amount = Number(b.usd);
          if (!(amount >= 5 && amount <= 1000)) return say('Pick an amount between $5 and $1,000.');
          return ok({ transaction: cur.swig.kind === 'limits' ? await L.buildFund(owner, amount) : await buildFund(owner, cur.swig.address, amount) });
        }

        if (action === 'withdraw') {
          // The pocket comes back at once (the server holds its key, and it can only go to you);
          // the Swig wallet needs your signature.
          const swept = await sweepPocket(owner, await unseal(cur.keys.pocket));
          if (swept) await updateAgent(owner, (r) => logEvent(r, 'rules', `Moved ${usd(swept.usd)} from the pocket back to you`, swept.signature));
          const vault = cur.swig.kind === 'limits' ? await L.buildVaultWithdraw(owner) : await buildVaultWithdraw(owner, cur.swig.address);
          forgetBalance(owner);
          return ok({ swept, transaction: vault?.transaction ?? null, vaultUsd: vault?.usd ?? 0 });
        }

        if (action === 'daily') {
          const daily = Number(b.daily);
          if (!(DAILY_CHOICES as readonly number[]).includes(daily)) return say('Pick one of the daily limits.');
          if (daily === cur.rules.daily) return say('That is already your daily limit.');
          const agentPub = Keypair.fromSecretKey(await unseal(cur.keys.agent)).publicKey.toBase58();
          const transaction = cur.swig.kind === 'limits'
            ? await L.buildLimitsUpdate(owner, daily, cur.rules.perBet)
            : await buildDailyUpdate(owner, cur.swig.address, agentPub, cur.swig.pocket, daily);
          await updateAgent(owner, (r) => { r.pendingDaily = daily; });
          return ok({ transaction });
        }

        // applied: the wallet sent it; record it only once Solana confirms it.
        if (typeof b.signature !== 'string' || !['fund', 'withdraw', 'daily'].includes(b.kind)) return say('Nothing to record.');
        if (!(await landed(b.signature))) return say('Solana has not confirmed it yet. Try again in a moment.', 409);
        const r = await updateAgent(owner, (r) => {
          if (b.kind === 'daily' && r.pendingDaily) {
            r.rules = { ...r.rules, daily: r.pendingDaily, perBet: Math.min(r.rules.perBet, r.pendingDaily) };
            if (r.swig?.kind === 'limits') r.swig.perBetCap = r.rules.perBet;
            logEvent(r, 'rules', `Daily limit now ${usd(r.pendingDaily)}`, b.signature);
            r.pendingDaily = null;
          }
          if (b.kind === 'fund') logEvent(r, 'rules', `Added ${usd(Number(b.usd) || 0)}`, b.signature);
          if (b.kind === 'withdraw') logEvent(r, 'rules', 'Moved the agent’s money back to you', b.signature);
          return r;
        });
        forgetBalance(owner);
        return ok(await viewOf(r, true));
      }

      default:
        return say('Unknown action.', 404);
    }
  } catch (e) {
    if (e instanceof SetupError) return say(e.message);
    console.error('[agent]', action, e);
    return say('Something went wrong. Nothing was sent.', 500);
  }
}
