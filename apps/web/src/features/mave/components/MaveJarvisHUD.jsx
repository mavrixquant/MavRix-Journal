import { useEffect, useMemo, useRef } from 'react';
import { Infinity as LiveIcon, Mic, MicOff, Square, X } from 'lucide-react';

import { SPECTRUM_BANDS } from '../lib/voiceEngine';
import './MaveJarvisHUD.css';

const TAU = Math.PI * 2;

const PALETTES = {
  idle: { p: [228, 180, 90], s: [77, 166, 255] },
  listening: { p: [46, 216, 230], s: [24, 212, 158] },
  thinking: { p: [179, 136, 255], s: [77, 166, 255] },
  acting: { p: [24, 212, 158], s: [228, 180, 90] },
  speaking: { p: [255, 205, 110], s: [46, 216, 230] },
  error: { p: [244, 88, 102], s: [251, 113, 133] },
};

const rgba = (c, a) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
const mix = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];

const STATUS_COPY = {
  idle: 'Standing by',
  listening: 'Listening',
  thinking: 'Reasoning',
  acting: 'Executing',
  speaking: 'Speaking',
  error: 'Needs attention',
};

function makeParticles(n) {
  return Array.from({ length: n }, () => ({
    a: Math.random() * TAU,
    r: 0.55 + Math.random() * 1.55,
    sp: (Math.random() * 0.5 + 0.12) * (Math.random() > 0.5 ? 1 : -1),
    size: Math.random() * 1.6 + 0.5,
    ph: Math.random() * TAU,
  }));
}

function hexLine() {
  let s = '';
  for (let i = 0; i < 4; i += 1) s += `${Math.floor(Math.random() * 256).toString(16).padStart(2, '0')} `;
  return s.trim();
}

