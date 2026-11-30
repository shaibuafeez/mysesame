'use client';

// The camera link, through Cloudflare's relay.
//
// Only the caller's face and voice are video. The caller's browser sends them ONCE, to the relay;
// each viewer's browser pulls them from the relay. The room worker arranges both ends over the room's
// own socket (infra/room-worker/src/live.ts, live-rtc.ts) and holds the relay's secret. So a caller's
// upload is the same for three viewers or three thousand, and no browser ever connects to another:
// nobody in a room learns anyone else's network address.
//
// The round, the price and everyone's calls are not video at all. Each viewer's page draws them.

/** One good copy to the relay: it is sent once however many people watch. A face in a tile needs no
 *  more than this, and what the relay sends on to viewers is what the site pays for (about a third of
 *  a gigabyte per viewer per hour at this rate). */
const VIDEO_BITS = 700_000;

export const CAMERA: MediaStreamConstraints = {
  video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 640 }, frameRate: { ideal: 24, max: 30 } },
  audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
};

type Send = (m: Record<string, unknown>) => boolean;
/** `failed` is a link that dropped and is being set up again; `down` is one that stayed down after every try. */
export type CastState = 'idle' | 'connecting' | 'live' | 'failed' | 'down';

const close = (pc: RTCPeerConnection | null) => { if (pc) { try { pc.close(); } catch { /* already closed */ } } };

/** The caller's side: their camera and microphone, offered to the relay through the room. */
export class RelayPublisher {
  private pc: RTCPeerConnection | null = null;
  /** Counts the attempts, so an answer that comes back late is not taken for the current one's. */
  private seq = 0;
  /** The room's name for the attempt now under way, to tell it when the camera is really flowing. */
  private at: number | null = null;
  constructor(private stream: MediaStream, private ice: RTCIceServer[], private send: Send, private onState: (s: CastState) => void = () => {}) {}

  /** Is the camera reaching the relay right now? */
  get live() { return this.pc?.connectionState === 'connected'; }
  /** Is `n` the attempt now under way? */
  isCurrent(n: unknown) { return n === this.seq; }

  /** Tell the room the camera is reaching the relay, so it can start offering the picture. Viewers
   *  are only offered it after this: the relay refuses a pull from a camera that is not sending yet. */
  tellUp() { if (this.live && this.at != null) this.send({ t: 'pub-live', at: this.at }); }

  async start() {
    this.stop();
    this.at = null;
    const n = ++this.seq;
    const pc = new RTCPeerConnection({ iceServers: this.ice, bundlePolicy: 'max-bundle' });
    this.pc = pc;
    pc.onconnectionstatechange = () => {
      if (this.pc !== pc) return;
      if (pc.connectionState === 'connected') { this.onState('live'); this.tellUp(); }
      else if (pc.connectionState === 'failed' || pc.connectionState === 'disconnected') this.onState('failed');
    };
    try {
      const sent = this.stream.getTracks().map((t) => ({
        kind: t.kind,
        tr: pc.addTransceiver(t, { direction: 'sendonly', streams: [this.stream], ...(t.kind === 'video' ? { sendEncodings: [{ maxBitrate: VIDEO_BITS }] } : {}) }),
      }));
      await pc.setLocalDescription(await pc.createOffer());
      if (this.pc !== pc || !pc.localDescription) return;
      // A fresh name each time: a viewer still holding the last session's tracks must not mix them up.
      const tag = Math.random().toString(36).slice(2, 10);
      this.onState('connecting');
      if (!this.send({ t: 'pub', n, sdp: pc.localDescription.sdp, tracks: sent.map(({ kind, tr }) => ({ mid: tr.mid, trackName: `${kind}-${tag}`, kind })) })) this.onState('failed');
    } catch { if (this.pc === pc) this.onState('failed'); }
  }

  /** The relay's answer to attempt `n`, which the room passes back as `pub-ok` with its own name for it. */
  async answer(sdp: string, n: unknown, at?: unknown) {
    const pc = this.pc;
    if (!pc || n !== this.seq || pc.signalingState !== 'have-local-offer') return;
    this.at = typeof at === 'number' ? at : null;
    try { await pc.setRemoteDescription({ type: 'answer', sdp }); } catch { if (this.pc === pc) this.onState('failed'); }
  }

  stop() { this.seq++; const pc = this.pc; this.pc = null; close(pc); }
}

/** A viewer's side: asks the room for the picture, answers the relay's offer, hands over what arrives. */
export class RelayViewer {
  private pc: RTCPeerConnection | null = null;
  constructor(private ice: RTCIceServer[], private send: Send, private onStream: (s: MediaStream | null) => void) {}

  ask() { return this.send({ t: 'sub' }); }

  /** The relay's offer of the caller's tracks, which the room passes on as `sub-offer`. */
  async offer(sdp: string) {
    this.close();
    const pc = new RTCPeerConnection({ iceServers: this.ice, bundlePolicy: 'max-bundle' });
    this.pc = pc;
    const tracks: MediaStreamTrack[] = [];
    // A new stream object per track, so the page notices the picture joining the sound.
    pc.ontrack = (e) => { if (this.pc !== pc) return; tracks.push(e.track); this.onStream(new MediaStream(tracks)); };
    pc.onconnectionstatechange = () => { if (this.pc === pc && (pc.connectionState === 'failed' || pc.connectionState === 'closed')) this.onStream(null); };
    try {
      await pc.setRemoteDescription({ type: 'offer', sdp });
      await pc.setLocalDescription(await pc.createAnswer());
      if (this.pc === pc && pc.localDescription && !this.send({ t: 'sub-ans', sdp: pc.localDescription.sdp })) this.onStream(null);
    } catch { if (this.pc === pc) this.onStream(null); }
  }

  close() { const pc = this.pc; this.pc = null; close(pc); }
}
