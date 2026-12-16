import { useEffect, useMemo, useRef, useState } from 'react';
import { History, Infinity as LiveIcon, Maximize2, Mic, MicOff, Minimize2, Square, X } from 'lucide-react';

import MaveCoreVisualizer from './MaveCoreVisualizer';
import { SPECTRUM_BANDS, parseCustomWakePhrases } from '../lib/voiceEngine';
import './MaveJarvisHUD.css';

/**
 * Mave "J.A.R.V.I.S." voice interface.
 * Pure presentation: every prop / callback is unchanged from the previous HUD,
 * so MaveOverlay and the voice engine need no changes.
 */

const TAU = Math.PI * 2;
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const easeOut = (k) => 1 - (1 - k) * (1 - k) * (1 - k);

// Film-JARVIS palette: ice-cyan holographics with gold accents.
const PALETTES = {
  idle: { p: [74, 214, 255], s: [228, 180, 90] },
  listening: { p: [70, 245, 255], s: [120, 255, 225] },
  thinking: { p: [90, 190, 255], s: [255, 196, 90] },
  acting: { p: [255, 178, 70], s: [74, 214, 255] },
  speaking: { p: [110, 232, 255], s: [255, 255, 255] },
  error: { p: [255, 84, 96], s: [255, 150, 120] },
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

const MONO = '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace';
const RING_TEXT = ' MAVE AI CORE  ·  NEURAL INTERFACE ONLINE  ·  TRADING INTELLIGENCE  ·  VOICE CHANNEL SECURE  ·';
const HEX_ROWS = 16;

function makeParticles(n) {
  return Array.from({ length: n }, () => ({
    a: Math.random() * TAU,
    r: 0.5 + Math.random() * 1.9,
    sp: (Math.random() * 0.45 + 0.08) * (Math.random() > 0.5 ? 1 : -1),
    size: Math.random() * 1.5 + 0.4,
    ph: Math.random() * TAU,
  }));
}

function hexLine() {
  let s = '';
  for (let i = 0; i < 4; i += 1) s += `${Math.floor(Math.random() * 256).toString(16).padStart(2, '0').toUpperCase()} `;
  return s.trim();
}

function useClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);
  return now;
}

// ---------------------------------------------------------------------------
// Movie-style running captions: ~8-18 words per "page", advanced at speaking
// pace and paused whenever the audio is silent. Presentation only.
// ---------------------------------------------------------------------------
const CAPTION_MIN = 8;
const CAPTION_MAX = 18;
const WORDS_PER_SEC = 2.7;

