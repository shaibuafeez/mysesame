'use client';

// Live: a bettor goes live on a game with their camera; people watch, chat, and copy each bet the
// moment it lands ("Same bet" opens the same side in their own ticket). Rooms run on the live
// worker (infra/live-worker), the picture through Cloudflare's relay.

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { cents, isOver, useEventView, useNow } from '@/lib/gd/client';
import { useAgent } from '@/lib/gd/agentClient';
import { usePeopleFeed } from '@/lib/gd/peopleClient';
import { usd0, nameOf } from '@/lib/gd/people';
import { elapsed, fetchLiveList, liveConfigured, useLiveRoom, type LiveBet, type LiveListed } from '@/lib/live/room';
import { CAMERA, RelayPublisher, RelayViewer, type CastState } from '@/lib/live/rtc';
import type { Mkt } from '@/lib/gd/types';
import { useGD } from './GD';
import Character from './Character';
import { FollowButton } from './People';
import Ticket, { type Pick as TicketPick, type Tail } from './Ticket';
import { SignInButton } from './Account';
import { HumanBadge } from './Human';
import { VerifyHuman } from './WorldVerify';
import { useIsHuman } from '@/lib/gd/humanClient';
import { worldOnClient } from '@/lib/gd/world';
import { sides } from './parts';

const Bars = ({ c = 'var(--vm)' }: { c?: string }) => (
  <svg width="11" height="11" viewBox="0 0 12 12" aria-hidden><rect x="0" y="5" width="2.4" height="7" rx="1.2" fill={c} /><rect x="4.8" y="1" width="2.4" height="11" rx="1.2" fill={c} /><rect x="9.6" y="6.5" width="2.4" height="5.5" rx="1.2" fill={c} /></svg>
);
/** "League: A vs. B" → "A v B". */
const tidy = (t: string) => t.replace(/^[^:]{2,60}:\s+/, '').replace(/\s+vs\.?\s+/i, ' v ');

const Eye = () => <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></svg>;
const Heart = () => <svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor" aria-hidden><path d="M12 21s-7.5-4.6-9.5-9.2C1.2 8.6 3.3 5 6.8 5c2 0 3.4 1.1 4.2 2.3h2C13.8 6.1 15.2 5 17.2 5c3.5 0 5.6 3.6 4.3 6.8C19.5 16.4 12 21 12 21z" /></svg>;

// ── who is live ─────────────────────────────────────────────────────────────────────────────────

export function useLiveList(everyMs = 20_000) {
  const [rooms, setRooms] = useState<LiveListed[] | null>(null);
  useEffect(() => {
    if (!liveConfigured) return;
    let dead = false;
    const load = () => fetchLiveList().then((r) => { if (!dead) setRooms(r); });
    const first = setTimeout(load, 0);
    const t = setInterval(() => { if (!document.hidden) void load(); }, everyMs);
    return () => { dead = true; clearTimeout(first); clearInterval(t); };
  }, [everyMs]);
  return rooms;
}

/** "Live now": people streaming right now, on the board and in People. */
export function LiveNow() {
  const rooms = useLiveList();
  const now = useNow(30_000);
  if (!rooms?.length) return null;
  return (
    <section className="gd-lv-row" aria-labelledby="lv-row-h">
      <h2 id="lv-row-h" className="gd-lv-rowh"><Bars />Live now</h2>
      <div className="gd-lv-strip">
        {rooms.map((r) => (
          <Link key={r.key} href={`/gameday/live/${r.key}`} className="gd-lv-card">
            <span className="face"><Character owner={r.key} size={56} ring /><i className="pill"><Bars c="#fff" />LIVE</i></span>
            <span className="t">
              <b>{nameOf(r.key)}<HumanBadge owner={r.key} size={13} /></b>
              <small>{tidy(r.game?.title ?? r.title ?? 'Live')}</small>
              <small className="meta"><Eye />{r.watching} · {elapsed(now - r.startedAt)}</small>
            </span>
          </Link>
        ))}
      </div>
    </section>
  );
}

// ── the room ────────────────────────────────────────────────────────────────────────────────────

function Video({ stream, mirrored, fallback }: { stream: MediaStream | null; mirrored?: boolean; fallback: React.ReactNode }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => { if (ref.current) ref.current.srcObject = stream; }, [stream]);
  return (
    <div className="gd-lv-video">
      {stream ? <video ref={ref} autoPlay playsInline muted={mirrored} className={mirrored ? 'mirror' : ''} /> : <div className="none">{fallback}</div>}
    </div>
  );
}

