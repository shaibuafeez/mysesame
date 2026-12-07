'use client';

// Going live, camera first. Three screens on one stage:
//   check: your camera fills the stage at once; pick what you are on (a live game, or Bitcoin's
//          5 minute rounds, which are always on) and press the one white button;
//   on air: you on the stage with who is watching, chat over the picture, mic, camera and flip on
//          its edge; beside it the game or the round, your slip, and your bets as they land;
//   ended: how long, the most people watching at once, cheers, and the bets you placed.
// The room is the live worker (infra/live-worker), named by your wallet; the picture goes through
// its relay. Only real numbers from the room are shown: nothing here is made up.

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { isOver, odds, useEventView, useNow } from '@/lib/gd/client';
import { useAgent } from '@/lib/gd/agentClient';
import { usePeopleFeed } from '@/lib/gd/peopleClient';
import { nameOf, usd0 } from '@/lib/gd/people';
import { usePoll } from '@/lib/gd/client';
import { elapsed, liveConfigured, useLiveRoom, type LiveBet } from '@/lib/live/room';
import { CAMERA, RelayPublisher, RelayViewer, type CastState } from '@/lib/live/rtc';
import type { Rounds } from '@/lib/gd/types';
import { useIsHuman } from '@/lib/gd/humanClient';
import { worldOnClient } from '@/lib/gd/world';
import { useLockScroll } from '@/lib/gd/lockScroll';
import type { Mkt } from '@/lib/gd/types';
import { useGD } from './GD';
import Character, { CharacterArt } from './Character';
import Ticket, { type Pick, type Placed } from './Ticket';
import { SignInButton } from './Account';
import { VerifyHuman } from './WorldVerify';
import { RoundsCard, type RoundPick } from './Rounds';
import { Eye, GamePanel, Heart, tidy } from './Live';
import { FollowButton } from './People';
import { Footer } from './Chrome';
import { HumanBadge } from './Human';

/** Bitcoin's 5 minute rounds: something to go live on at any hour. */
const BTC = { id: 'btc-5m', title: 'Bitcoin, 5 min rounds' };
type Lane = { id: string; title: string; btc: boolean };

const I = {
  x: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden><path d="M6 6l12 12M18 6L6 18" /></svg>,
  flip: <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M4 9V7a2 2 0 0 1 2-2h2l1.5-2h5L16 5h2a2 2 0 0 1 2 2v2" /><path d="M20 15v2a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-2" /><path d="M8 12h8M14 9.5l2.5 2.5L14 14.5" /></svg>,
  mic: <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></svg>,
  micOff: <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M15 10V6a3 3 0 0 0-5.7-1.3M9 9v2a3 3 0 0 0 4.6 2.5M5 11a7 7 0 0 0 11.2 5.6M19 11a7 7 0 0 1-.6 2.8M12 18v3M3 3l18 18" /></svg>,
  cam: <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden><rect x="3" y="6" width="13" height="12" rx="3" /><path d="M16 10.5l5-3v9l-5-3" /></svg>,
  camOff: <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M3 3l18 18M10 6h3a3 3 0 0 1 3 3v1.5l5-3v9l-1.8-1.1M16 16a3 3 0 0 1-3 2H6a3 3 0 0 1-3-3V9a3 3 0 0 1 2.2-2.9" /></svg>,
  btc: <svg width="16" height="16" viewBox="0 0 32 32" aria-hidden><circle cx="16" cy="16" r="16" fill="#F7931A" /><path fill="#fff" d="M22.6 14.1c.3-2.1-1.3-3.2-3.4-4l.7-2.8-1.7-.4-.7 2.7-1.4-.3.7-2.8-1.7-.4-.7 2.8-1.1-.3-2.4-.6-.4 1.8s1.3.3 1.2.3c.7.2.8.6.8 1l-.8 3.2v.1l-1.1 4.5c-.1.2-.3.5-.8.4l-1.2-.3-.8 1.9 2.3.6 1.2.3-.7 2.9 1.7.4.7-2.8 1.4.3-.7 2.8 1.7.4.7-2.9c2.9.6 5.1.3 6-2.3.8-2.1 0-3.3-1.5-4.1 1.1-.3 1.9-1 2.1-2.5zm-3.9 5.4c-.5 2.1-4.1 1-5.3.7l.9-3.7c1.2.3 4.9.9 4.4 3zm.6-5.5c-.5 1.9-3.5.9-4.4.7l.9-3.4c1 .2 4.1.7 3.5 2.7z" /></svg>,
};