function cleanForCaption(text) {
  return String(text || '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/[*_`#>]/g, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

function paginate(words) {
  const pages = [];
  let start = 0;
  for (let i = 0; i < words.length; i += 1) {
    const n = i - start + 1;
    const w = words[i];
    const sentenceEnd = /[.!?…]["')\]]?$/.test(w);
    const softEnd = /[,;:—-]$/.test(w);
    if ((sentenceEnd && n >= 5) || (softEnd && n >= CAPTION_MIN + 2) || n >= CAPTION_MAX) {
      pages.push([start, i + 1]);
      start = i + 1;
    }
  }
  if (start < words.length) pages.push([start, words.length]);
  return pages;
}

const norm = (w) => String(w || '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

/** Maps each spoken word of a TTS chunk onto an index in the caption word list. */
function alignChunk(chunkText, capNorm, from) {
  const cw = chunkText.split(/\s+/).filter(Boolean);
  const map = [];
  let c = from;
  for (let j = 0; j < cw.length; j += 1) {
    const n = norm(cw[j]);
    let hit = -1;
    if (n) {
      const limit = Math.min(capNorm.length, c + (j === 0 ? 60 : 8));
      for (let k = c; k < limit; k += 1) {
        if (capNorm[k] === n) {
          hit = k;
          break;
        }
      }
    }
    if (hit < 0) hit = Math.min(capNorm.length - 1, c);
    map.push(hit);
    c = Math.min(capNorm.length, hit + 1);
  }
  return { words: cw, map };
}

function MovieCaptions({ text, replyId = '', status, bus }) {
  const words = useMemo(() => {
    const c = cleanForCaption(text);
    return c ? c.split(' ') : [];
  }, [text]);
  const pages = useMemo(() => paginate(words), [words]);

  const wordsRef = useRef(words);
  const statusRef = useRef(status);
  const busRef = useRef(bus);
  const replyIdRef = useRef(replyId);
  // speech tracking
  const trk = useRef({ gen: -1, read: 0, chunk: null, next: 0, pos: -1, msPerChar: 62, boundaries: false });
  const [view, setView] = useState({ page: 0, word: 0 });

  wordsRef.current = words;
  statusRef.current = status;
  busRef.current = bus;

  // Every distinct replyId resets caption pagination and word alignment atomically.
  useEffect(() => {
    if (replyIdRef.current !== replyId || !words.length) {
      replyIdRef.current = replyId;
      Object.assign(trk.current, {
        gen: busRef.current?.tts?.gen ?? -1,
        read: 0,
        chunk: null,
        next: 0,
        pos: -1,
      });
      setView({ page: 0, word: 0 });
    }
  }, [replyId, words.length]);

  useEffect(() => {
    const id = setInterval(() => {
      const ws = wordsRef.current;
      const st = statusRef.current;
      const T = trk.current;
      const log = busRef.current?.tts;
      const capNorm = ws.map(norm);

      // new speech session -> reset the reader
      if (log && log.gen !== T.gen) {
        T.gen = log.gen;
        T.read = 0;
        T.chunk = null;
        T.next = 0;
        T.pos = -1;
      }

      if (log) {
        while (T.read < log.events.length) {
          const ev = log.events[T.read];
          T.read += 1;
          if (ev.t === 'start') {
            const al = alignChunk(ev.text, capNorm, T.next);
            let cum = 0;
            const offs = al.words.map((w) => {
              const o = cum;
              cum += w.length + 1;
              return o;
            });
            T.chunk = { ...al, text: ev.text, started: ev.at, offs, total: Math.max(1, cum), sawWord: false };
            T.pos = al.map[0] ?? T.next;
          } else if (ev.t === 'word' && T.chunk) {
            // which word of the chunk starts at this char index?
            let j = 0;
            while (j + 1 < T.chunk.offs.length && T.chunk.offs[j + 1] <= ev.ci) j += 1;
            T.chunk.sawWord = true;
            T.boundaries = true;
            T.pos = T.chunk.map[j] ?? T.pos;
          } else if (ev.t === 'end' && T.chunk) {
            const c = T.chunk;
            if (!c.sawWord) {
              // learn this voice's real speed for chunks without word events
              const dur = ev.at - c.started;
              if (dur > 150) T.msPerChar = T.msPerChar * 0.5 + (dur / c.total) * 0.5;
            }
            T.next = Math.min(ws.length, (c.map[c.map.length - 1] ?? T.next) + 1);
            T.pos = Math.min(ws.length - 1, T.next);
            T.chunk = null;
          }
        }
        // voices without word events: interpolate inside the running chunk
        const c = T.chunk;
        if (c && !c.sawWord) {
          const frac = Math.min(0.97, (performance.now() - c.started) / (c.total * T.msPerChar));
          const target = frac * c.total;
          let j = 0;
          while (j + 1 < c.offs.length && c.offs[j + 1] <= target) j += 1;
          T.pos = c.map[j] ?? T.pos;
        }
      } else if (st === 'speaking' && (busRef.current?.level || 0) > 0.025) {
        // engine without telemetry: coarse pace fallback
        T.pos = Math.min(ws.length - 1, Math.max(0, T.pos) + 0.09 * WORDS_PER_SEC);
      }

      const pg = paginate(ws);
      let page;
      let word;
      if (st === 'speaking' && T.pos >= 0) {
        word = Math.min(ws.length - 1, Math.floor(T.pos));
        page = pg.findIndex(([a, b]) => word >= a && word < b);
        if (page < 0) page = 0;
      } else {
        page = Math.max(0, pg.length - 1);
        word = pg[page] ? pg[page][1] : 0;
      }
      setView((v) => (v.page === page && v.word === word ? v : { page, word }));
    }, 50);
    return () => clearInterval(id);
  }, []);

  if (!words.length) return null;
  const range = pages[Math.min(view.page, pages.length - 1)] || [0, words.length];
  const slice = words.slice(range[0], range[1]);
  const activeIdx = view.word - range[0];

  return (
    <p className="mave-jarvis-reply" aria-label={slice.join(' ')}>
      <span className="mave-jarvis-tag">MAVE</span>
      <span className="mave-jarvis-page" key={`${replyId}-${range[0]}`}>
        {slice.map((word, i) => (
          <span key={`${range[0]}-${i}`} className={i < activeIdx ? 'is-said' : i === activeIdx ? 'is-now' : 'is-next'}>
            {word}{' '}
          </span>
        ))}
      </span>
      {pages.length > 1 && (
        <span className="mave-jarvis-pager" aria-hidden="true">
          {Math.min(view.page, pages.length - 1) + 1}/{pages.length}
        </span>
      )}
    </p>
  );
}

function MaveJarvisFull({
  status = 'idle',
  bus,
  reducedMotion = false,
  replyId = '',
  userText = '',
  errorText = '',
  assistantText = '',
  isStreaming = false,
  recentTurns = [],
  perf = null,
  accountName = '',
  pageLabel = '',
  providerLabel = '',
  liveMode = false,
  wakeEnabled = false,
  customWakePhrase = '',
  hasKey = true,
  pendingConfirm = null,
  onConfirmDecision,
  onOpenSetup,
  onToggleLive,
  onCoreTap,
  onHoldStart,
  onHoldEnd,
  onStop,
  onToggleCompact,
  onClose,
}) {
  const wrapRef = useRef(null);
  const canvasRef = useRef(null);
  const miniRef = useRef(null);
  const tapRef = useRef(null);
  const statusRef = useRef(status);
  const reducedRef = useRef(reducedMotion);
  const busRef = useRef(bus);
  const spaceHeldRef = useRef(false);
  const [showHistory, setShowHistory] = useState(false);
  const clock = useClock();

  useEffect(() => {
    statusRef.current = status;
  }, [status]);
  useEffect(() => {
    reducedRef.current = reducedMotion;
  }, [reducedMotion]);
  useEffect(() => {
    busRef.current = bus;
  }, [bus]);

  // Esc closes history or HUD; hold Space for push-to-talk
  useEffect(() => {
    const isEditable = (el) => {
      if (!el) return false;
      const tag = el.tagName?.toLowerCase();
      return tag === 'input' || tag === 'textarea' || tag === 'select' || el.isContentEditable;
    };
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        if (showHistory) setShowHistory(false);
        else onClose?.();
        return;
      }
      if (e.code === 'Space' && !e.repeat && !isEditable(e.target) && onHoldStart) {
        e.preventDefault();
        spaceHeldRef.current = true;
        onHoldStart();
      }
    };
    const onKeyUp = (e) => {
      if (e.code === 'Space' && spaceHeldRef.current) {
        e.preventDefault();
        spaceHeldRef.current = false;
        onHoldEnd?.();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      if (spaceHeldRef.current) {
        spaceHeldRef.current = false;
        onHoldEnd?.();
      }
    };
  }, [onClose, onHoldStart, onHoldEnd, showHistory]);

  // ---------------------------------------------------------------------
  // Canvas renderer
  // ---------------------------------------------------------------------
  useEffect(() => {
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    if (!wrap || !canvas) return undefined;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;
    const mini = miniRef.current;
    const mctx = mini ? mini.getContext('2d') : null;

    let w = 0;
    let h = 0;
    let dpr = 1;
    let R = 100;
    let cx = 0;
    let cy = 0;
    let gridCanvas = null;

    const buildGrid = () => {
      // static dotted grid, brightest near the core
      const g = document.createElement('canvas');
      g.width = Math.max(1, Math.floor(w * dpr));
      g.height = Math.max(1, Math.floor(h * dpr));
      const gc = g.getContext('2d');
      gc.setTransform(dpr, 0, 0, dpr, 0, 0);
      const step = 30;
      const maxD = Math.hypot(w, h) * 0.55;
      for (let x = (w / 2) % step; x < w; x += step) {
        for (let y = (h / 2) % step; y < h; y += step) {
          const d = Math.hypot(x - cx, y - cy) / maxD;
          const a = Math.max(0, 0.34 * (1 - d)) ** 1.4;
          if (a < 0.01) continue;
          gc.fillStyle = `rgba(90,200,255,${a})`;
          gc.fillRect(x - 0.5, y - 0.5, 1.4, 1.4);
        }
      }
      gridCanvas = g;
    };

    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = wrap.clientWidth;
      h = wrap.clientHeight;
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      R = Math.max(40, Math.min(h * 0.152, w * 0.168));
      cx = w / 2;
      cy = h * 0.435;
      if (tapRef.current) {
        const d = R * 2.1;
        tapRef.current.style.width = `${d}px`;
        tapRef.current.style.height = `${d}px`;
        tapRef.current.style.top = `${cy}px`;
      }
      if (mini && mctx) {
        mini.width = Math.floor(mini.clientWidth * dpr) || 1;
        mini.height = Math.floor(mini.clientHeight * dpr) || 1;
        mctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
      buildGrid();
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(wrap);

    const particles = makeParticles(120);
    const ripples = [];
    const hexCols = [
      Array.from({ length: HEX_ROWS }, hexLine),
      Array.from({ length: HEX_ROWS }, hexLine),
    ];
    const sp = new Float32Array(SPECTRUM_BANDS); // eased spectrum
    const peaks = new Float32Array(SPECTRUM_BANDS); // peak-hold caps

    let raf = 0;
    let last = performance.now();
    let t = 0;
    let lvl = 0;
    let lastRipple = 0;
    let lastHex = 0;
    let rotA = 0;
    let rotB = 0;
    let rotC = 0;
    let rotD = 0;
    let sweep = 0;
    let colP = PALETTES.idle.p;
    let colS = PALETTES.idle.s;
    const born = performance.now();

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
      const intro = reduced ? 1 : easeOut(clamp01((now - born) / 1700));
      const fade = (delay) => clamp01((intro - delay) / (1 - delay));

      // smooth palette
      const pal = PALETTES[st] || PALETTES.idle;
      colP = mix(colP, pal.p, 0.07);
      colS = mix(colS, pal.s, 0.07);

      // level
      let target;
      if (st === 'speaking' || st === 'listening') {
        target = Math.max(st === 'listening' ? 0.07 : 0.16, b?.level || 0);
      } else if (st === 'thinking') {
        target = 0.15 + 0.07 * Math.sin(t * 3.2);
      } else if (st === 'acting') {
        target = 0.2 + 0.08 * Math.sin(t * 6);
      } else {
        target = 0.05 + 0.02 * Math.sin(t * 1.4);
      }
      lvl += (target - lvl) * 0.22;
      const pulse = b?.pulse || 0;

      // spectrum easing + peak hold
      const raw = b?.spectrum;
      for (let i = 0; i < SPECTRUM_BANDS; i += 1) {
        let v = raw ? raw[i] : 0;
        if (st === 'thinking' || st === 'acting') {
          v = Math.max(v, 0.13 + 0.11 * Math.sin(i * 0.5 - t * 7) * Math.sin(t * 2 + i * 0.1));
        }
        v = Math.max(v, (st === 'idle' ? 0.025 : 0.05) + 0.022 * Math.sin(i * 0.9 + t * 2.2));
        sp[i] += (v - sp[i]) * 0.35;
        peaks[i] = Math.max(sp[i], peaks[i] - dt * 0.35);
      }

      // rotation speeds
      const spd = st === 'thinking' ? 1.7 : st === 'acting' ? 2.3 : st === 'listening' ? 0.9 : st === 'speaking' ? 0.8 : 0.3;
      rotA += dt * spd * 0.55 * motion;
      rotB -= dt * spd * 0.8 * motion;
      rotC += dt * spd * 0.22 * motion;
      rotD -= dt * spd * 0.12 * motion;
      sweep += dt * (st === 'thinking' || st === 'acting' ? 2.6 : 0.7) * motion;

      ctx.clearRect(0, 0, w, h);
      ctx.lineCap = 'round';
      ctx.globalCompositeOperation = 'source-over';

      // ---- backdrop dot grid ----
      if (gridCanvas) {
        ctx.globalAlpha = fade(0);
        ctx.drawImage(gridCanvas, 0, 0, w, h);
        ctx.globalAlpha = 1;
      }

      // ---- horizon / crosshair lines ----
      ctx.save();
      ctx.strokeStyle = rgba(colP, 0.1 * fade(0.1));
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, cy);
      ctx.lineTo(cx - R * 2.55, cy);
      ctx.moveTo(cx + R * 2.55, cy);
      ctx.lineTo(w, cy);
      ctx.moveTo(cx, 0);
      ctx.lineTo(cx, cy - R * 2.55);
      ctx.moveTo(cx, cy + R * 2.55);
      ctx.lineTo(cx, h);
      ctx.stroke();
      ctx.restore();

      ctx.globalCompositeOperation = 'lighter';

      // ---- ambient glow ----
      const glowR = R * (2.5 + lvl * 0.5 + pulse * 0.25);
      const glow = ctx.createRadialGradient(cx, cy, R * 0.2, cx, cy, glowR);
      glow.addColorStop(0, rgba(colP, (0.3 + lvl * 0.35) * fade(0)));
      glow.addColorStop(0.45, rgba(colP, (0.07 + lvl * 0.1) * fade(0)));
      glow.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(cx, cy, glowR, 0, TAU);
      ctx.fill();

      // ---- radar sweep wedge ----
      const sweepStrength = st === 'thinking' || st === 'acting' ? 1 : 0.22;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(sweep);
      for (let i = 0; i < 34; i += 1) {
        ctx.strokeStyle = rgba(colP, (0.14 * sweepStrength * (34 - i)) / 34 * fade(0.3));
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, R * 2.18, -i * 0.02, -i * 0.02 + 0.022);
        ctx.stroke();
      }
      ctx.strokeStyle = rgba(colP, (0.65 * sweepStrength + 0.08) * fade(0.3));
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(R * 1.3, 0);
      ctx.lineTo(R * 2.26, 0);
      ctx.stroke();
      ctx.restore();

      // ---- ring helpers ----
      const ring = (radius, width, color, alpha, dash) => {
        ctx.strokeStyle = rgba(color, alpha);
        ctx.lineWidth = width;
        if (dash) ctx.setLineDash(dash);
        ctx.beginPath();
        ctx.arc(cx, cy, radius, 0, TAU);
        ctx.stroke();
        if (dash) ctx.setLineDash([]);
      };
      const arcs = (radius, rot, list, width, color, alpha, cap) => {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(rot);
        ctx.strokeStyle = rgba(color, alpha);
        ctx.lineWidth = width;
        for (const [a0, a1] of list) {
          ctx.beginPath();
          ctx.arc(0, 0, radius, a0, a1);
          ctx.stroke();
          if (cap) {
            ctx.fillStyle = rgba([255, 255, 255], Math.min(1, alpha + 0.2));
            ctx.beginPath();
            ctx.arc(Math.cos(a1) * radius, Math.sin(a1) * radius, width * 0.9, 0, TAU);
            ctx.fill();
          }
        }
        ctx.restore();
      };
      const segRing = (radius, rot, count, gap, width, color, alpha) => {
        const step = TAU / count;
        const list = [];
        for (let i = 0; i < count; i += 1) list.push([i * step + gap, (i + 1) * step - gap]);
        arcs(radius, rot, list, width, color, alpha, false);
      };

      // ---- outermost thin ring + degree scale ----
      const a1 = fade(0.05);
      ring(R * 2.42, 1, colP, 0.22 * a1);
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(rotD);
      for (let i = 0; i < 120; i += 1) {
        const a = (i / 120) * TAU;
        const major = i % 10 === 0;
        const r1 = R * 2.42;
        const r2 = r1 - (major ? R * 0.1 : R * 0.04);
        ctx.strokeStyle = rgba(colP, (major ? 0.7 : 0.25) * a1);
        ctx.lineWidth = major ? 1.6 : 1;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * r1, Math.sin(a) * r1);
        ctx.lineTo(Math.cos(a) * r2, Math.sin(a) * r2);
        ctx.stroke();
      }
      ctx.restore();

      ctx.globalCompositeOperation = 'source-over';
      // degree numerals
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(rotD);
      ctx.font = `${Math.max(8, R * 0.052)}px ${MONO}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = rgba(colP, 0.55 * a1);
      for (let i = 0; i < 12; i += 1) {
        const a = (i / 12) * TAU;
        const rr = R * 2.56;
        ctx.save();
        ctx.translate(Math.cos(a) * rr, Math.sin(a) * rr);
        ctx.rotate(a + Math.PI / 2);
        ctx.fillText(String(i * 30).padStart(3, '0'), 0, 0);
        ctx.restore();
      }
      ctx.restore();

      // ---- curved ring text ----
      const textSize = Math.max(8, R * 0.058);
      ctx.save();
      ctx.font = `600 ${textSize}px ${MONO}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = rgba(colP, 0.62 * fade(0.2));
      const tr = R * 2.22;
      const stepA = (textSize * 0.66) / tr;
      const textRot = rotC * 1.3;
      for (let i = 0; i < RING_TEXT.length; i += 1) {
        const ch = RING_TEXT[i];
        if (ch === ' ') continue;
        const a = textRot + i * stepA;
        ctx.save();
        ctx.translate(cx + Math.cos(a) * tr, cy + Math.sin(a) * tr);
        ctx.rotate(a + Math.PI / 2);
        ctx.fillText(ch, 0, 0);
        ctx.restore();
      }
      ctx.restore();
      ctx.globalCompositeOperation = 'lighter';

      // ---- mid rings ----
      const a2 = fade(0.15);
      ring(R * 2.1, 1, colS, 0.22 * a2, [2, 9]);
      arcs(R * 2.0, rotB * 0.7, [[0.2, 1.25], [2.4, 3.3], [4.2, 5.4]], Math.max(2, R * 0.022), colS, (0.55 + lvl * 0.3) * a2, true);
      ring(R * 1.88, 1, colP, 0.3 * a2);
      arcs(R * 1.8, rotA, [[0.15, 1.35], [1.75, 2.0], [2.4, 3.8], [4.0, 4.35], [4.6, 5.9]], Math.max(3, R * 0.04), colP, (0.62 + lvl * 0.33) * a2, false);
      segRing(R * 1.66, -rotA * 1.4, 36, 0.035, Math.max(1.6, R * 0.016), colS, 0.4 * a2);
      ring(R * 1.54, 1, colP, 0.25 * a2, [1, 5]);

      // triangle markers riding the mid rings
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(rotB * 0.9);
      ctx.fillStyle = rgba(colP, 0.85 * a2);
      for (let k = 0; k < 4; k += 1) {
        ctx.save();
        ctx.rotate((k / 4) * TAU);
        ctx.translate(R * 1.93, 0);
        ctx.beginPath();
        ctx.moveTo(-R * 0.045, 0);
        ctx.lineTo(R * 0.03, -R * 0.03);
        ctx.lineTo(R * 0.03, R * 0.03);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();

      // ---- radial spectrum (mirrored) with peak caps ----
      const a3 = fade(0.3);
      const barCount = SPECTRUM_BANDS * 2;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(rotC * 0.5 - Math.PI / 2);
      const barInner = R * 1.02;
      const maxLen = R * 0.46;
      for (let i = 0; i < barCount; i += 1) {
        const a = (i / barCount) * TAU;
        const half = i < SPECTRUM_BANDS ? i : barCount - 1 - i;
        const v = Math.min(1, sp[half] + pulse * 0.1);
        const len = R * 0.03 + v * maxLen;
        const col = mix(colP, colS, (Math.sin(a * 2 + t) + 1) / 2 * 0.55);
        ctx.strokeStyle = rgba(col, (0.4 + v * 0.6) * a3);
        ctx.lineWidth = Math.max(1.5, R * 0.015);
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * barInner, Math.sin(a) * barInner);
        ctx.lineTo(Math.cos(a) * (barInner + len), Math.sin(a) * (barInner + len));
        ctx.stroke();
        const pk = R * 0.03 + Math.min(1, peaks[half]) * maxLen;
        ctx.fillStyle = rgba([255, 255, 255], (0.25 + peaks[half] * 0.6) * a3);
        ctx.fillRect(Math.cos(a) * (barInner + pk + 3) - 0.9, Math.sin(a) * (barInner + pk + 3) - 0.9, 1.8, 1.8);
      }
      ctx.restore();

      // ---- inner scale ring ----
      ring(R * 0.98, 1.4, colP, 0.7 * a3);
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(-rotC * 1.6);
      for (let i = 0; i < 72; i += 1) {
        const a = (i / 72) * TAU;
        const major = i % 6 === 0;
        ctx.strokeStyle = rgba(colP, (major ? 0.8 : 0.3) * a3);
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * R * 0.9, Math.sin(a) * R * 0.9);
        ctx.lineTo(Math.cos(a) * R * (major ? 0.82 : 0.86), Math.sin(a) * R * (major ? 0.82 : 0.86));
        ctx.stroke();
      }
      ctx.restore();

      // ---- voice waveform ring (shaped by the real spectrum) ----
      ctx.save();
      ctx.translate(cx, cy);
      const wavePts = 256;
      const waveBase = R * 0.7;
      for (let pass = 0; pass < 2; pass += 1) {
        ctx.beginPath();
        for (let i = 0; i <= wavePts; i += 1) {
          const a = (i / wavePts) * TAU;
          const idx = Math.floor((Math.abs(((i / wavePts) * 2 - 1)) * (SPECTRUM_BANDS - 1)));
          const k = pass === 0 ? 1 : -0.7;
          const wob =
            Math.sin(a * 5 + t * 5.5 * k) * 0.45 +
            Math.sin(a * 9 - t * 3.7) * 0.28 +
            Math.sin(a * 14 + t * 8.1 * k) * 0.18 +
            (sp[idx] - 0.05) * 2.4 * (pass === 0 ? 1 : 0.6);
          const amp = R * (0.012 + lvl * 0.15) * (pass === 0 ? 1 : 0.6);
          const r = waveBase + wob * amp;
          const x = Math.cos(a) * r;
          const y = Math.sin(a) * r;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.closePath();
        ctx.strokeStyle = rgba(pass === 0 ? colP : colS, (pass === 0 ? 0.95 : 0.6) * a3);
        ctx.lineWidth = pass === 0 ? 2.2 : 1.3;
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
          ctx.lineWidth = 1.5 + (1 - k) * 2.5;
          ctx.beginPath();
          ctx.arc(cx, cy, R * (0.55 + ease * 1.7), 0, TAU);
          ctx.stroke();
        }
      }

      // ---- orbiting data motes ----
      if (!reduced) {
        const boost = st === 'thinking' ? 2.4 : st === 'acting' ? 3 : st === 'speaking' ? 1 + lvl * 2 : 1;
        for (const p of particles) {
          p.a += p.sp * dt * boost * 0.5;
          const wob = Math.sin(t * 0.8 + p.ph) * 0.05;
          const rr = R * (p.r + wob + (st === 'speaking' ? lvl * 0.1 : 0));
          const px = cx + Math.cos(p.a) * rr;
          const py = cy + Math.sin(p.a) * rr;
          ctx.fillStyle = rgba(p.r > 1.5 ? colS : colP, (0.3 + 0.4 * Math.abs(Math.sin(t + p.ph))) * a3);
          ctx.beginPath();
          ctx.arc(px, py, p.size, 0, TAU);
          ctx.fill();
        }
      }

      // ---- the core ("eye") ----
      const a4 = fade(0.45);
      const nucleus = R * 0.4 * (1 + lvl * 0.2 + pulse * 0.06);
      ctx.save();
      ctx.translate(cx, cy);

      // dark lens so the bright core pops
      ctx.globalCompositeOperation = 'source-over';
      const lens = ctx.createRadialGradient(0, 0, nucleus * 0.2, 0, 0, R * 0.6);
      lens.addColorStop(0, 'rgba(2,10,20,0.85)');
      lens.addColorStop(1, 'rgba(2,10,20,0)');
      ctx.fillStyle = lens;
      ctx.beginPath();
      ctx.arc(0, 0, R * 0.6, 0, TAU);
      ctx.fill();
      ctx.globalCompositeOperation = 'lighter';

      // coil blocks
      ctx.save();
      ctx.rotate(-rotA * 1.3);
      for (let i = 0; i < 12; i += 1) {
        const a = (i / 12) * TAU;
        ctx.strokeStyle = rgba(colP, 0.9 * a4);
        ctx.lineWidth = Math.max(2.4, R * 0.04);
        ctx.beginPath();
        ctx.arc(0, 0, nucleus * 1.32, a + 0.05, a + TAU / 12 - 0.1);
        ctx.stroke();
      }
      ctx.restore();

      // hex frame
      ctx.save();
      ctx.rotate(rotB * 0.6);
      ctx.strokeStyle = rgba(colS, 0.75 * a4);
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      for (let i = 0; i <= 6; i += 1) {
        const a = (i / 6) * TAU;
        const x = Math.cos(a) * nucleus * 1.1;
        const y = Math.sin(a) * nucleus * 1.1;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
      ctx.restore();

      // body
      const body = ctx.createRadialGradient(0, 0, nucleus * 0.04, 0, 0, nucleus);
      body.addColorStop(0, `rgba(255,255,255,${a4})`);
      body.addColorStop(0.3, rgba(mix(colP, [255, 255, 255], 0.45), 0.95 * a4));
      body.addColorStop(0.72, rgba(colP, 0.5 * a4));
      body.addColorStop(1, rgba(colP, 0.04));
      ctx.fillStyle = body;
      ctx.beginPath();
      ctx.arc(0, 0, nucleus, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = rgba(colP, 0.95 * a4);
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(0, 0, nucleus, 0, TAU);
      ctx.stroke();

      // inner iris lines
      ctx.rotate(rotA * 0.8);
      ctx.strokeStyle = rgba([255, 255, 255], 0.5 * a4);
      ctx.lineWidth = 1;
      for (let i = 0; i < 3; i += 1) {
        ctx.rotate(TAU / 3);
        ctx.beginPath();
        ctx.arc(0, nucleus * 0.5, nucleus * 0.5, -1.2, 1.2);
        ctx.stroke();
      }
      ctx.restore();

      ctx.globalCompositeOperation = 'source-over';

      // ---- cardinal callouts ----
      if (cx - R * 2.46 - 34 - 110 > 290 && !reduced) {
        const lab = (x, y, text, align, alpha) => {
          ctx.textAlign = align;
          ctx.fillStyle = rgba(colP, alpha);
          ctx.fillText(text, x, y);
        };
        ctx.font = `600 10px ${MONO}`;
        ctx.textBaseline = 'middle';
        const ca = 0.75 * fade(0.6);
        const drawCall = (side, line1, line2) => {
          const dir = side === 'l' ? -1 : 1;
          const x0 = cx + dir * R * 2.46;
          const x1 = cx + dir * (R * 2.46 + 34);
          ctx.strokeStyle = rgba(colP, 0.55 * fade(0.6));
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(x0, cy);
          ctx.lineTo(x1, cy);
          ctx.stroke();
          ctx.fillStyle = rgba(colP, ca);
          ctx.beginPath();
          ctx.moveTo(x0, cy - 3.5);
          ctx.lineTo(x0 + dir * 5, cy);
          ctx.lineTo(x0, cy + 3.5);
          ctx.closePath();
          ctx.fill();
          const al = side === 'l' ? 'right' : 'left';
          lab(x1 + dir * 8, cy - 8, line1, al, ca);
          ctx.fillStyle = rgba([255, 255, 255], 0.8 * fade(0.6));
          ctx.textAlign = al;
          ctx.fillText(line2, x1 + dir * 8, cy + 8);
        };
        drawCall('l', 'INPUT LEVEL', `${String(Math.round(lvl * 100)).padStart(3, '0')} %`);
        drawCall('r', 'CORE MODE', (STATUS_COPY[st] || STATUS_COPY.idle).toUpperCase());
      }

      // ---- corner brackets ----
      const m = Math.min(w, h);
      const pad = Math.max(14, m * 0.03);
      const len = Math.max(26, m * 0.06);
      ctx.strokeStyle = rgba(colP, 0.55 * fade(0));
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

      // ---- scrolling hex streams (wide screens) ----
      if (!reduced && w > 1250) {
        if (now - lastHex > (st === 'idle' ? 460 : 130)) {
          lastHex = now;
          for (const col of hexCols) {
            col.shift();
            col.push(hexLine());
          }
        }
        ctx.font = `10px ${MONO}`;
        ctx.textBaseline = 'middle';
        ctx.textAlign = 'left';
        hexCols.forEach((col, ci) => {
          const x = ci === 0 ? pad + 10 : w - pad - 70;
          col.forEach((line, i) => {
            ctx.fillStyle = rgba(colP, (0.06 + (i / col.length) * 0.2) * fade(0.5));
            ctx.fillText(line, x, h * 0.72 + i * 14 - col.length * 7);
          });
        });
      }

      // ---- mini live analyzer in the side panel ----
      if (mctx && mini.clientWidth > 0) {
        const mw = mini.clientWidth;
        const mh = mini.clientHeight;
        mctx.clearRect(0, 0, mw, mh);
        const bars = 32;
        const gap = 2;
        const bw = (mw - gap * (bars - 1)) / bars;
        for (let i = 0; i < bars; i += 1) {
          const v = Math.min(1, (sp[i * 2] + sp[i * 2 + 1]) * 0.5 + pulse * 0.08);
          const bh = 2 + v * (mh - 3);
          mctx.fillStyle = rgba(mix(colP, colS, i / bars), 0.4 + v * 0.6);
          mctx.fillRect(i * (bw + gap), mh - bh, bw, bh);
        }
      }
    };

    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, []);

  const hasReply = Boolean(cleanForCaption(assistantText));

  const listening = status === 'listening';
  const busy = status === 'thinking' || status === 'acting' || status === 'speaking';
  const showCaptions =
    hasReply &&
    !pendingConfirm &&
    !errorText &&
    !listening &&
    (status !== 'thinking' || isStreaming);
  const firstCustomWake = parseCustomWakePhrases(customWakePhrase)[0] || '';
  const hint = errorText
    ? errorText
    : listening
      ? 'Go ahead, I’m listening. Release Space or pause to send.'
      : status === 'thinking'
        ? 'Processing your request.'
        : busy
          ? 'Tap the core to interrupt.'
          : !hasKey
            ? 'Voice workspace commands ready — add an AI key in Setup for full analysis.'
            : wakeEnabled
              ? firstCustomWake
                ? `Say “Hey Mave”, “${firstCustomWake}”, hold Space, or tap core.`
                : 'Say “Hey Mave”, hold Space, or tap the core.'
              : 'Tap the core, hold Space, or press Alt+V to speak.';

  const net = perf ? perf.netPerformance : 0;
  const money = (v) =>
    perf?.metricUnit === '$'
      ? `${v >= 0 ? '+' : '-'}$${Math.abs(v).toLocaleString('en-US', { maximumFractionDigits: 0 })}`
      : `${v >= 0 ? '+' : ''}${Number(v).toFixed(2)}R`;
  const winPct = perf ? Math.max(0, Math.min(100, Number(perf.winRatePct) || 0)) : 0;

  const hh = String(clock.getHours()).padStart(2, '0');
  const mm = String(clock.getMinutes()).padStart(2, '0');
  const ss = String(clock.getSeconds()).padStart(2, '0');

  return (
    <div
      ref={wrapRef}
      className={`mave-jarvis is-${status}`}
      data-mave-ui="true"
      role="dialog"
      aria-modal="true"
      aria-label="Mave AI voice interface"
    >
      <canvas ref={canvasRef} className="mave-jarvis-canvas" aria-hidden="true" />
      <div className="mave-jarvis-scan" aria-hidden="true" />
      <div className="mave-jarvis-vignette" aria-hidden="true" />

      {/* Click target over the reactor core */}
      <button
        ref={tapRef}
        type="button"
        className="mave-jarvis-core-tap"
        onClick={onCoreTap}
        aria-label={listening ? 'Stop listening' : busy ? 'Interrupt Mave and speak' : 'Speak to Mave'}
      />

      <header className="mave-jarvis-top">
        <div className="mave-jarvis-title">
          <span className="mave-jarvis-logo" aria-hidden="true" />
          <div className="mave-jarvis-title-text">
            <span className="mave-jarvis-name">M·A·V·E</span>
            <span className="mave-jarvis-sub">AI CORE // VOICE INTERFACE</span>
          </div>
          <span className={`mave-jarvis-state is-${status}`} aria-live="polite">
            <i />
            {STATUS_COPY[status] || STATUS_COPY.idle}
          </span>
        </div>
        <div className="mave-jarvis-top-right">
          <span className="mave-jarvis-clock" aria-hidden="true">
            {hh}:{mm}
            <small>:{ss}</small>
          </span>
          {recentTurns.length > 0 && (
            <button
              type="button"
              className={`mave-jarvis-close${showHistory ? ' is-active' : ''}`}
              onClick={() => setShowHistory((v) => !v)}
              title="Recent turns"
              aria-label="Toggle recent conversation history"
              aria-expanded={showHistory}
            >
              <History size={16} />
            </button>
          )}
          {onToggleCompact && (
            <button
              type="button"
              className="mave-jarvis-close mave-jarvis-compact-btn"
              onClick={onToggleCompact}
              title="Compact mode (view page)"
              aria-label="Switch Jarvis to compact mode"
            >
              <Minimize2 size={16} />
            </button>
          )}
          <button type="button" className="mave-jarvis-close" onClick={onClose} aria-label="Close voice interface (Esc)">
            <X size={17} />
          </button>
        </div>
      </header>

      {showHistory && recentTurns.length > 0 && (
        <aside className="mave-jarvis-history" aria-label="Recent turns">
          <div className="mave-jarvis-history-head">
            <span>Recent Turns</span>
            <button type="button" onClick={() => setShowHistory(false)} aria-label="Close recent turns">
              <X size={13} />
            </button>
          </div>
          <div className="mave-jarvis-history-list">
            {recentTurns.map((m) => (
              <div key={m.id} className={`mave-jarvis-history-item is-${m.role}`}>
                <span>{m.role === 'user' ? 'YOU' : 'MAVE'}</span>
                <p>{cleanForCaption(m.content)}</p>
              </div>
            ))}
          </div>
        </aside>
      )}

      {perf && (
        <aside className="mave-jarvis-side is-left" aria-label="Account telemetry">
          <div className="mave-jarvis-panel">
            <div className="mave-jarvis-panel-head">
              <span>Telemetry</span>
              <em>LIVE</em>
            </div>
            <div className="mave-jarvis-stat is-hero">
              <span>Net result</span>
              <strong className={net >= 0 ? 'is-win' : 'is-loss'}>{money(net)}</strong>
            </div>
            <div className="mave-jarvis-stat">
              <span>Win rate</span>
              <strong>{perf.winRatePct}%</strong>
              <div className="mave-jarvis-meter" aria-hidden="true">
                <i style={{ width: `${winPct}%` }} />
              </div>
            </div>
            <div className="mave-jarvis-row">
              <div className="mave-jarvis-stat">
                <span>Profit factor</span>
                <strong>{perf.profitFactor}</strong>
              </div>
              <div className="mave-jarvis-stat">
                <span>Trades</span>
                <strong>{perf.tradeCount}</strong>
              </div>
            </div>
          </div>
        </aside>
      )}

      <aside className="mave-jarvis-side is-right" aria-label="Session">
        <div className="mave-jarvis-panel">
          <div className="mave-jarvis-panel-head">
            <span>Session</span>
            <em>{wakeEnabled ? 'WAKE ON' : 'WAKE OFF'}</em>
          </div>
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
            <span>Audio analyzer</span>
            <canvas ref={miniRef} className="mave-jarvis-mini" aria-hidden="true" />
          </div>
        </div>
      </aside>

      <section className="mave-jarvis-captions" aria-live="polite">
        {userText && (
          <p className="mave-jarvis-user">
            <span>YOU</span> {userText}
          </p>
        )}
        {pendingConfirm ? (
          <div className="mave-jarvis-confirm" role="alertdialog" aria-label="Confirm action">
            <p>{pendingConfirm.prompt}</p>
            <div className="mave-jarvis-confirm-actions">
              <button
                type="button"
                className="mave-jarvis-pill is-danger"
                onClick={() => onConfirmDecision?.(true)}
              >
                Confirm
              </button>
              <button
                type="button"
                className="mave-jarvis-pill"
                onClick={() => onConfirmDecision?.(false)}
              >
                Cancel
              </button>
            </div>
          </div>
        ) : showCaptions ? (
          <MovieCaptions text={assistantText} replyId={replyId} status={status} bus={bus} />
        ) : (
          <div className="mave-jarvis-hint-wrap">
            <p className={`mave-jarvis-hint${errorText ? ' is-error' : ''}`}>{hint}</p>
            {(errorText || !hasKey) && onOpenSetup && (
              <button
                type="button"
                className="mave-jarvis-pill mave-jarvis-setup-btn"
                onClick={onOpenSetup}
              >
                <span>Open Setup</span>
              </button>
            )}
          </div>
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
          <span className="mave-jarvis-mic-ring" aria-hidden="true" />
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

function MaveJarvisCompact({
  status = 'idle',
  bus,
  reducedMotion = false,
  topOffset = 78,
  replyId = '',
  userText = '',
  errorText = '',
  assistantText = '',
  isStreaming = false,
  recentTurns = [],
  accountName = '',
  pageLabel = '',
  liveMode = false,
  wakeEnabled = false,
  customWakePhrase = '',
  hasKey = true,
  pendingConfirm = null,
  onConfirmDecision,
  onOpenSetup,
  onToggleLive,
  onCoreTap,
  onStop,
  onToggleCompact,
  onClose,
}) {
  const [showHistory, setShowHistory] = useState(false);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        if (showHistory) setShowHistory(false);
        else onClose?.();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, showHistory]);

  const hasReply = Boolean(cleanForCaption(assistantText));
  const listening = status === 'listening';
  const busy = status === 'thinking' || status === 'acting' || status === 'speaking';
  const showCaptions =
    hasReply &&
    !pendingConfirm &&
    !errorText &&
    !listening &&
    (status !== 'thinking' || isStreaming);

  const firstCustomWake = parseCustomWakePhrases(customWakePhrase)[0] || '';
  const hint = errorText
    ? errorText
    : listening
      ? 'Listening… speak your command.'
      : status === 'thinking'
        ? 'Reasoning…'
        : status === 'acting'
          ? 'Operating workspace…'
          : busy
            ? 'Tap mic to interrupt.'
            : !hasKey
              ? 'Compact HUD · Voice commands ready · Add AI key in Setup for analysis.'
              : wakeEnabled
                ? firstCustomWake
                  ? `Compact HUD · Say “${firstCustomWake}” / “Hi Mave” or tap mic.`
                  : 'Compact HUD · Say “Hey / Hello / Hi Mave” or tap mic.'
                : 'Compact HUD · Tap mic or Alt+V to speak.';

  const contextMeta = [accountName, pageLabel || 'Workspace'].filter(Boolean).join(' · ');

  return (
    <section
      className={`mave-jarvis-compact is-${status}`}
      style={{ '--mave-top-offset': `${topOffset}px` }}
      data-mave-ui="true"
      role="region"
      aria-label="Mave AI compact voice interface"
    >
      <header className="mave-jvc-head">
        <div className="mave-jvc-brand">
          <MaveCoreVisualizer
            status={status}
            bus={bus}
            size={40}
            reducedMotion={reducedMotion}
          />
          <div className="mave-jvc-titles">
            <div className="mave-jvc-title-row">
              <span className="mave-jvc-name">M·A·V·E</span>
              <span className={`mave-jvc-state is-${status}`} aria-live="polite">
                {STATUS_COPY[status] || STATUS_COPY.idle}
              </span>
            </div>
            {contextMeta && <span className="mave-jvc-meta">{contextMeta}</span>}
          </div>
        </div>

        <div className="mave-jvc-head-actions">
          {recentTurns.length > 0 && (
            <button
              type="button"
              className={`mave-jvc-icon-btn${showHistory ? ' is-active' : ''}`}
              onClick={() => setShowHistory((v) => !v)}
              title="Recent turns"
              aria-label="Toggle recent turns"
              aria-expanded={showHistory}
            >
              <History size={15} />
            </button>
          )}
          <button
            type="button"
            className="mave-jvc-icon-btn"
            onClick={onToggleCompact}
            title="Expand full Jarvis HUD"
            aria-label="Expand full Jarvis HUD"
          >
            <Maximize2 size={15} />
          </button>
          <button
            type="button"
            className="mave-jvc-icon-btn"
            onClick={onClose}
            title="Close Jarvis (Esc)"
            aria-label="Close voice interface"
          >
            <X size={16} />
          </button>
        </div>
      </header>

      <div className="mave-jvc-body" aria-live="polite">
        {showHistory && recentTurns.length > 0 ? (
          <div className="mave-jvc-history">
            {recentTurns.map((m) => (
              <div key={m.id} className={`mave-jarvis-history-item is-${m.role}`}>
                <span>{m.role === 'user' ? 'YOU' : 'MAVE'}</span>
                <p>{cleanForCaption(m.content)}</p>
              </div>
            ))}
          </div>
        ) : (
          <>
            {userText && (
              <p className="mave-jvc-user">
                <span>YOU</span> {userText}
              </p>
            )}

            {pendingConfirm ? (
              <div className="mave-jarvis-confirm mave-jvc-confirm" role="alertdialog" aria-label="Confirm action">
                <p>{pendingConfirm.prompt}</p>
                <div className="mave-jarvis-confirm-actions">
                  <button
                    type="button"
                    className="mave-jarvis-pill is-danger"
                    onClick={() => onConfirmDecision?.(true)}
                  >
                    Confirm
                  </button>
                  <button
                    type="button"
                    className="mave-jarvis-pill"
                    onClick={() => onConfirmDecision?.(false)}
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : showCaptions ? (
              <div className="mave-jvc-captions">
                <MovieCaptions text={assistantText} replyId={replyId} status={status} bus={bus} />
              </div>
            ) : (
              <div className="mave-jvc-hint-wrap">
                <p className={`mave-jvc-hint${errorText ? ' is-error' : ''}`}>{hint}</p>
                {(errorText || !hasKey) && onOpenSetup && (
                  <button
                    type="button"
                    className="mave-jarvis-pill mave-jarvis-setup-btn"
                    onClick={onOpenSetup}
                  >
                    <span>Open Setup</span>
                  </button>
                )}
              </div>
            )}
          </>
        )}
      </div>

      <footer className="mave-jvc-controls">
        <button
          type="button"
          onClick={onToggleLive}
          className={`mave-jvc-pill${liveMode ? ' is-on' : ''}`}
          aria-pressed={liveMode}
          title="Keep listening after every reply"
        >
          <LiveIcon size={14} />
          <span>Live</span>
        </button>

        <button
          type="button"
          onClick={onCoreTap}
          className={`mave-jvc-mic${listening ? ' is-listening' : ''}`}
          aria-label={listening ? 'Stop listening' : 'Speak to Mave'}
        >
          {listening ? <MicOff size={18} /> : <Mic size={18} />}
        </button>

        <button
          type="button"
          onClick={onStop}
          className="mave-jvc-pill"
          disabled={!busy && !listening}
          title="Stop everything"
        >
          <Square size={12} />
          <span>Stop</span>
        </button>
      </footer>
    </section>
  );
}

export default function MaveJarvisHUD(props) {
  if (props.compact) {
    return <MaveJarvisCompact {...props} />;
  }
  return <MaveJarvisFull {...props} />;
}
