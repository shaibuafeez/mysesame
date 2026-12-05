// A live price chart that glides, drawn on a canvas every animation frame.
//
// Five things make a discrete feed read as continuous motion (learned from DeepBook's Predict chart):
//   1. X is wall-clock time and the window slides every frame, so the line glides instead of being
//      shoved left one step whenever a tick lands.
//   2. The line records an EASED head, sampled every 100 ms, not raw ticks: a new price only moves
//      the head's target, so a jump becomes a curve instead of a cliff.
//   3. The Y axis eases toward a padded goal and only re-targets when the price leaves the band or
//      the band grows much wider than the data, so a flat market does not lurch.
//   4. A monotone cubic (harmonic-mean tangents) draws the curve, so it never overshoots into a
//      price that never traded. Wide gaps draw straight.
//   5. The head pulses on a slow period, so a quiet market still reads as live.
// Colours come from the page's own tokens (--up, --dn, --ink, --bg), so light and dark both work.

export type LivePoint = { t: number; v: number }; // t in ms since epoch

export interface LiveChartHandle {
  /** Feed observations: history (merged in front) or live ticks (move the head). */
  push(points: LivePoint[]): void;
  /** A level to draw across the chart (the entry price of an open position), or null. */
  setTarget(value: number | null, label?: string): void;
  /** Which way is winning: 'up' colours the line green above the target, 'down' below it. */
  setWinning(dir: 'up' | 'down' | null): void;
  /** A fixed window instead of a sliding one (an up or down round): x runs from its open to a finish
   *  line at its close, the last `lockMs` is shaded, and the line and the space between it and the
   *  target take the winning side's colour on each side of the target. Null slides again. */
  setWindow(w: { t0: number; t1: number; lockMs?: number } | null): void;
  destroy(): void;
}

const TRAIL_STEP_MS = 100;
const EASE_TAU_MS = 250;
const BAND_PAD = 0.08;
const SHRINK_TRIGGER = 1.4;
const RETARGET_SNAP_MS = 1500;
const EDGE_PAD = 0.06;
const PULSE_MS = 1600;
const LEAD_GAP = 0.05;
const CURVE_MAX_GAP_PX = 48;
const FONT = '-apple-system, BlinkMacSystemFont, "SF Pro Text", system-ui, sans-serif';

const niceStep = (range: number, maxTicks: number) => {
  const raw = range / Math.max(1, maxTicks);
  const mag = Math.pow(10, Math.floor(Math.log10(raw || 1)));
  const f = raw / mag;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * mag;
};
const MIN = 60_000, HOUR = 3_600_000, DAY = 86_400_000;
const TIME_STEPS = [2 * MIN, 5 * MIN, 10 * MIN, 15 * MIN, 30 * MIN, HOUR, 2 * HOUR, 3 * HOUR, 6 * HOUR, 12 * HOUR, DAY, 2 * DAY, 7 * DAY];