/** The microphone's loudness, 0 to 1, a dozen times a second (for the level bars). */
function useLevel(stream: MediaStream | null, on: boolean): number {
  const [level, setLevel] = useState(0);
  useEffect(() => {
    const track = stream?.getAudioTracks()[0];
    if (!track || !on || typeof AudioContext === 'undefined') return;
    const ctx = new AudioContext();
    const an = ctx.createAnalyser(); an.fftSize = 256;
    ctx.createMediaStreamSource(new MediaStream([track])).connect(an);
    const buf = new Uint8Array(an.frequencyBinCount);
    let raf = 0, last = 0;
    const tick = (t: number) => {
      raf = requestAnimationFrame(tick);
      if (t - last < 80) return;
      last = t;
      an.getByteTimeDomainData(buf);
      let sum = 0;
      for (const v of buf) sum += ((v - 128) / 128) ** 2;
      setLevel(Math.min(1, Math.sqrt(sum / buf.length) * 4));
    };
    raf = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(raf); void ctx.close(); setLevel(0); };
  }, [stream, on]);
  return level;
}

function Level({ v }: { v: number }) {
  return <span className="gd-gl-lvl" aria-hidden>{[0.55, 1, 0.75, 0.4].map((k, i) => <i key={i} style={{ transform: `scaleY(${Math.max(0.18, Math.min(1, v * k * 1.6))})` }} />)}</span>;
}

/** Your own camera, mirrored like a mirror when it faces you. */
function Cam({ stream, mirror }: { stream: MediaStream; mirror: boolean }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => { if (ref.current) ref.current.srcObject = stream; }, [stream]);
  return <video ref={ref} className={`gd-gl-cam${mirror ? ' mirror' : ''}`} autoPlay playsInline muted />;
}