function GamePanel({ gameId, onPick }: { gameId: string; onPick: (m: Mkt, isYes: boolean) => void }) {
  const { data: v } = useEventView(gameId);
  if (!v) return <span className="gd-sk" style={{ height: 120, borderRadius: 20 }} />;
  const ss = sides(v.game);
  return (
    <div className="gd-lv-game">
      <Link href={`/gameday/${encodeURIComponent(gameId)}`} className="title">{tidy(v.game.title)}{v.score?.left != null && <b className="d">{v.score.left}:{v.score.right}</b>}</Link>
      <div className="px">
        {ss.map((x) => (
          <button key={x.m.id} type="button" disabled={x.m.status !== 'open' || x.m.price.buyYes == null || isOver(v.score)} onClick={() => onPick(x.m, true)}>
            <small>{x.name}</small><b className="d">{x.m.price.buyYes == null ? '–' : cents(x.m.price.buyYes)}</b>
          </button>
        ))}
      </div>
    </div>
  );
}

function BetRow({ b, onSame, mine }: { b: Pick2Bet; onSame?: () => void; mine?: boolean }) {
  return (
    <div className="gd-lv-bet">
      <span className="t"><b>{usd0(b.usd)} on {b.pick}</b><small>at {cents(b.price)}</small></span>
      {!mine && onSame && <button type="button" className="gd-pp-same" onClick={onSame}>Same bet</button>}
    </div>
  );
}
type Pick2Bet = Pick<LiveBet, 'id' | 'marketId' | 'isYes' | 'pick' | 'usd' | 'price' | 'eventId'>;

