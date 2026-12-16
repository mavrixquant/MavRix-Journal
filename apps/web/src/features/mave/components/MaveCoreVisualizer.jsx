import { useEffect, useRef } from 'react';

const STATUS_COLORS = {
  idle: { primary: '#4AD6FF', secondary: '#E4B45A', glow: 'rgba(74,214,255,0.30)' },
  listening: { primary: '#46F5FF', secondary: '#78FFE1', glow: 'rgba(70,245,255,0.42)' },
  thinking: { primary: '#5ABEFF', secondary: '#FFC45A', glow: 'rgba(90,190,255,0.38)' },
  acting: { primary: '#FFB246', secondary: '#4AD6FF', glow: 'rgba(255,178,70,0.36)' },
  speaking: { primary: '#6EE8FF', secondary: '#FFFFFF', glow: 'rgba(110,232,255,0.45)' },
  error: { primary: '#FF5460', secondary: '#FF9678', glow: 'rgba(255,84,96,0.36)' },
};

/**
 * Compact reactor orb. Reads live audio from `bus` (a mutable ref-like object)
 * every frame, so audio never causes React re-renders.
 */
export default function MaveCoreVisualizer({ status = 'idle', bus = null, size = 132, reducedMotion = false }) {
  const canvasRef = useRef(null);
  const statusRef = useRef(status);
  const busRef = useRef(bus);
  const reducedRef = useRef(reducedMotion);

  useEffect(() => {
    statusRef.current = status;
  }, [status]);
  useEffect(() => {
    busRef.current = bus;
  }, [bus]);
  useEffect(() => {
    reducedRef.current = reducedMotion;
  }, [reducedMotion]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    let rafId = 0;
    let t = 0;
    let smooth = 0;
    let last = performance.now();

    const render = (now) => {
      rafId = requestAnimationFrame(render);
      if (document.hidden) return;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const reduced = reducedRef.current;
      t += dt * (reduced ? 0.15 : 1);

      const st = statusRef.current;
      const palette = STATUS_COLORS[st] || STATUS_COLORS.idle;
      const live = busRef.current?.level || 0;
      const target =
        st === 'speaking' || st === 'listening'
          ? Math.max(st === 'speaking' ? 0.2 : 0.08, live)
          : st === 'thinking' || st === 'acting'
            ? 0.2
            : 0.04;
      smooth += (target - smooth) * 0.22;

      const cx = size / 2;
      const cy = size / 2;
      const rOuter = size * 0.43;
      const rMid = size * 0.31;
      const rCore = size * (0.145 + smooth * 0.045);

      ctx.clearRect(0, 0, size, size);

      const grad = ctx.createRadialGradient(cx, cy, rCore * 0.2, cx, cy, rOuter * 1.12);
      grad.addColorStop(0, palette.glow);
      grad.addColorStop(0.55, 'rgba(16, 18, 23, 0.14)');
      grad.addColorStop(1, 'rgba(7, 8, 11, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, rOuter * 1.12, 0, Math.PI * 2);
      ctx.fill();

      const speed = st === 'thinking' ? 1.8 : st === 'acting' ? 2.2 : st === 'listening' ? 1.1 : 0.35;
      const angle = t * speed;

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(angle);
      ctx.strokeStyle = palette.primary;
      ctx.lineWidth = Math.max(1.5, size * 0.016);
      ctx.globalAlpha = 0.78;
      for (let i = 0; i < 4; i += 1) {
        const start = i * (Math.PI / 2) + 0.18;
        ctx.beginPath();
        ctx.arc(0, 0, rOuter, start, start + Math.PI / 2 - 0.36);
        ctx.stroke();
      }
      ctx.restore();

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(angle * 0.4);
      ctx.strokeStyle = palette.primary;
      ctx.lineWidth = 1;
      ctx.globalAlpha = 0.4;
      for (let i = 0; i < 48; i += 1) {
        const a = (i / 48) * Math.PI * 2;
        const r2 = rOuter * (i % 4 === 0 ? 1.1 : 1.06);
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * rOuter * 1.02, Math.sin(a) * rOuter * 1.02);
        ctx.lineTo(Math.cos(a) * r2, Math.sin(a) * r2);
        ctx.stroke();
      }
      ctx.restore();

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(-angle * 1.35);
      ctx.strokeStyle = palette.secondary;
      ctx.lineWidth = Math.max(1.2, size * 0.012);
      ctx.globalAlpha = 0.65;
      ctx.setLineDash([4, 6]);
      ctx.beginPath();
      ctx.arc(0, 0, rMid, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      const spec = busRef.current?.spectrum;
      const barCount = size >= 110 ? 32 : 20;
      ctx.save();
      ctx.translate(cx, cy);
      for (let i = 0; i < barCount; i += 1) {
        const theta = (i / barCount) * Math.PI * 2 + t * 0.45;
        const band = spec ? spec[Math.floor((Math.min(i, barCount - 1 - i) / (barCount / 2)) * (spec.length - 1))] : 0;
        const harmonic = Math.max(band, 0.5 + 0.5 * Math.sin(i * 1.35 + t * 7.5) * smooth * 2);
        const amp = size * 0.02 + Math.min(1, harmonic) * smooth * size * 0.2;
        const r1 = rCore + size * 0.028;
        ctx.strokeStyle = i % 2 === 0 ? palette.primary : palette.secondary;
        ctx.globalAlpha = 0.38 + smooth * 0.55;
        ctx.lineWidth = Math.max(1.2, size * 0.013);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(Math.cos(theta) * r1, Math.sin(theta) * r1);
        ctx.lineTo(Math.cos(theta) * (r1 + amp), Math.sin(theta) * (r1 + amp));
        ctx.stroke();
      }
      ctx.restore();

      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, rCore, 0, Math.PI * 2);
      const coreGrad = ctx.createRadialGradient(cx, cy, 1, cx, cy, rCore);
      coreGrad.addColorStop(0, '#FFFFFF');
      coreGrad.addColorStop(0.42, palette.primary);
      coreGrad.addColorStop(1, 'rgba(16, 18, 23, 0.92)');
      ctx.fillStyle = coreGrad;
      ctx.globalAlpha = 0.94;
      ctx.fill();
      ctx.strokeStyle = palette.primary;
      ctx.lineWidth = 1.4;
      ctx.globalAlpha = 0.85;
      ctx.stroke();
      ctx.restore();
    };

    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, [size]);

  return (
    <div className={`mave-core-shell is-${status}`} style={{ width: size, height: size }} aria-hidden="true">
      <canvas ref={canvasRef} style={{ width: size, height: size, display: 'block' }} />
    </div>
  );
}