export function GoLiveScreen() {
  const a = useAgent();
  const router = useRouter();
  const params = useSearchParams();
  const { board } = useGD();
  const { state, send, subscribe } = useLiveRoom(a.address ?? '', a.token);
  const human = useIsHuman(a.address);
  const needHuman = worldOnClient && !human;

  // What you can go live on: Bitcoin's rounds always, and the games being played right now.
  const lanes: Lane[] = useMemo(() => {
    const games = (board?.games ?? []).filter((g) => g.live && g.winner.length >= 2);
    const pre = params.get('game');
    const first = pre ? games.find((g) => g.id === pre) : null;
    const list = [...(first ? [first] : []), ...games.filter((g) => g !== first)].slice(0, 10);
    return [{ ...BTC, btc: true }, ...list.map((g) => ({ id: g.id, title: tidy(g.title), btc: false }))];
  }, [board, params]);
  const [chosen, setChosen] = useState<string | null>(null);
  const laneId = chosen ?? (params.get('game') && lanes.some((l) => l.id === params.get('game')) ? params.get('game')! : BTC.id);
  const lane = lanes.find((l) => l.id === laneId) ?? lanes[0];

  // The camera starts as you arrive. Turned down, the stage shows your drawn face instead.
  const [facing, setFacing] = useState<'user' | 'environment'>('user');
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [camErr, setCamErr] = useState(false);
  const [camTry, setCamTry] = useState(0);
  const [flips, setFlips] = useState(false);
  useEffect(() => {
    let dead = false, got: MediaStream | null = null;
    const video = { ...(CAMERA.video as MediaTrackConstraints), facingMode: facing };
    navigator.mediaDevices?.getUserMedia({ ...CAMERA, video })
      .then((s) => { if (dead) { s.getTracks().forEach((t) => t.stop()); return; } got = s; setStream(s); setCamErr(false); })
      .catch(() => { if (!dead) setCamErr(true); });
    navigator.mediaDevices?.enumerateDevices().then((d) => { if (!dead) setFlips(d.filter((x) => x.kind === 'videoinput').length > 1); }).catch(() => {});
    return () => { dead = true; got?.getTracks().forEach((t) => t.stop()); };
  }, [facing, camTry]);

  const [mic, setMic] = useState(true);
  const [cam, setCam] = useState(true);
  const level = useLevel(stream, mic);
  const live = !!state.meta?.live;
  useEffect(() => {
    stream?.getAudioTracks().forEach((t) => { t.enabled = mic; });
    stream?.getVideoTracks().forEach((t) => { t.enabled = cam; });
    if (live) send({ t: 'air', cam, mic });
  }, [stream, mic, cam, live, send]);

  // On air, the picture goes once to the relay; everyone watching pulls it from there.
  const [cast, setCast] = useState<CastState>('idle');
  useEffect(() => {
    if (!stream || !state.relay || !live || state.status !== 'open') return;
    const p = new RelayPublisher(stream, state.ice, send, setCast);
    const off = subscribe((m) => {
      if (m.t === 'pub-ok' && typeof m.sdp === 'string') void p.answer(m.sdp, m.n, m.at);
      if (m.t === 'down') p.stop();
    });
    void p.start();
    return () => { off(); p.stop(); };
  }, [stream, state.relay, state.status, live, state.ice, send, subscribe]);

  // One press: signing in to the room happens on the way, then the room goes live.
  const [want, setWant] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const ready = state.status === 'open' && state.you?.role === 'host';
  const sent = useRef(false);
  const goNow = useCallback((l: Lane) => send({ t: 'go', title: l.title, game: { id: l.id, title: l.title } }), [send]);
  useEffect(() => {
    if (!want || !ready || live || sent.current) return;
    sent.current = true;
    goNow(lane);
  }, [want, ready, live, lane, goNow]);
  const press = async () => {
    setErr('');
    sent.current = false;
    setWant(true);
    if (a.token) return;
    setBusy(true);
    try { await a.signIn(); } catch (e) { setWant(false); setErr(e instanceof Error ? e.message : 'Signing in did not finish.'); }
    setBusy(false);
  };

  const close = () => { if (window.history.length > 1) router.back(); else router.push('/gameday/live'); };
  const phase: 'check' | 'air' | 'ended' = live ? 'air' : state.ended && state.meta?.endedAt ? 'ended' : 'check';
  useLockScroll(phase === 'check', '(max-width: 760px)');

  if (!liveConfigured) return <main className="gd-main"><p className="gd-empty">Live rooms are not switched on yet.</p></main>;

  const stage = (
    <div className={`gd-gl-stage ${phase}`}>
      {stream && cam && !camErr ? <Cam stream={stream} mirror={facing === 'user'} /> : (
        <div className="gd-gl-sand">{a.address && <div className="art"><CharacterArt owner={a.address} width={300} height={300} /></div>}</div>
      )}
      <div className="gd-gl-scrim top" aria-hidden />
      <div className="gd-gl-scrim bottom" aria-hidden />
      {phase === 'check' && (
        <div className="gd-gl-topbar">
          <button type="button" className="gd-gl-glass round" aria-label="Close" onClick={close}>{I.x}</button>
          <span className="gd-gl-glass chip">{mic ? <Level v={level} /> : I.micOff}{camErr ? 'Camera off' : stream ? 'Ready' : 'Starting camera'}</span>
          {flips ? <button type="button" className="gd-gl-glass round" aria-label={facing === 'user' ? 'Use the back camera' : 'Use the front camera'} onClick={() => setFacing((f) => (f === 'user' ? 'environment' : 'user'))}>{I.flip}</button> : <span className="gd-gl-spacer" />}
        </div>
      )}
      {phase === 'air' && <OnAirTop state={state} onEnd={() => { send({ t: 'end' }); }} />}
      {phase === 'air' && (
        <div className="gd-gl-edge">
          <button type="button" className={`gd-gl-glass round${mic ? '' : ' off'}`} aria-pressed={!mic} aria-label={mic ? 'Mute the microphone' : 'Turn the microphone on'} onClick={() => setMic((v) => !v)}>{mic ? I.mic : I.micOff}</button>
          <button type="button" className={`gd-gl-glass round${cam ? '' : ' off'}`} aria-pressed={!cam} aria-label={cam ? 'Turn the camera off' : 'Turn the camera on'} onClick={() => setCam((v) => !v)}>{cam ? I.cam : I.camOff}</button>
          {flips && <button type="button" className="gd-gl-glass round" aria-label="Flip the camera" onClick={() => setFacing((f) => (f === 'user' ? 'environment' : 'user'))}>{I.flip}</button>}
        </div>
      )}
      {phase === 'air' && <Bubbles chat={state.chat} />}
      {phase === 'air' && state.relay && cast === 'failed' && <span className="gd-gl-glass chip warn">Reconnecting the picture</span>}

      {phase === 'check' && (
        <div className="gd-gl-bottom">
          {camErr && <button type="button" className="gd-gl-glass chip" onClick={() => setCamTry((n) => n + 1)}>{I.cam}Allow the camera</button>}
          <div className="gd-gl-lanes" role="radiogroup" aria-label="What you are going live on">
            {lanes.map((l) => (
              <button key={l.id} type="button" role="radio" aria-checked={l.id === lane.id} className={`gd-gl-lane${l.id === lane.id ? ' on' : ''}`} onClick={() => setChosen(l.id)}>
                {l.btc ? I.btc : <i className="dot" aria-hidden />}{l.title}
              </button>
            ))}
          </div>
          {!a.address ? (
            <SignInButton label="Sign in to go live" className="gd-gl-signin" />
          ) : needHuman ? (
            <div className="gd-gl-human"><b>Only real people go live</b><VerifyHuman /></div>
          ) : (
            <button type="button" className={`gd-gl-shutter${(ready || !a.token) && !busy && !want ? ' ready' : ''}`} disabled={busy || (want && !live)} onClick={() => void press()} aria-label={`Go live on ${lane.title}`}>
              <span className="ring" aria-hidden /><span className="core">{busy || want ? <i className="spin" aria-hidden /> : 'Go live'}</span>
            </button>
          )}
          {err ? <p className="gd-gl-note err" role="alert">{err}</p> : <p className="gd-gl-note">Your face, bets and record are public.</p>}
        </div>
      )}
    </div>
  );

  if (phase === 'check') return <main className="gd-gl check">{stage}<Footer over /></main>;
  if (phase === 'ended') return <main className="gd-gl ended"><Ended state={state} owner={a.address ?? ''} onAgain={() => { sent.current = true; goNow(lane); }} /></main>;
  return (
    <main className="gd-gl air">
      {stage}
      <Desk laneId={state.meta?.game?.id ?? lane.id} bets={state.bets} owner={a.address ?? ''} host
        onPlaced={(b) => send({ t: 'bet', ...b })} say={<Say send={send} />} />
    </main>
  );
}