/** One live room, for a viewer (or for its host, in the studio below). */
export function LiveRoom({ room, host }: { room: string; host?: { stream: MediaStream | null } }) {
  const a = useAgent();
  const { address } = a;
  const { state, send, subscribe } = useLiveRoom(room, a.token);
  const [remote, setRemote] = useState<MediaStream | null>(null);
  const [pick, setPick] = useState<TicketPick | null>(null);
  const [tail, setTail] = useState<Tail | null>(null);
  const [text, setText] = useState('');
  const now = useNow(1000);
  const isHost = state.you?.role === 'host';
  const gameId = state.meta?.game?.id ?? null;
  const { data: ev } = useEventView(gameId ?? '');
  const { data: feed } = usePeopleFeed(isHost ? [] : [room]);

  // Viewers pull the picture through the relay whenever the streamer is sending one.
  const viewer = useRef<RelayViewer | null>(null);
  useEffect(() => {
    if (host || !state.relay || !state.cast?.video && !state.cast?.audio) { viewer.current?.close(); viewer.current = null; setTimeout(() => setRemote(null), 0); return; }
    const v = new RelayViewer(state.ice, send, setRemote);
    viewer.current = v;
    const off = subscribe((m) => { if (m.t === 'sub-offer' && typeof m.sdp === 'string') void v.offer(m.sdp); });
    v.ask();
    return () => { off(); v.close(); };
  }, [host, state.relay, state.cast?.at, state.cast?.video, state.cast?.audio, state.ice, send, subscribe]);

  // The streamer's bets on this game: the ones announced live, then their recent ones from Jupiter.
  const bets = useMemo(() => {
    const live: Pick2Bet[] = [...state.bets].reverse();
    const seen = new Set(live.map((b) => `${b.marketId}:${b.isYes}`));
    const recent: Pick2Bet[] = (feed?.items ?? []).filter((b) => b.open && (!gameId || b.eventId === gameId) && !seen.has(`${b.marketId}:${b.isYes}`))
      .map((b) => ({ id: b.id, marketId: b.marketId, eventId: b.eventId, isYes: b.isYes, pick: b.pick, usd: b.costUsd, price: b.price }));
    return [...live, ...recent].slice(0, 12);
  }, [state.bets, feed, gameId]);

  const same = (b: Pick2Bet) => {
    const m = ev?.markets.find((x) => x.id === b.marketId) ?? ev?.game.winner.find((x) => x.id === b.marketId);
    if (!m) return;
    setPick({ kind: 'buy', m, isYes: b.isYes });
    setTail({ owner: room, price: b.price });
  };

  if (state.status === 'off') return <main className="gd-main"><p className="gd-empty">Live rooms are not switched on yet.</p></main>;
  const live = !!state.meta?.live;
  const stream = host ? host.stream : remote;

  return (
    <div className="gd-lv-room">
      <div className="gd-lv-stage">
        <div className="gd-lv-vwrap">
          <Video stream={stream} mirrored={!!host} fallback={<><Character owner={room} size={120} ring />{live && !state.hostHere && <small>Back in a moment</small>}</>} />
          <div className="gd-lv-over">
            {live ? <span className="gd-lv-pill"><Bars c="#fff" />LIVE {state.meta ? elapsed(now - state.meta.startedAt) : ''}</span> : <span className="gd-lv-pill off">{state.ended ? 'Ended' : 'Offline'}</span>}
            <span className="gd-lv-count"><Eye />{state.watching}</span>
          </div>
        </div>
        <div className="gd-lv-host">
          <Character owner={room} size={40} />
          <span className="t"><b>{nameOf(room)}<HumanBadge owner={room} /></b>{state.meta?.title && <small>{tidy(state.meta.title)}</small>}</span>
          {!isHost && address !== room && <FollowButton owner={room} small />}
          <button type="button" className="gd-lv-cheer" aria-label="Cheer" onClick={() => send({ t: 'cheer' })}><Heart />{state.cheers || ''}</button>
        </div>
        {gameId && <GamePanel gameId={gameId} onPick={(m, isYes) => { setPick({ kind: 'buy', m, isYes }); setTail(null); }} />}
      </div>

      <aside className="gd-lv-side">
        {pick && ev && (
          <Ticket pick={pick} g={ev.game} tail={tail} over={isOver(ev.score)} onClose={() => { setPick(null); setTail(null); }}
            onPlaced={isHost ? (b) => send({ t: 'bet', ...b }) : undefined} />
        )}
        {bets.length > 0 && (
          <section className="gd-lv-bets" aria-label={isHost ? 'Your bets' : 'Their bets'}>
            {bets.map((b) => <BetRow key={b.id} b={b} mine={isHost} onSame={() => same(b)} />)}
          </section>
        )}
        <section className="gd-lv-chat" aria-label="Chat">
          <div className="lines" aria-live="polite">
            {state.chat.map((c) => (
              <p key={c.id}><Character owner={c.wallet ?? c.name} size={20} /><b>{c.name}</b> {c.text}</p>
            ))}
          </div>
          {address && a.token ? (
            <form className="gd-ag-input" onSubmit={(e) => { e.preventDefault(); if (text.trim() && send({ t: 'chat', text })) setText(''); }}>
              <label htmlFor="lv-say" className="gd-sr">Say something</label>
              <input id="lv-say" value={text} maxLength={140} onChange={(e) => setText(e.target.value)} placeholder="Say something" autoComplete="off" />
              <button type="submit" aria-label="Send" disabled={!text.trim()}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M12 19V5M6 11l6-6 6 6" /></svg></button>
            </form>
          ) : address ? (
            <button type="button" className="gd-ag-cta sm" onClick={() => void a.signIn().catch(() => {})}>Chat</button>
          ) : <SignInButton label="Sign in to chat" className="gd-ag-cta sm" />}
        </section>
      </aside>
    </div>
  );
}

export function LiveRoomScreen({ room }: { room: string }) {
  return <main className="gd-main gd-lv-main"><LiveRoom room={room} /></main>;
}

// ── going live ──────────────────────────────────────────────────────────────────────────────────