function css(el: Element, name: string, fallback: string) {
  const v = getComputedStyle(el).getPropertyValue(name).trim();
  return v || fallback;
}
function rgba(color: string, a: number) {
  const m = color.match(/^#([0-9a-f]{6})$/i);
  if (!m) return color;
  const n = parseInt(m[1], 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

export function createLiveChart(canvas: HTMLCanvasElement, opts: { spanMs: number; axisRight?: number; compact?: boolean }): LiveChartHandle {
  const ctx = canvas.getContext('2d')!;
  const spanMs = opts.spanMs;
  const axisRight = opts.axisRight ?? 64;
  const reduce = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  let trail: LivePoint[] = [];
  let headTarget: number | null = null;
  let lastObsT = 0;
  let head: number | null = null;
  let target: number | null = null;
  let targetLabel = '';
  let labelSpot: { x: number; d: number } | null = null; // where a round's target label last sat
  let winning: 'up' | 'down' | null = null;
  let win: { t0: number; t1: number; lockMs: number } | null = null;
  let scale: { lo: number; hi: number; goalLo: number; goalHi: number; goalT0: number } | null = null;
  let lastFrame = 0;
  let raf = 0;
  let dead = false;
  let live = false;
  let tokens: { at: number; up: string; dn: string; i: string; bg: string } | null = null;

  const resize = () => {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
  ro?.observe(canvas);

  const money = (v: number, step: number) => {
    const dp = step < 0.1 ? 3 : step < 1 ? 2 : 0;
    return `${opts.compact ? '' : '$'}${v.toLocaleString('en-US', { minimumFractionDigits: dp, maximumFractionDigits: dp })}`;
  };
  const timeLabel = (t: number) => {
    const d = new Date(t);
    if (spanMs > 2 * DAY) return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  };

  const frame = (perfNow: number) => {
    if (dead) return;
    raf = requestAnimationFrame(frame);
    paint(perfNow);
  };

  const paint = (perfNow: number) => {
    const now = Date.now();
    const dt = lastFrame ? Math.min(200, perfNow - lastFrame) : 16;
    lastFrame = perfNow;
    resize();
    const W = canvas.clientWidth, H = canvas.clientHeight;
    if (!W || !H) return;
    // Theme colours, re-read about once a second (a theme switch shows within a second).
    if (!tokens || now - tokens.at > 1000) tokens = { at: now, up: css(canvas, '--up', '#3CC383'), dn: css(canvas, '--dn', '#FF6B4A'), i: css(canvas, '--i', '255, 255, 255'), bg: css(canvas, '--bg', '#000000') };
    const { up, dn, bg } = tokens;
    const ink = (a: number) => `rgba(${tokens!.i},${a})`;

    // 2: ease the head toward the latest price and record the eased head into the trail
    // Nothing is drawn past the history until a live price exists (it may lag the history).
    if (headTarget != null && live) {
      const k = reduce ? 1 : 1 - Math.exp(-dt / EASE_TAU_MS);
      head = head == null ? headTarget : head + (headTarget - head) * k;
      const lastT = trail.length ? trail[trail.length - 1].t : 0;
      if (now - lastT >= TRAIL_STEP_MS) trail.push({ t: now, v: head });
    }
    const span = win ? win.t1 - win.t0 : spanMs;
    const t0 = win ? win.t0 : now - spanMs, t1 = win ? win.t1 + span * 0.012 : now + spanMs * LEAD_GAP;
    while (trail.length > 2 && trail[1].t < t0 - span * 0.1) trail.shift();
    ctx.clearRect(0, 0, W, H);
    if (trail.length < 2 || head == null) return;

    // 3: the eased Y axis
    let lo = Infinity, hi = -Infinity;
    for (const p of trail) if (p.t >= t0) { if (p.v < lo) lo = p.v; if (p.v > hi) hi = p.v; }
    if (!isFinite(lo)) return;
    const floor = head * 0.0015; // a quiet stretch reads as quiet instead of magnifying cents
    if (hi - lo < floor) { const m = (lo + hi) / 2; lo = m - floor / 2; hi = m + floor / 2; }
    // A round's line is the whole point of its chart, so it always stays in view.
    if (target != null && (win || (target > lo - (hi - lo) && target < hi + (hi - lo)))) { lo = Math.min(lo, target); hi = Math.max(hi, target); }
    const pad = (hi - lo) * BAND_PAD;
    if (!scale) scale = { lo: lo - pad, hi: hi + pad, goalLo: lo - pad, goalHi: hi + pad, goalT0: now };
    else {
      if (lo < scale.goalLo || hi > scale.goalHi || scale.goalHi - scale.goalLo > (hi - lo) * SHRINK_TRIGGER * (1 + 2 * BAND_PAD)) {
        scale.goalLo = lo - pad; scale.goalHi = hi + pad; scale.goalT0 = now;
      }
      if (now - scale.goalT0 > RETARGET_SNAP_MS || reduce) { scale.lo = scale.goalLo; scale.hi = scale.goalHi; }
      else { const k = 1 - Math.exp(-dt / EASE_TAU_MS); scale.lo += (scale.goalLo - scale.lo) * k; scale.hi += (scale.goalHi - scale.hi) * k; }
    }

    const L = 2, T = 10, R = W - axisRight, B = H - 24;
    const x = (t: number) => L + ((t - t0) / (t1 - t0)) * (R - L);
    const y = (v: number) => T + (B - T) * (EDGE_PAD + ((scale!.hi - v) / (scale!.hi - scale!.lo)) * (1 - 2 * EDGE_PAD));

    // grid and price labels
    ctx.font = `500 11px ${FONT}`;
    ctx.textBaseline = 'middle';
    const step = niceStep(scale.hi - scale.lo, Math.max(3, Math.floor(H / 64)));
    ctx.strokeStyle = ink(0.06); ctx.lineWidth = 1; ctx.fillStyle = ink(0.4); ctx.textAlign = 'left';
    const headY = Math.max(T + 9, Math.min(B - 9, y(head)));
    for (let v = Math.ceil(scale.lo / step) * step; v <= scale.hi; v += step) {
      const yy = Math.round(y(v)) + 0.5;
      if (yy < T + 6 || yy > B - 6) continue;
      ctx.beginPath(); ctx.moveTo(L, yy); ctx.lineTo(R, yy); ctx.stroke();
      if (Math.abs(yy - headY) < 15) continue; // the head's pill sits on this axis
      ctx.fillText(money(v, step), R + 8, yy);
    }
    // time labels: a round shows where it started and where it ends
    if (win) {
      ctx.textAlign = 'left'; ctx.fillText(timeLabel(win.t0), L, B + 14);
      ctx.textAlign = 'center'; ctx.fillText(timeLabel(win.t1), x(win.t1), B + 14);
    } else {
      const tStep = TIME_STEPS.find((s) => ((R - L) / (t1 - t0)) * s >= 78) ?? 7 * DAY;
      ctx.textAlign = 'center';
      const tz = new Date().getTimezoneOffset() * MIN;
      for (let t = Math.ceil((t0 - tz) / tStep) * tStep + tz; t <= now; t += tStep) {
        const xx = x(t); if (xx < L + 24 || xx > R - 24) continue;
        ctx.fillText(timeLabel(t), xx, B + 14);
      }
    }

    // a round's final minute, shaded, and its finish line with a small chequered flag
    if (win) {
      const xf = Math.round(x(win.t1)) + 0.5, xl = x(win.t1 - win.lockMs);
      ctx.fillStyle = ink(0.04); ctx.fillRect(xl, T - 6, xf - xl, B - T + 6);
      ctx.strokeStyle = ink(0.28); ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(xf, T + 4); ctx.lineTo(xf, B); ctx.stroke();
      const q = 3.5;
      for (let r = 0; r < 2; r++) for (let c = 0; c < 3; c++) {
        ctx.fillStyle = (r + c) % 2 ? ink(0.12) : ink(0.7);
        ctx.fillRect(xf + c * q, T - 6 + r * q, q, q);
      }
    }

    const above = target == null ? trail.find((p) => p.t >= t0)!.v <= head : head >= target;
    const good = winning === 'down' ? !above : above;
    const col = good ? up : dn;

    // the entry line
    if (target != null) {
      const ty = Math.round(y(target)) + 0.5;
      if (ty > T && ty < B) {
        ctx.save(); ctx.setLineDash([3, 5]); ctx.lineWidth = 1; ctx.strokeStyle = ink(0.35);
        ctx.beginPath(); ctx.moveTo(L, ty); ctx.lineTo(R, ty); ctx.stroke(); ctx.restore();
        if (targetLabel && !win) {
          ctx.font = `600 10.5px ${FONT}`; ctx.textAlign = 'left';
          const w = ctx.measureText(targetLabel).width + 12;
          ctx.fillStyle = ink(0.85); ctx.beginPath(); ctx.roundRect(L + 4, ty - 9, w, 18, 9); ctx.fill();
          ctx.fillStyle = bg; ctx.fillText(targetLabel, L + 10, ty + 0.5);
          ctx.font = `500 11px ${FONT}`;
        }
      }
    }

    // 4: monotone cubic line and area, clipped to the plot
    const pts = trail.filter((p, i) => p.t >= t0 || trail[i + 1]?.t >= t0);
    const xs = pts.map((p) => x(p.t)), ys = pts.map((p) => y(p.v));
    const n = xs.length;
    ctx.save(); ctx.beginPath(); ctx.rect(L, T - 6, R - L, B - T + 6); ctx.clip();
    const curve = new Path2D(); curve.moveTo(xs[0], ys[0]);
    const slopes: number[] = [];
    for (let i = 0; i < n - 1; i++) { const d = xs[i + 1] - xs[i]; slopes.push(d === 0 ? 0 : (ys[i + 1] - ys[i]) / d); }
    const tan = [slopes[0] ?? 0];
    for (let i = 1; i < n - 1; i++) { const a = slopes[i - 1], b = slopes[i]; tan.push(a * b <= 0 ? 0 : (2 * a * b) / (a + b)); }
    tan.push(slopes[n - 2] ?? 0);
    for (let i = 0; i < n - 1; i++) {
      const d = xs[i + 1] - xs[i];
      if (d > CURVE_MAX_GAP_PX) { curve.lineTo(xs[i + 1], ys[i + 1]); continue; }
      const h = d / 3;
      curve.bezierCurveTo(xs[i] + h, ys[i] + tan[i] * h, xs[i + 1] - h, ys[i + 1] - tan[i + 1] * h, xs[i + 1], ys[i + 1]);
    }
    ctx.lineWidth = 2.2; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    if (win && target != null) {
      // Above the line is Up's colour, below it Down's, for the stroke and for the space between
      // the price and the line, so a crossing reads at a glance.
      const ty = y(target);
      const band = new Path2D(curve); band.lineTo(xs[n - 1], ty); band.lineTo(xs[0], ty); band.closePath();
      for (const [top, c] of [[true, up], [false, dn]] as const) {
        ctx.save(); ctx.beginPath();
        if (top) ctx.rect(L, T - 6, R - L, ty - (T - 6)); else ctx.rect(L, ty, R - L, B - ty);
        ctx.clip();
        const g = ctx.createLinearGradient(0, top ? T : B, 0, ty);
        g.addColorStop(0, rgba(c, 0.26)); g.addColorStop(1, rgba(c, 0.02));
        ctx.fillStyle = g; ctx.fill(band);
        ctx.strokeStyle = c; ctx.stroke(curve);
        ctx.restore();
      }
    } else {
      ctx.strokeStyle = col; ctx.stroke(curve);
      const area = new Path2D(curve); area.lineTo(xs[n - 1], B); area.lineTo(xs[0], B); area.closePath();
      const g = ctx.createLinearGradient(0, T, 0, B);
      g.addColorStop(0, rgba(col, 0.2)); g.addColorStop(1, rgba(col, 0));
      ctx.fillStyle = g; ctx.fill(area);
    }

    // A round's target label rides its dashed line wherever the price line is not: by the final
    // minute if that is clear, else the clear spot nearest the finish, and it stays put while clear.
    if (win && target != null && targetLabel) {
      const ty = Math.round(y(target)) + 0.5;
      if (ty > T && ty < B) {
        ctx.font = `600 10.5px ${FONT}`; ctx.textAlign = 'left';
        const w = ctx.measureText(targetLabel).width + 12, lh = 18;
        const px = xs[n - 1], py = ys[n - 1];
        const hits = (lx: number, ly: number) => {
          const ax = lx - 4, bx = lx + w + 4, ay = ly - lh / 2 - 4, by = ly + lh / 2 + 4;
          if (Math.hypot(Math.max(ax - px, 0, px - bx), Math.max(ay - py, 0, py - by)) < 12) return true;
          let lo2 = 0, hi2 = n - 1; // first segment that can reach the label
          while (lo2 < hi2) { const m = (lo2 + hi2) >> 1; if (xs[m + 1] < ax) lo2 = m + 1; else hi2 = m; }
          for (let i = lo2; i < n - 1 && xs[i] <= bx; i++) {
            const xa = xs[i], xb = xs[i + 1];
            const at = (xx: number) => (xb === xa ? ys[i] : ys[i] + (ys[i + 1] - ys[i]) * ((xx - xa) / (xb - xa)));
            const ya = at(Math.max(ax, xa)), yb = at(Math.min(bx, xb));
            if (Math.max(ya, yb) >= ay && Math.min(ya, yb) <= by) return true;
          }
          return false;
        };
        const away = head >= target ? 13 : -13;
        const sides = [away, -away].filter((d) => ty + d - lh / 2 > T - 4 && ty + d + lh / 2 < B);
        const home = Math.max(L + 4, x(win.t1 - win.lockMs) - w - 8), maxX = R - w - 6;
        const ok = (lx: number, d: number) => lx >= L + 4 && lx <= maxX && sides.includes(d) && !hits(lx, ty + d);
        let spot = labelSpot && ok(labelSpot.x, labelSpot.d) ? labelSpot : null;
        for (const d of sides) if (!spot && ok(home, d)) spot = { x: home, d };
        for (let lx = maxX; !spot && lx >= L + 4; lx -= 6) for (const d of sides) if (!spot && ok(lx, d)) spot = { x: lx, d };
        labelSpot = spot;
        const { x: lx, d } = spot ?? { x: home, d: sides[0] ?? away };
        ctx.fillStyle = ink(0.85); ctx.beginPath(); ctx.roundRect(lx, ty + d - lh / 2, w, lh, lh / 2); ctx.fill();
        ctx.fillStyle = bg; ctx.fillText(targetLabel, lx + 6, ty + d + 0.5);
      }
    }

    // 5: the pulsing head
    const hx = xs[n - 1], hy = ys[n - 1];
    const ph = reduce ? 0 : (perfNow % PULSE_MS) / PULSE_MS;
    ctx.fillStyle = col;
    ctx.globalAlpha = (1 - ph) * 0.35; ctx.beginPath(); ctx.arc(hx, hy, 3.5 + ph * 10, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1; ctx.beginPath(); ctx.arc(hx, hy, 4, 0, Math.PI * 2); ctx.fill();
    ctx.restore();

    // the price pill on the axis, following the eased head
    // The live price keeps its cents below $1,000 (SOL, ETH); above that whole dollars (BTC).
    const label = `${opts.compact ? '' : '$'}${head.toLocaleString('en-US', head < 1000 ? { minimumFractionDigits: 2, maximumFractionDigits: 2 } : { maximumFractionDigits: 0 })}`;
    ctx.font = `700 11px ${FONT}`;
    const pw = ctx.measureText(label).width + 14;
    ctx.fillStyle = col; ctx.beginPath(); ctx.roundRect(R + 3, headY - 10, Math.min(pw, axisRight - 4), 20, 10); ctx.fill();
    ctx.fillStyle = bg; ctx.textAlign = 'left'; ctx.fillText(label, R + 10, headY + 0.5);
  };
  raf = requestAnimationFrame(frame);

  return {
    push(points) {
      if (!points.length) return;
      const sorted = [...points].sort((a, b) => a.t - b.t);
      // History older than the trail is merged in front of it, whichever order the feeds land in.
      const firstT = trail.length ? trail[0].t : Infinity;
      const older = sorted.filter((p) => p.t < firstT);
      if (older.length) trail = [...older.map((p) => ({ ...p })), ...trail];
      // Fill holes inside the trail too: a stale history page followed by live ticks leaves a gap
      // that a later, fresher page fills (and a tab that was hidden stops drawing for a while).
      if (trail.length > 1 && sorted.length > 1) {
        const lastT = trail[trail.length - 1].t;
        const gaps: { a: number; b: number }[] = [];
        for (let i = 1; i < trail.length; i++) if (trail[i].t - trail[i - 1].t > Math.max(1_500, spanMs / 400)) gaps.push({ a: trail[i - 1].t, b: trail[i].t });
        const fill = sorted.filter((p) => p.t >= firstT && p.t < lastT && gaps.some((g) => p.t > g.a && p.t < g.b));
        if (fill.length) trail = [...trail, ...fill.map((p) => ({ ...p }))].sort((a, b) => a.t - b.t);
      }
      if (head == null) head = sorted[sorted.length - 1].v;
      // Only a newer observation moves the head; a late history page must not drag it backwards.
      const newest = sorted[sorted.length - 1];
      if (newest.t >= lastObsT) {
        // The first live price starts the line where it really is: history (minute candles) can be
        // minutes old, and easing from it would draw a flat stretch and then a cliff.
        if (!live && Date.now() - newest.t < 10_000) { live = true; head = newest.v; trail.push({ t: newest.t, v: newest.v }); trail.sort((a, b) => a.t - b.t); }
        lastObsT = newest.t; headTarget = newest.v;
      }
    },
    setTarget(value, label = '') { target = value; targetLabel = label; labelSpot = null; },
    setWinning(dir) { winning = dir; },
    setWindow(w) { win = w ? { t0: w.t0, t1: w.t1, lockMs: w.lockMs ?? 0 } : null; scale = null; labelSpot = null; },
    destroy() { dead = true; cancelAnimationFrame(raf); ro?.disconnect(); },
  };
}