type Room = ReturnType<typeof useLiveRoom>['state'];

function OnAirTop({ state, onEnd }: { state: Room; onEnd: () => void }) {
  const now = useNow(1000);
  const [sure, setSure] = useState(false);
  useEffect(() => { if (!sure) return; const t = setTimeout(() => setSure(false), 4000); return () => clearTimeout(t); }, [sure]);
  return (
    <div className="gd-gl-topbar">
      <span className="gd-gl-glass chip live"><i className="rec" aria-hidden />LIVE {state.meta ? elapsed(now - state.meta.startedAt) : ''}</span>
      <span className="gd-gl-glass chip" aria-label={`${state.watching} watching`}>
        {state.faces.length > 0 && <span className="gd-gl-faces">{state.faces.slice(0, 3).map((f) => <Character key={f} owner={f} size={20} />)}</span>}
        <Eye />{state.watching}
      </span>
      {state.cheers > 0 && <span className="gd-gl-glass chip"><Heart />{state.cheers}</span>}
      <span className="gd-gl-spacer" />
      {sure ? <button type="button" className="gd-gl-glass chip end sure" onClick={onEnd}>End stream</button>
        : <button type="button" className="gd-gl-glass chip end" onClick={() => setSure(true)}>End</button>}
    </div>
  );
}

/** The last few chat lines over the bottom of the picture. */
function Bubbles({ chat }: { chat: Room['chat'] }) {
  const last = chat.slice(-3);
  if (!last.length) return null;
  return (
    <div className="gd-gl-bubbles" aria-live="polite">
      {last.map((c) => <p key={c.id} className="gd-gl-glass bubble"><Character owner={c.wallet ?? c.name} size={22} /><span><b>{c.wallet ? nameOf(c.wallet) : c.name}</b>{c.text}</span></p>)}
    </div>
  );
}