export function GoLiveScreen() {
  const a = useAgent();
  const { board } = useGD();
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [camErr, setCamErr] = useState('');
  const params = useSearchParams();
  const pre = params.get('game');
  // Only real people go live: with World ID set up, verifying comes first (the server enforces it too).
  const human = useIsHuman(a.address);
  const needHuman = worldOnClient && !human;
  const [gameId, setGameId] = useState<string>(pre ?? '');
  const [started, setStarted] = useState(false);
  const [busy, setBusy] = useState(false);
  // Coming from a game's room, that game is already picked (and listed even if it is not in the top twelve).
  const liveGames = useMemo(() => {
    const all = (board?.games ?? []).filter((g) => g.live && g.winner.length >= 2);
    const top = all.slice(0, 12);
    const p = pre ? all.find((g) => g.id === pre) : null;
    return p && !top.includes(p) ? [p, ...top.slice(0, 11)] : top;
  }, [board, pre]);
  // One tap: signing in to the room happens on the way, not as a step of its own.
  const go = async () => {
    if (!a.token) { setBusy(true); try { await a.signIn(); } catch { setBusy(false); return; } setBusy(false); }
    setStarted(true);
  };

  const startCam = async () => {
    setCamErr('');
    try { setStream(await navigator.mediaDevices.getUserMedia(CAMERA)); }
    catch { setCamErr('Allow the camera and microphone to go live.'); }
  };
  useEffect(() => () => { stream?.getTracks().forEach((t) => t.stop()); }, [stream]);

  if (!liveConfigured) return <main className="gd-main gd-lv-main"><p className="gd-empty">Live rooms are not switched on yet.</p></main>;
  if (!a.address) return <main className="gd-main gd-lv-main"><section className="gd-ag-screen"><div className="gd-ag-hello"><h1>Go live</h1></div><div className="gd-ag-end"><SignInButton label="Sign in" className="gd-ag-cta" /></div></section></main>;
  if (started && a.token) return <main className="gd-main gd-lv-main"><Studio room={a.address} token={a.token} stream={stream} gameId={gameId} game={tidy(liveGames.find((g) => g.id === gameId)?.title ?? '')} /></main>;

  return (
    <main className="gd-main gd-lv-main">
      <section className="gd-ag-screen">
        <header className="gd-ag-head"><h1>Go live</h1></header>
        <div className="gd-lv-video preview">{stream ? <Video stream={stream} mirrored fallback={null} /> : <div className="none"><button type="button" className="gd-ag-cta sm" onClick={() => void startCam()}>Turn on camera</button></div>}</div>
        {camErr && <p className="gd-note err" role="alert">{camErr}</p>}
        <div className="gd-ag-group">
          <span className="lb">Game</span>
          <div className="gd-lv-pickgame">
            {liveGames.map((g) => (
              <button key={g.id} type="button" className={`gd-ag-choice${gameId === g.id ? ' on' : ''}`} aria-pressed={gameId === g.id} onClick={() => setGameId(g.id)}>{tidy(g.title)}</button>
            ))}
            {!liveGames.length && <span className="gd-note">No games live right now.</span>}
          </div>
        </div>
        {needHuman && (
          <div className="gd-lv-human">
            <b>Only real people go live</b>
            <p>Verify once with World ID. Everyone watching sees you are a real person, not a bot.</p>
            <VerifyHuman />
          </div>
        )}
        <div className="gd-ag-end"><button type="button" className="gd-ag-cta live" disabled={!gameId || busy || needHuman} onClick={() => void go()}>{busy ? 'Starting…' : 'Go live'}</button></div>
      </section>
    </main>
  );
}

/** The streamer's side once live: the room, plus going on air and the camera link. */
function Studio({ room, token, stream, gameId, game }: { room: string; token: string; stream: MediaStream | null; gameId: string; game: string }) {
  const { state, send, subscribe } = useLiveRoom(room, token);
  const [cast, setCast] = useState<CastState>('idle');
  const went = useRef(false);
  useEffect(() => {
    if (state.status !== 'open' || state.you?.role !== 'host' || went.current) return;
    went.current = true;
    if (!state.meta?.live) send({ t: 'go', title: game, game: { id: gameId, title: game } });
  }, [state.status, state.you?.role, state.meta?.live, send, gameId, game]);
  // On air: the camera goes once to the relay, which everyone watching pulls from.
  useEffect(() => {
    if (!stream || !state.relay || !state.meta?.live) return;
    const p = new RelayPublisher(stream, state.ice, send, setCast);
    const off = subscribe((m) => {
      if (m.t === 'pub-ok' && typeof m.sdp === 'string') void p.answer(m.sdp, m.n, m.at);
      if (m.t === 'down') p.stop();
    });
    void p.start();
    return () => { off(); p.stop(); };
  }, [stream, state.relay, state.meta?.live, state.ice, send, subscribe]);
  return (
    <>
      <div className="gd-lv-studio">
        <span className={`gd-lv-pill${state.meta?.live ? '' : ' off'}`}>{state.meta?.live ? <><Bars c="#fff" />You&rsquo;re live</> : 'Starting…'}</span>
        {state.relay === false && <span className="gd-note">Video is not set up yet: chat and bets still work.</span>}
        {state.relay && cast === 'failed' && <span className="gd-note err">The camera link dropped. Retrying…</span>}
        <button type="button" className="gd-ag-ghost danger" onClick={() => { send({ t: 'end' }); stream?.getTracks().forEach((t) => t.stop()); window.location.assign('/gameday/people'); }}>End</button>
      </div>
      <LiveRoom room={room} host={{ stream }} />
    </>
  );
}
