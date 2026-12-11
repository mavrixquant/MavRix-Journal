import navLogo from '@/assets/navLOGO.png';

const CSS = `
  .boot-loader {
    position: fixed;
    inset: 0;
    z-index: 5000;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 22px;
    background:
      radial-gradient(900px 520px at 15% -5%, color-mix(in srgb, var(--accent) 8%, transparent), transparent 60%),
      linear-gradient(180deg, #060709 0%, #0A0B0E 55%, #060709 100%);
    font-family: var(--font-sans);
    color: #F2F4F8;
    -webkit-font-smoothing: antialiased;
  }

  .boot-loader::before {
    content: '';
    position: absolute;
    inset: 0;
    pointer-events: none;
    background-image:
      linear-gradient(rgba(255,255,255,.025) 1px, transparent 1px),
      linear-gradient(90deg, rgba(255,255,255,.025) 1px, transparent 1px);
    background-size: 72px 72px;
    -webkit-mask-image: radial-gradient(ellipse 70% 55% at 50% 50%, black 20%, transparent 75%);
    mask-image: radial-gradient(ellipse 70% 55% at 50% 50%, black 20%, transparent 75%);
  }

  .boot-logo {
    position: relative;
    height: 42px;
    width: auto;
    display: block;
    filter: drop-shadow(0 4px 20px color-mix(in srgb, var(--accent) 36%, transparent));
    animation: bootIn .45s cubic-bezier(0.16, 1, 0.3, 1);
  }

  .boot-bar {
    position: relative;
    width: 128px;
    height: 2px;
    border-radius: 4px;
    overflow: hidden;
    background: rgba(255,255,255,.06);
  }
  .boot-bar::after {
    content: '';
    position: absolute;
    inset: 0;
    border-radius: inherit;
    background-image: linear-gradient(90deg,
      transparent,
      var(--accent),
      var(--accent-2),
      var(--accent),
      transparent);
    background-size: 200% 100%;
    background-position: 0% 50%;
    animation: bootSlide 1.35s linear infinite;
  }

  .boot-label {
    position: relative;
    font-family: var(--font-mono);
    font-size: calc(10px * var(--font-scale, 1));
    font-weight: 700;
    letter-spacing: .22em;
    text-transform: uppercase;
    color: #9098A9;
  }

  @keyframes bootIn {
    from { opacity: 0; transform: translateY(8px) scale(.97); }
    to   { opacity: 1; transform: none; }
  }
  @keyframes bootSlide {
    0%   { background-position: 0% 50%; }
    100% { background-position: 200% 50%; }
  }

  :root[data-motion="reduced"] .boot-logo { animation: none; }
  :root[data-motion="reduced"] .boot-bar::after { animation-duration: 3s; }

  @media (prefers-reduced-motion: reduce) {
    :root:not([data-reduce-motion="off"]) .boot-logo { animation: none; }
    :root:not([data-reduce-motion="off"]) .boot-bar::after { animation-duration: 3s; }
  }
`;

export function BootLoader({ label = 'Loading' }) {
  return (
    <div className="boot-loader" role="status" aria-live="polite">
      <style>{CSS}</style>
      <img src={navLogo} alt="" className="boot-logo" />
      <div className="boot-bar" aria-hidden />
      <span className="boot-label">{label}</span>
    </div>
  );
}

export default BootLoader;