/** The chat box. */
function Say({ send }: { send: (m: Record<string, unknown>) => boolean }) {
  const [text, setText] = useState('');
  return (
    <form className="gd-ag-input gd-gl-say" onSubmit={(e) => { e.preventDefault(); if (text.trim() && send({ t: 'chat', text })) setText(''); }}>
      <label htmlFor="gl-say" className="gd-sr">Say something</label>
      <input id="gl-say" value={text} maxLength={140} onChange={(e) => setText(e.target.value)} placeholder="Say something" autoComplete="off" />
      <button type="submit" aria-label="Send" disabled={!text.trim()}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M12 19V5M6 11l6-6 6 6" /></svg></button>
    </form>
  );
}

type Slip = (Pick & { roundId?: string; tail?: { owner: string; price: number } }) | null;

/** Beside the picture: what the stream is on, the slip, the streamer's bets as they land (with the
 *  same bet or the other side for viewers), and the chat box. */
function Desk({ laneId, bets, owner, host, onPlaced, say }: { laneId: string; bets: LiveBet[]; owner: string; host?: boolean; onPlaced?: (b: Placed) => void; say: React.ReactNode }) {
  const btc = laneId === BTC.id;
  const { data: ev } = useEventView(btc ? '' : laneId);
  const { data: rd } = usePoll<Rounds>(btc ? '/api/gd/rounds' : null, 5000);
  const [pick, setPick] = useState<Slip>(null);
  const pickGame = (m: Mkt, isYes: boolean) => setPick({ kind: 'buy', m, isYes });
  const pickRound = useCallback((p: RoundPick) => setPick({ kind: 'buy', m: p.m, isYes: p.isYes, label: p.label, roundId: p.roundId }), []);
  const unpick = useCallback(() => setPick(null), []);
  useLockScroll(!!pick);
  // On a wide screen the slip opens in the column, so bring it into view.
  const slip = useRef<HTMLDivElement>(null);
  useEffect(() => { if (pick && window.matchMedia('(min-width: 761px)').matches) slip.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, [pick]);
  // A bet on the stream as a market you can take now: the round still open, or the game's market.
  const round = rd?.live['5m'] ?? null;
  const marketOf = (b: LiveBet): { m: Mkt; roundId?: string } | null => {
    if (btc) return round && round.m.id === b.marketId ? { m: round.m, roundId: round.id } : null;
    const m = ev?.markets.find((x) => x.id === b.marketId) ?? ev?.game.winner.find((x) => x.id === b.marketId);
    return m ? { m } : null;
  };
  const follow = (b: LiveBet, same: boolean) => {
    const at = marketOf(b);
    if (!at) return;
    setPick({ kind: 'buy', m: at.m, isYes: same ? b.isYes : !b.isYes, roundId: at.roundId, tail: same ? { owner, price: b.price } : undefined });
  };
  const list = [...bets].reverse();
  const g = btc ? (pick?.roundId ? { id: pick.roundId } : null) : ev?.game ?? null;
  return (
    <section className="gd-gl-desk" aria-label={host ? 'Your bets on stream' : 'Their bets'}>
      {btc ? <RoundsCard fixed="5m" onPick={pickRound} onLock={unpick} /> : <GamePanel gameId={laneId} onPick={pickGame} />}
      {pick && <button type="button" className="gd-tk-scrim" aria-label="Close ticket" onClick={unpick} />}
      {pick && g && (
        <div className="gd-tkwrap" ref={slip}>
          <Ticket pick={pick} g={g} tail={pick.kind === 'buy' ? pick.tail ?? null : null} over={!btc && isOver(ev?.score)} onClose={unpick} onPlaced={host ? onPlaced : undefined} />
        </div>
      )}
      <div className="gd-gl-mine">
        <h3>{host ? 'Your bets on stream' : `${nameOf(owner)}\u2019s bets`}</h3>
        {list.length === 0 ? <p className="gd-gl-empty">{host ? 'Bets you place here show on everyone\u2019s screen.' : 'Their bets show here the moment they land.'}</p> : list.map((b) => {
          const open = !host && !!marketOf(b);
          return (
            <div key={b.id} className="row">
              <span className="t"><b>{usd0(b.usd)} on {b.pick}</b><small>at {odds(b.price)}</small></span>
              {open && <span className="acts"><button type="button" className="gd-pill ink sm" onClick={() => follow(b, true)}>Same bet</button><button type="button" className="gd-pill glass sm" onClick={() => follow(b, false)}>Bet against</button></span>}
            </div>
          );
        })}
      </div>
      {say}
    </section>
  );
}

/** After the stream: real numbers from the room, then go again or leave. */
function Ended({ state, owner, onAgain }: { state: Room; owner: string; onAgain: () => void }) {
  const m = state.meta!;
  const mins = Math.max(1, Math.round(((m.endedAt ?? m.startedAt) - m.startedAt) / 60_000));
  const staked = state.bets.reduce((x, b) => x + b.usd, 0);
  return (
    <section className="gd-gl-end">
      <Character owner={owner} size={84} ring />
      <h1 className="d">Stream ended</h1>
      <p className="sub">{m.game?.title ?? m.title}</p>
      <div className="tiles">
        <div><small>Live for</small><b className="d">{mins} min</b></div>
        <div><small>Most watching</small><b className="d">{m.peak ?? 0}</b></div>
        <div><small>Cheers</small><b className="d">{state.cheers}</b></div>
        <div><small>Bets</small><b className="d">{state.bets.length}</b>{staked > 0 && <em>{usd0(staked)} staked</em>}</div>
      </div>
      {state.bets.length > 0 && (
        <ul className="bets">{state.bets.map((b) => <li key={b.id}><span>{b.pick}</span><b>{usd0(b.usd)}</b></li>)}</ul>
      )}
      <div className="acts">
        <button type="button" className="gd-pill ink" onClick={onAgain}>Go live again</button>
        <Link href="/gameday/live" className="gd-pill glass">Done</Link>
      </div>
    </section>
  );
}

// ── watching ────────────────────────────────────────────────────────────────────────────────────

/** Someone else's picture from the relay. It starts muted, as browsers only autoplay silent video. */
function Remote({ stream, muted }: { stream: MediaStream; muted: boolean }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => { if (ref.current) ref.current.srcObject = stream; }, [stream]);
  return <video ref={ref} className="gd-gl-cam" autoPlay playsInline muted={muted} />;
}