export default function MaveJarvisHUD({
  status = 'idle',
  bus,
  reducedMotion = false,
  userText = '',
  errorText = '',
  assistantText = '',
  perf = null,
  accountName = '',
  pageLabel = '',
  providerLabel = '',
  liveMode = false,
  wakeEnabled = false,
  hasKey = true,
  onToggleLive,
  onCoreTap,
  onStop,
  onClose,
}) {
  const wrapRef = useRef(null);
  const canvasRef = useRef(null);
  const statusRef = useRef(status);
  const reducedRef = useRef(reducedMotion);
  const busRef = useRef(bus);

  useEffect(() => {
    statusRef.current = status;
  }, [status]);
  useEffect(() => {
    reducedRef.current = reducedMotion;
  }, [reducedMotion]);
  useEffect(() => {
    busRef.current = bus;
  }, [bus]);

  // Esc closes the HUD
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose?.();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  // ---------------------------------------------------------------------
  // Canvas renderer
  // ---------------------------------------------------------------------
  useEffect(() => {
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    if (!wrap || !canvas) return undefined;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;

    let w = 0;
    let h = 0;
    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = wrap.clientWidth;
      h = wrap.clientHeight;
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(wrap);

    const particles = makeParticles(150);
    const ripples = [];
    const hexCols = [
      Array.from({ length: 18 }, hexLine),
      Array.from({ length: 18 }, hexLine),
    ];

    let raf = 0;
    let last = performance.now();
    let t = 0;
    let lvl = 0;
    let lastRipple = 0;
    let lastHex = 0;
    let rotA = 0;
    let rotB = 0;
    let rotC = 0;
    let sweep = 0;
    let colP = PALETTES.idle.p;
    let colS = PALETTES.idle.s;

    const frame = (now) => {
      raf = requestAnimationFrame(frame);
      if (document.hidden || !w || !h) return;

      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      t += dt;

      const st = statusRef.current;
      const reduced = reducedRef.current;
      const b = busRef.current;
      const motion = reduced ? 0.18 : 1;

      // smooth palette
      const pal = PALETTES[st] || PALETTES.idle;
      colP = mix(colP, pal.p, 0.07);
      colS = mix(colS, pal.s, 0.07);

      // level
      let target;
      if (st === 'speaking' || st === 'listening') {
        target = Math.max(st === 'listening' ? 0.07 : 0.18, b?.level || 0);
      } else if (st === 'thinking') {
        target = 0.16 + 0.07 * Math.sin(t * 3.2);
      } else if (st === 'acting') {
        target = 0.22 + 0.08 * Math.sin(t * 6);
      } else {
        target = 0.05 + 0.02 * Math.sin(t * 1.4);
      }
      lvl += (target - lvl) * 0.22;
      const pulse = b?.pulse || 0;

      const m = Math.min(w, h);
      const R = m * 0.215;
      const cx = w / 2;
      const cy = h * 0.47;

      // rotation speeds
      const spd = st === 'thinking' ? 1.7 : st === 'acting' ? 2.3 : st === 'listening' ? 0.9 : st === 'speaking' ? 0.8 : 0.3;
      rotA += dt * spd * 0.55 * motion;
      rotB -= dt * spd * 0.8 * motion;
      rotC += dt * spd * 0.25 * motion;
      sweep += dt * (st === 'thinking' || st === 'acting' ? 2.6 : 0.7) * motion;

      ctx.clearRect(0, 0, w, h);
      ctx.lineCap = 'round';

      // ---- backdrop: faint grid of concentric dotted circles + radial lines ----
      ctx.save();
      ctx.translate(cx, cy);
      ctx.strokeStyle = rgba(colS, 0.07);
      ctx.lineWidth = 1;
      for (let i = 1; i <= 6; i += 1) {
        ctx.beginPath();
        ctx.setLineDash([2, 10]);
        ctx.arc(0, 0, R * (0.6 + i * 0.42), 0, TAU);
        ctx.stroke();
      }
      ctx.setLineDash([]);
      ctx.strokeStyle = rgba(colS, 0.05);
      for (let i = 0; i < 24; i += 1) {
        const a = (i / 24) * TAU + rotC * 0.2;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * R * 2.2, Math.sin(a) * R * 2.2);
        ctx.lineTo(Math.cos(a) * R * 3.4, Math.sin(a) * R * 3.4);
        ctx.stroke();
      }
      ctx.restore();

      ctx.globalCompositeOperation = 'lighter';

      // ---- ambient glow ----
      const glowR = R * (2.2 + lvl * 0.5 + pulse * 0.25);
      const glow = ctx.createRadialGradient(cx, cy, R * 0.2, cx, cy, glowR);
      glow.addColorStop(0, rgba(colP, 0.28 + lvl * 0.35));
      glow.addColorStop(0.45, rgba(colS, 0.07 + lvl * 0.1));
      glow.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(cx, cy, glowR, 0, TAU);
      ctx.fill();

      // ---- sweep wedge (thinking / acting) ----
      const sweepStrength = st === 'thinking' || st === 'acting' ? 1 : 0.28;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(sweep);
      for (let i = 0; i < 26; i += 1) {
        ctx.strokeStyle = rgba(colP, (0.16 * sweepStrength * (26 - i)) / 26);
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, R * 2.02, -i * 0.018, -i * 0.018 + 0.02);
        ctx.stroke();
      }
      ctx.strokeStyle = rgba(colP, 0.7 * sweepStrength + 0.1);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(R * 1.25, 0);
      ctx.lineTo(R * 2.12, 0);
      ctx.stroke();
      ctx.restore();

      // ---- outer tick ring ----
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(rotC);
      const ticks = 180;
      for (let i = 0; i < ticks; i += 1) {
        const a = (i / ticks) * TAU;
        const major = i % 15 === 0;
        const mid = i % 5 === 0;
        const r1 = R * 2.1;
        const r2 = r1 - (major ? R * 0.1 : mid ? R * 0.06 : R * 0.03);
        ctx.strokeStyle = rgba(colP, major ? 0.8 : mid ? 0.42 : 0.2);
        ctx.lineWidth = major ? 2 : 1;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * r1, Math.sin(a) * r1);
        ctx.lineTo(Math.cos(a) * r2, Math.sin(a) * r2);
        ctx.stroke();
      }
      ctx.restore();

      // ---- segmented rings ----
      const drawSegRing = (radius, rot, count, gap, width, color, alpha) => {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(rot);
        ctx.strokeStyle = rgba(color, alpha);
        ctx.lineWidth = width;
        const step = TAU / count;
        for (let i = 0; i < count; i += 1) {
          ctx.beginPath();
          ctx.arc(0, 0, radius, i * step + gap, (i + 1) * step - gap);
          ctx.stroke();
        }
        ctx.restore();
      };
      drawSegRing(R * 1.93, rotB, 3, 0.35, Math.max(2, R * 0.025), colS, 0.55 + lvl * 0.3);
      drawSegRing(R * 1.78, rotA, 4, 0.22, Math.max(3, R * 0.045), colP, 0.6 + lvl * 0.35);
      drawSegRing(R * 1.66, -rotA * 1.4, 12, 0.08, Math.max(1.5, R * 0.014), colS, 0.35);

      // ---- radial spectrum bars (mirrored 64 → 128) ----
      const spec = b?.spectrum;
      const barCount = SPECTRUM_BANDS * 2;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(rotC * 0.6 - Math.PI / 2);
      const barInner = R * 0.92;
      const maxLen = R * 0.72;
      const idleWave = st === 'idle' ? 0.03 : 0.06;
      for (let i = 0; i < barCount; i += 1) {
        const a = (i / barCount) * TAU;
        const half = i < SPECTRUM_BANDS ? i : barCount - 1 - i;
        let v = spec ? spec[half] : 0;
        if (st === 'thinking' || st === 'acting') {
          v = Math.max(v, 0.14 + 0.12 * Math.sin(i * 0.5 - t * 7) * Math.sin(t * 2 + i * 0.1));
        }
        v = Math.max(v, idleWave + 0.025 * Math.sin(i * 0.9 + t * 2.2));
        v = Math.min(1, v + pulse * 0.12);
        const len = R * 0.04 + v * maxLen;
        const col = mix(colP, colS, (Math.sin(a * 2 + t) + 1) / 2);
        ctx.strokeStyle = rgba(col, 0.45 + v * 0.55);
        ctx.lineWidth = Math.max(1.6, R * 0.017);
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * barInner, Math.sin(a) * barInner);
        ctx.lineTo(Math.cos(a) * (barInner + len), Math.sin(a) * (barInner + len));
        ctx.stroke();
        if (v > 0.18) {
          ctx.fillStyle = rgba([255, 255, 255], 0.5 + v * 0.4);
          ctx.beginPath();
          ctx.arc(Math.cos(a) * (barInner + len + 5), Math.sin(a) * (barInner + len + 5), 1.4, 0, TAU);
          ctx.fill();
        }
      }
      ctx.restore();

      // ---- circular waveform ----
      ctx.save();
      ctx.translate(cx, cy);
      const wavePts = 220;
      const waveBase = R * 0.74;
      for (let pass = 0; pass < 2; pass += 1) {
        ctx.beginPath();
        for (let i = 0; i <= wavePts; i += 1) {
          const a = (i / wavePts) * TAU;
          const k = pass === 0 ? 1 : -0.7;
          const wob =
            Math.sin(a * 5 + t * 5.5 * k) * 0.5 +
            Math.sin(a * 9 - t * 3.7) * 0.3 +
            Math.sin(a * 14 + t * 8.1 * k) * 0.2;
          const amp = R * (0.012 + lvl * 0.15) * (pass === 0 ? 1 : 0.6);
          const r = waveBase + wob * amp;
          const x = Math.cos(a) * r;
          const y = Math.sin(a) * r;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.closePath();
        ctx.strokeStyle = rgba(pass === 0 ? colP : colS, pass === 0 ? 0.9 : 0.55);
        ctx.lineWidth = pass === 0 ? 2.2 : 1.4;
        ctx.stroke();
      }
      ctx.restore();

      // ---- ripples ----
      if (!reduced) {
        const wantRipple =
          (pulse > 0.55 && now - lastRipple > 140) ||
          ((st === 'thinking' || st === 'acting') && now - lastRipple > 900);
        if (wantRipple) {
          ripples.push({ born: t, life: st === 'thinking' ? 2 : 1.5, str: Math.max(0.35, pulse) });
          lastRipple = now;
          if (ripples.length > 14) ripples.shift();
        }
        for (let i = ripples.length - 1; i >= 0; i -= 1) {
          const rp = ripples[i];
          const k = (t - rp.born) / rp.life;
          if (k >= 1) {
            ripples.splice(i, 1);
            continue;
          }
          const ease = 1 - (1 - k) * (1 - k);
          ctx.strokeStyle = rgba(colP, (1 - k) * 0.5 * rp.str);
          ctx.lineWidth = 2 + (1 - k) * 3;
          ctx.beginPath();
          ctx.arc(cx, cy, R * (0.85 + ease * 1.25), 0, TAU);
          ctx.stroke();
        }
      }

      // ---- orbiting particles ----
      if (!reduced) {
        const boost = st === 'thinking' ? 2.4 : st === 'acting' ? 3 : st === 'speaking' ? 1 + lvl * 2 : 1;
        for (const p of particles) {
          p.a += p.sp * dt * boost * 0.5;
          const wob = Math.sin(t * 0.8 + p.ph) * 0.05;
          const rr = R * (p.r + wob + (st === 'speaking' ? lvl * 0.12 : 0));
          const px = cx + Math.cos(p.a) * rr;
          const py = cy + Math.sin(p.a) * rr;
          ctx.fillStyle = rgba(p.r > 1.3 ? colS : colP, 0.35 + 0.4 * Math.abs(Math.sin(t + p.ph)));
          ctx.beginPath();
          ctx.arc(px, py, p.size, 0, TAU);
          ctx.fill();
          if (boost > 1.8) {
            ctx.strokeStyle = rgba(colP, 0.14);
            ctx.lineWidth = p.size;
            ctx.beginPath();
            ctx.moveTo(px, py);
            ctx.lineTo(cx + Math.cos(p.a - p.sp * 0.1) * rr, cy + Math.sin(p.a - p.sp * 0.1) * rr);
            ctx.stroke();
          }
        }
      }

      // ---- arc-reactor core ----
      const nucleus = R * 0.46 * (1 + lvl * 0.22 + pulse * 0.06);
      ctx.save();
      ctx.translate(cx, cy);

      // coil segments
      ctx.save();
      ctx.rotate(-rotA * 1.2);
      for (let i = 0; i < 10; i += 1) {
        const a = (i / 10) * TAU;
        ctx.strokeStyle = rgba(colP, 0.85);
        ctx.lineWidth = Math.max(2, R * 0.03);
        ctx.beginPath();
        ctx.arc(0, 0, nucleus * 1.34, a + 0.06, a + TAU / 10 - 0.12);
        ctx.stroke();
      }
      ctx.restore();

      // inner hex frame
      ctx.save();
      ctx.rotate(rotB * 0.7);
      ctx.strokeStyle = rgba(colS, 0.8);
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      for (let i = 0; i <= 6; i += 1) {
        const a = (i / 6) * TAU;
        const x = Math.cos(a) * nucleus * 1.12;
        const y = Math.sin(a) * nucleus * 1.12;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
      ctx.restore();

      // nucleus body
      const body = ctx.createRadialGradient(0, 0, nucleus * 0.05, 0, 0, nucleus);
      body.addColorStop(0, 'rgba(255,255,255,1)');
      body.addColorStop(0.35, rgba(mix(colP, [255, 255, 255], 0.35), 0.95));
      body.addColorStop(0.75, rgba(colP, 0.55));
      body.addColorStop(1, rgba(colS, 0.05));
      ctx.fillStyle = body;
      ctx.beginPath();
      ctx.arc(0, 0, nucleus, 0, TAU);
      ctx.fill();

      ctx.strokeStyle = rgba(colP, 0.95);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, nucleus, 0, TAU);
      ctx.stroke();

      // inner triangle
      ctx.rotate(rotA * 0.9);
      ctx.strokeStyle = rgba([255, 255, 255], 0.55);
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      for (let i = 0; i <= 3; i += 1) {
        const a = (i / 3) * TAU - Math.PI / 2;
        const x = Math.cos(a) * nucleus * 0.6;
        const y = Math.sin(a) * nucleus * 0.6;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
      ctx.restore();

      ctx.globalCompositeOperation = 'source-over';

      // ---- corner brackets ----
      const pad = Math.max(14, m * 0.03);
      const len = Math.max(26, m * 0.06);
      ctx.strokeStyle = rgba(colP, 0.55);
      ctx.lineWidth = 2;
      ctx.lineCap = 'square';
      const corners = [
        [pad, pad, 1, 1],
        [w - pad, pad, -1, 1],
        [pad, h - pad, 1, -1],
        [w - pad, h - pad, -1, -1],
      ];
      for (const [x, y, dx, dy] of corners) {
        ctx.beginPath();
        ctx.moveTo(x + dx * len, y);
        ctx.lineTo(x, y);
        ctx.lineTo(x, y + dy * len);
        ctx.stroke();
      }
      ctx.lineCap = 'round';

      // ---- hex data streams (wide screens only) ----
      if (!reduced && w > 1000) {
        if (now - lastHex > (st === 'idle' ? 420 : 120)) {
          lastHex = now;
          for (const col of hexCols) {
            col.shift();
            col.push(hexLine());
          }
        }
        ctx.font = '10px ui-monospace, "JetBrains Mono", monospace';
        ctx.textBaseline = 'middle';
        hexCols.forEach((col, ci) => {
          const x = ci === 0 ? pad + 8 : w - pad - 64;
          col.forEach((line, i) => {
            ctx.fillStyle = rgba(colP, 0.08 + (i / col.length) * 0.22);
            ctx.fillText(line, x, cy - (col.length / 2) * 16 + i * 16);
          });
        });
      }
    };

    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, []);

  const heroText = useMemo(() => {
    const raw = String(assistantText || '').replace(/\*\*/g, '').replace(/`/g, '').replace(/\s+/g, ' ').trim();
    if (raw.length <= 260) return raw;
    const cut = raw.slice(-260);
    const sp = cut.indexOf(' ');
    return `…${sp > -1 ? cut.slice(sp + 1) : cut}`;
  }, [assistantText]);

  const listening = status === 'listening';
  const busy = status === 'thinking' || status === 'acting' || status === 'speaking';
  const hint = errorText
    ? errorText
    : !hasKey
    ? 'Add an AI provider key in Setup to talk to Mave.'
    : listening
      ? 'Go ahead, I’m listening.'
      : busy
        ? 'Tap the core to interrupt.'
        : wakeEnabled
          ? 'Say “Hey Mave” or tap the core.'
          : 'Tap the core to speak.';

  const net = perf ? perf.netPerformance : 0;
  const money = (v) =>
    perf?.metricUnit === '$'
      ? `${v >= 0 ? '+' : '-'}$${Math.abs(v).toLocaleString('en-US', { maximumFractionDigits: 0 })}`
      : `${v >= 0 ? '+' : ''}${Number(v).toFixed(2)}R`;

  return (
    <div
      ref={wrapRef}
      className={`mave-jarvis is-${status}`}
      role="dialog"
      aria-modal="true"
      aria-label="Mave AI voice interface"
    >
      <canvas ref={canvasRef} className="mave-jarvis-canvas" aria-hidden="true" />

      {/* Click target over the reactor core */}
      <button
        type="button"
        className="mave-jarvis-core-tap"
        onClick={onCoreTap}
        aria-label={listening ? 'Stop listening' : busy ? 'Interrupt Mave and speak' : 'Speak to Mave'}
      />

      <header className="mave-jarvis-top">
        <div className="mave-jarvis-title">
          <span className="mave-jarvis-name">Mave</span>
          <span className={`mave-jarvis-state is-${status}`} aria-live="polite">
            {STATUS_COPY[status] || STATUS_COPY.idle}
          </span>
        </div>
        <button type="button" className="mave-jarvis-close" onClick={onClose} aria-label="Close voice interface (Esc)">
          <X size={18} />
        </button>
      </header>

      {perf && (
        <aside className="mave-jarvis-side is-left" aria-label="Account telemetry">
          <div className="mave-jarvis-stat">
            <span>Net result</span>
            <strong className={net >= 0 ? 'is-win' : 'is-loss'}>{money(net)}</strong>
          </div>
          <div className="mave-jarvis-stat">
            <span>Win rate</span>
            <strong>{perf.winRatePct}%</strong>
          </div>
          <div className="mave-jarvis-stat">
            <span>Profit factor</span>
            <strong>{perf.profitFactor}</strong>
          </div>
          <div className="mave-jarvis-stat">
            <span>Trades</span>
            <strong>{perf.tradeCount}</strong>
          </div>
        </aside>
      )}

      <aside className="mave-jarvis-side is-right" aria-label="Session">
        <div className="mave-jarvis-stat">
          <span>Account</span>
          <strong>{accountName || 'None'}</strong>
        </div>
        <div className="mave-jarvis-stat">
          <span>Workspace</span>
          <strong>{pageLabel || 'MavRix'}</strong>
        </div>
        <div className="mave-jarvis-stat">
          <span>Model</span>
          <strong>{providerLabel}</strong>
        </div>
        <div className="mave-jarvis-stat">
          <span>Wake word</span>
          <strong>{wakeEnabled ? 'On' : 'Off'}</strong>
        </div>
      </aside>

      <section className="mave-jarvis-captions" aria-live="polite">
        {userText && (
          <p className="mave-jarvis-user">
            <span>You</span> {userText}
          </p>
        )}
        {heroText ? (
          <p className="mave-jarvis-reply" key={heroText.length > 0 ? 'reply' : 'none'}>
            {heroText}
          </p>
        ) : (
          <p className="mave-jarvis-hint">{hint}</p>
        )}
      </section>

      <footer className="mave-jarvis-controls">
        <button
          type="button"
          onClick={onToggleLive}
          className={`mave-jarvis-pill${liveMode ? ' is-on' : ''}`}
          aria-pressed={liveMode}
          title="Keep listening after every reply"
        >
          <LiveIcon size={15} />
          <span>Live conversation</span>
        </button>

        <button
          type="button"
          onClick={onCoreTap}
          className={`mave-jarvis-mic${listening ? ' is-listening' : ''}`}
          aria-label={listening ? 'Stop listening' : 'Speak to Mave'}
        >
          {listening ? <MicOff size={22} /> : <Mic size={22} />}
        </button>

        <button
          type="button"
          onClick={onStop}
          className="mave-jarvis-pill"
          disabled={!busy && !listening}
          title="Stop everything"
        >
          <Square size={13} />
          <span>Stop</span>
        </button>
      </footer>
    </div>
  );
}
