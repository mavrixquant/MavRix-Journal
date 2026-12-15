import { useEffect, useRef } from 'react';

const STATUS_COLORS = {
  idle: { primary: '#E4B45A', secondary: '#4DA6FF', glow: 'rgba(228,180,90,0.28)' },
  listening: { primary: '#2ED8E6', secondary: '#18D49E', glow: 'rgba(46,216,230,0.38)' },
  thinking: { primary: '#B388FF', secondary: '#4DA6FF', glow: 'rgba(179,136,255,0.36)' },
  acting: { primary: '#18D49E', secondary: '#E4B45A', glow: 'rgba(24,212,158,0.34)' },
  speaking: { primary: '#E4B45A', secondary: '#2ED8E6', glow: 'rgba(228,180,90,0.42)' },
  error: { primary: '#F45866', secondary: '#FB7185', glow: 'rgba(244,88,102,0.35)' },
};

export default function MaveCoreVisualizer({
  status = 'idle',
  audioLevel = 0,
  size = 132,
  reducedMotion = false,
}) {
  const canvasRef = useRef(null);
  const statusRef = useRef(status);
  const levelRef = useRef(audioLevel);

  useEffect(() => {
    statusRef.current = status;
  }, [status]);

  useEffect(() => {
    levelRef.current = audioLevel;
  }, [audioLevel]);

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
    let smoothLevel = 0;

    const render = () => {
      const curStatus = statusRef.current;
      const palette = STATUS_COLORS[curStatus] || STATUS_COLORS.idle;
      const targetLevel =
        curStatus === 'speaking'
          ? 0.25 + 0.38 * Math.abs(Math.sin(t * 6.4) * Math.cos(t * 2.9))
          : curStatus === 'listening'
            ? Math.max(0.08, levelRef.current)
            : curStatus === 'thinking' || curStatus === 'acting'
              ? 0.2
              : 0.04;

      smoothLevel += (targetLevel - smoothLevel) * 0.22;

      const cx = size / 2;
      const cy = size / 2;
      const rOuter = size * 0.43;
      const rMid = size * 0.31;
      const rCore = size * (0.145 + smoothLevel * 0.045);

      ctx.clearRect(0, 0, size, size);

      // Ambient core glow
      const grad = ctx.createRadialGradient(cx, cy, rCore * 0.2, cx, cy, rOuter * 1.12);
      grad.addColorStop(0, palette.glow);
      grad.addColorStop(0.55, 'rgba(16, 18, 23, 0.14)');
      grad.addColorStop(1, 'rgba(7, 8, 11, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, rOuter * 1.12, 0, Math.PI * 2);
      ctx.fill();

      // Segmented outer HUD ring
      const speedOuter =
        curStatus === 'thinking'
          ? 1.8
          : curStatus === 'acting'
            ? 2.2
            : curStatus === 'listening'
              ? 1.1
              : 0.35;
      const angleBase = reducedMotion ? 0 : t * speedOuter;

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(angleBase);
      ctx.strokeStyle = palette.primary;
      ctx.lineWidth = Math.max(1.5, size * 0.016);
      ctx.globalAlpha = 0.78;
      for (let i = 0; i < 4; i++) {
        const start = i * (Math.PI / 2) + 0.18;
        const end = start + Math.PI / 2 - 0.36;
        ctx.beginPath();
        ctx.arc(0, 0, rOuter, start, end);
        ctx.stroke();
      }
      ctx.restore();

      // Counter-rotating dashed calibration ring
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(reducedMotion ? 0 : -angleBase * 1.35);
      ctx.strokeStyle = palette.secondary;
      ctx.lineWidth = Math.max(1.2, size * 0.012);
      ctx.globalAlpha = 0.65;
      ctx.setLineDash([4, 6]);
      ctx.beginPath();
      ctx.arc(0, 0, rMid, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      // Harmonic voice waveform bars radiating around core
      const barCount = size >= 110 ? 32 : 20;
      ctx.save();
      ctx.translate(cx, cy);
      for (let i = 0; i < barCount; i++) {
        const theta = (i / barCount) * Math.PI * 2 + (reducedMotion ? 0 : t * 0.45);
        const harmonic = reducedMotion
          ? 0.25
          : 0.5 + 0.5 * Math.sin(i * 1.35 + t * 7.5);
        const amp =
          size * 0.02 +
          smoothLevel * size * 0.11 * harmonic;
        const r1 = rCore + size * 0.028;
        const r2 = r1 + amp;

        ctx.strokeStyle = i % 2 === 0 ? palette.primary : palette.secondary;
        ctx.globalAlpha = 0.38 + smoothLevel * 0.55;
        ctx.lineWidth = Math.max(1.2, size * 0.013);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(Math.cos(theta) * r1, Math.sin(theta) * r1);
        ctx.lineTo(Math.cos(theta) * r2, Math.sin(theta) * r2);
        ctx.stroke();
      }
      ctx.restore();

      // Inner Arc Nucleus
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

      if (!reducedMotion) {
        t += 0.016;
        rafId = requestAnimationFrame(render);
      }
    };

    render();
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [size, reducedMotion, status]);

  return (
    <div
      className={`mave-core-shell is-${status}`}
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <canvas
        ref={canvasRef}
        style={{ width: size, height: size, display: 'block' }}
      />
    </div>
  );
}