/** Hearts that float up from the cheer button, one per press. */
function useHearts() {
  const [hearts, setHearts] = useState<number[]>([]);
  const n = useRef(0);
  const add = useCallback(() => {
    const id = ++n.current;
    setHearts((h) => [...h.slice(-8), id]);
    setTimeout(() => setHearts((h) => h.filter((x) => x !== id)), 1300);
  }, []);
  return [hearts, add] as const;
}

/** A live room, for anyone watching it. Your own room is your studio, so it opens that instead. */
export function WatchScreen({ room }: { room: string }) {
  const a = useAgent();
  const router = useRouter();
  const mine = !!a.address && a.address === room;
  useEffect(() => { if (mine) router.replace('/gameday/live/go'); }, [mine, router]);
  const { state, send, subscribe } = useLiveRoom(mine ? '' : room, a.token);
  const { data: feed } = usePeopleFeed(mine ? [] : [room]);
  const now = useNow(1000);
  const live = !!state.meta?.live;
  const laneId = state.meta?.game?.id ?? '';

  // The picture comes through the relay whenever the streamer is sending one.
  const [remote, setRemote] = useState<MediaStream | null>(null);
  useEffect(() => {
    if (!state.relay || !live || (!state.cast?.video && !state.cast?.audio)) { const t = setTimeout(() => setRemote(null), 0); return () => clearTimeout(t); }
    const v = new RelayViewer(state.ice, send, setRemote);
    const off = subscribe((m) => { if (m.t === 'sub-offer' && typeof m.sdp === 'string') void v.offer(m.sdp); });
    v.ask();
    return () => { off(); v.close(); };
  }, [state.relay, live, state.cast?.at, state.cast?.video, state.cast?.audio, state.ice, send, subscribe]);
  const [muted, setMuted] = useState(true);
  const [hearts, heart] = useHearts();
  const cheer = () => { send({ t: 'cheer' }); heart(); };

  // Their bets on this stream as they land, then their other open bets on the same game.
  const bets = useMemo(() => {
    const seen = new Set(state.bets.map((b) => `${b.marketId}:${b.isYes}`));
    const recent: LiveBet[] = laneId && laneId !== BTC.id ? (feed?.items ?? [])
      .filter((b) => b.open && b.eventId === laneId && !seen.has(`${b.marketId}:${b.isYes}`))
      .map((b) => ({ id: b.id, eventId: b.eventId, marketId: b.marketId, isYes: b.isYes, pick: b.pick, usd: b.costUsd, price: b.price, signature: '', ts: b.at }))
      .reverse() : [];
    return [...recent, ...state.bets].slice(-12);
  }, [state.bets, feed, laneId]);

  if (mine) return <main className="gd-gl" />;
  if (state.status === 'off') return <main className="gd-main"><p className="gd-empty">Live rooms are not switched on yet.</p></main>;
  const showVideo = !!remote && !!state.cast?.video;
  const away = live && !state.hostHere;

  return (
    <main className="gd-gl air watch">
      <div className="gd-gl-stage air">
        {remote && <Remote stream={remote} muted={muted} />}
        {!showVideo && <div className="gd-gl-sand"><div className="art"><CharacterArt owner={room} width={300} height={300} /></div></div>}
        <div className="gd-gl-scrim top" aria-hidden />
        <div className="gd-gl-scrim bottom" aria-hidden />
        <div className="gd-gl-topbar">
          <button type="button" className="gd-gl-glass round" aria-label="Back" onClick={() => (window.history.length > 1 ? router.back() : router.push('/gameday/live'))}>{I.x}</button>
          {live ? <span className="gd-gl-glass chip live"><i className="rec" aria-hidden />LIVE {state.meta ? elapsed(now - state.meta.startedAt) : ''}</span>
            : <span className="gd-gl-glass chip">{state.status === 'connecting' ? 'Joining' : 'Ended'}</span>}
          <span className="gd-gl-glass chip" aria-label={`${state.watching} watching`}>
            {state.faces.length > 0 && <span className="gd-gl-faces">{state.faces.slice(0, 3).map((f) => <Character key={f} owner={f} size={20} />)}</span>}
            <Eye />{state.watching}
          </span>
          <span className="gd-gl-spacer" />
          {remote && state.cast?.audio && muted && <button type="button" className="gd-gl-glass chip" onClick={() => setMuted(false)}>{I.micOff}Tap for sound</button>}
        </div>
        {away && <span className="gd-gl-glass chip warn">Back in a moment</span>}
        {state.pictureFull && <span className="gd-gl-glass chip warn">The picture is full right now. Bets and chat still work.</span>}
        <div className="gd-gl-edge">
          <button type="button" className="gd-gl-glass round big" aria-label="Cheer" onClick={cheer} disabled={!live}><Heart /></button>
          {state.cheers > 0 && <small className="gd-gl-n">{state.cheers}</small>}
          <span className="gd-gl-hearts" aria-hidden>{hearts.map((h) => <i key={h} style={{ ['--x' as string]: `${(h * 37) % 28 - 14}px` }}><Heart /></i>)}</span>
        </div>
        <Bubbles chat={state.chat} />
        <div className="gd-gl-host">
          <Character owner={room} size={40} />
          <span className="t"><b>{nameOf(room)}<HumanBadge owner={room} size={13} /></b><small>{state.meta ? tidy(state.meta.game?.title ?? state.meta.title) : ''}</small></span>
          <FollowButton owner={room} small />
        </div>
      </div>
      {live || state.bets.length ? (
        <Desk laneId={laneId} bets={bets} owner={room}
          say={a.address && a.token ? <Say send={send} /> : a.address
            ? <button type="button" className="gd-pill ink" onClick={() => void a.signIn().catch(() => {})}>Join the chat</button>
            : <SignInButton label="Sign in to chat" className="gd-pill ink" />} />
      ) : (
        <section className="gd-gl-desk gd-gl-off">
          <h2 className="gd-gl-h">{state.status === 'connecting' ? 'Joining the room' : `${nameOf(room)} is not live`}</h2>
          {state.status !== 'connecting' && <p className="gd-gl-empty">Follow them and their next stream shows up in Live.</p>}
          <Link href="/gameday/live" className="gd-pill glass">See who is live</Link>
        </section>
      )}
    </main>
  );
}
