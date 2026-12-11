
import { FaTools } from 'react-icons/fa';

const CSS = `
  .cs-root {
    --line: rgba(255,255,255,.085);
    --line-soft: rgba(255,255,255,.05);
    --ink-1: #EEF0F5;
    --ink-2: #949CAB;
    --ink-3: #5B6474;

    min-height: calc(100vh - 120px);
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 32px 16px;
    font-family: var(--font-sans, 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif);
    color: var(--ink-1);
    -webkit-font-smoothing: antialiased;
  }
  .cs-card {
    position: relative;
    max-width: 520px;
    width: 100%;
    padding: 56px 40px 48px;
    border-radius: 26px;
    background:
      radial-gradient(400px 220px at 50% 0%, color-mix(in srgb, var(--accent) 12%, transparent), transparent 70%),
      linear-gradient(180deg, rgba(255,255,255,.045), rgba(255,255,255,.012));
    border: 1px solid rgba(255,255,255,.1);
    box-shadow:
      0 40px 90px -50px color-mix(in srgb, var(--accent) 50%, transparent),
      inset 0 1px 0 rgba(255,255,255,.04);
    display: flex;
    flex-direction: column;
    align-items: center;
    text-align: center;
    overflow: hidden;
  }
  .cs-card::before {
    content: '';
    position: absolute;
    left: 0; right: 0; top: 0; height: 2px;
    background: linear-gradient(90deg, transparent, var(--accent), var(--accent-2), var(--accent), transparent);
    background-size: 200% 100%;
    animation: csGrad 4s linear infinite;
    pointer-events: none;
  }
  .cs-icon {
    width: 64px;
    height: 64px;
    border-radius: 18px;
    background: linear-gradient(135deg, color-mix(in srgb, var(--accent) 18%, transparent), color-mix(in srgb, var(--accent) 5%, transparent));
    border: 1px solid var(--accent-soft2);
    color: var(--accent);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    font-size: calc(24px * var(--font-scale, 1));
    margin-bottom: 22px;
    box-shadow: 0 0 40px -8px color-mix(in srgb, var(--accent) 50%, transparent);
  }
  .cs-eyebrow {
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(10px * var(--font-scale, 1));
    font-weight: 700;
    letter-spacing: .18em;
    text-transform: uppercase;
    color: var(--accent);
    margin-bottom: 10px;
    opacity: .9;
  }
  .cs-title {
    margin: 0 0 10px;
    font-family: var(--font-display, 'Outfit', system-ui, sans-serif);
    font-size: calc(22px * var(--font-scale, 1));
    font-weight: 700;
    letter-spacing: -.02em;
    color: var(--ink-1);
    line-height: 1.2;
  }
  .cs-desc {
    margin: 0;
    font-size: calc(13.5px * var(--font-scale, 1));
    line-height: 1.7;
    color: rgba(255,255,255,.64);
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    letter-spacing: .01em;
    max-width: 400px;
  }
  .cs-note {
    margin-top: 22px;
    padding: 7px 14px;
    border-radius: 6px;
    background: rgba(255,255,255,.03);
    border: 1px solid var(--line-soft);
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(10.5px * var(--font-scale, 1));
    font-weight: 600;
    letter-spacing: .08em;
    text-transform: uppercase;
    color: var(--ink-3);
  }
  :root[data-density="compact"] .cs-root { padding: 20px 12px; }
  :root[data-density="compact"] .cs-card { padding: 38px 28px 34px; border-radius: 20px; }
  :root[data-density="compact"] .cs-icon { width: 52px; height: 52px; margin-bottom: 16px; border-radius: 14px; }
  :root[data-density="compact"] .cs-note { margin-top: 16px; padding: 5px 11px; }

  @keyframes csGrad {
    0%   { background-position: 0% 50%; }
    100% { background-position: 200% 50%; }
  }
  :root[data-motion="reduced"] .cs-card::before { animation: none !important; }
  @media (prefers-reduced-motion: reduce) {
    :root:not([data-reduce-motion="off"]) .cs-card::before { animation: none !important; }
  }
`;

export default function ComingSoon({
  eyebrow = 'Coming soon',
  title,
  description,
  icon: Icon = FaTools,
  note = 'Under construction',
}) {
  return (
    <>
      <style>{CSS}</style>
      <div className="cs-root">
        <div className="cs-card">
          <div className="cs-icon">
            <Icon />
          </div>
          <span className="cs-eyebrow">{eyebrow}</span>
          <h2 className="cs-title">{title}</h2>
          {description && <p className="cs-desc">{description}</p>}
          {note && <div className="cs-note">{note}</div>}
        </div>
      </div>
    </>
  );
}