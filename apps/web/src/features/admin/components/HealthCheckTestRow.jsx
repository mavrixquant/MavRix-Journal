
import { useState } from 'react';
import { ChevronDown, Loader2 } from 'lucide-react';

const CSS = `
  .hct-row {
    border-bottom: 1px solid rgba(255,255,255,.04);
  }
  .hct-row:last-child { border-bottom: none; }

  .hct-toggle {
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
    padding: 8px 14px;
    background: transparent;
    border: none;
    cursor: pointer;
    text-align: left;
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(12px * var(--font-scale, 1));
    color: #EEF0F5;
    outline: none;
    transition: background-color .15s ease;
  }
  .hct-toggle:hover:not(:disabled) {
    background: rgba(255,255,255,.02);
  }
  .hct-toggle:disabled { cursor: default; }
  .hct-toggle:focus-visible {
    background: color-mix(in srgb, var(--accent) 6%, transparent);
  }

  .hct-chevron {
    flex-shrink: 0;
    color: #5B6474;
    transition: transform .2s ease, color .2s ease;
  }
  .hct-row.is-open .hct-chevron {
    transform: rotate(180deg);
    color: var(--accent);
  }
  .hct-chevron.is-hidden { visibility: hidden; }

  .hct-dot {
    flex-shrink: 0;
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: #232834;
    transition: background-color .2s ease;
  }
  .hct-row.is-pass .hct-dot {
    background: #18D49E;
    box-shadow: 0 0 8px rgba(24,212,158,.45);
  }
  .hct-row.is-fail .hct-dot {
    background: #F45866;
    box-shadow: 0 0 8px rgba(244,88,102,.5);
  }
  .hct-row.is-skip .hct-dot {
    background: #949CAB;
    opacity: .55;
  }
  .hct-row.is-running .hct-dot {
    background: var(--accent);
    box-shadow: 0 0 10px color-mix(in srgb, var(--accent) 70%, transparent);
  }
  .hct-row.is-pending .hct-dot {
    background: #5B6474;
    opacity: .4;
  }

  .hct-name {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: #EEF0F5;
  }
  .hct-row.is-fail .hct-name { color: #FF8A95; }
  .hct-row.is-skip .hct-name { color: #949CAB; }

  .hct-spinner {
    flex-shrink: 0;
    color: var(--accent);
    animation: hctSpin .8s linear infinite;
  }
  @keyframes hctSpin { to { transform: rotate(360deg); } }

  .hct-dur {
    flex-shrink: 0;
    font-size: calc(10.5px * var(--font-scale, 1));
    color: #5B6474;
    letter-spacing: .02em;
    font-variant-numeric: tabular-nums;
  }
  .hct-row.is-pass .hct-dur { color: #18D49E; opacity: .8; }
  .hct-row.is-fail .hct-dur { color: #F45866; opacity: .9; }

  .hct-details {
    padding: 8px 14px 12px 42px;
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(11px * var(--font-scale, 1));
    line-height: 1.6;
    color: #949CAB;
  }
  .hct-error {
    padding: 8px 10px;
    border-radius: 8px;
    background: rgba(244,88,102,.06);
    border: 1px solid rgba(244,88,102,.22);
    color: #FF8A95;
    word-break: break-word;
    white-space: pre-wrap;
  }
  .hct-reason {
    color: #949CAB;
    font-style: italic;
  }
  .hct-notes {
    color: #949CAB;
    margin-top: 6px;
  }
  .hct-notes::before {
    content: 'Note: ';
    color: #5B6474;
    font-weight: 700;
  }
  .hct-meta {
    display: flex;
    gap: 10px;
    margin-top: 6px;
    color: #5B6474;
    font-size: calc(10px * var(--font-scale, 1));
    letter-spacing: .04em;
    text-transform: uppercase;
  }

  :root[data-density="compact"] .hct-toggle { padding: 6px 12px; gap: 8px; }
  :root[data-density="compact"] .hct-details { padding: 6px 12px 9px 36px; }

  :root[data-motion="reduced"] .hct-chevron,
  :root[data-motion="reduced"] .hct-toggle,
  :root[data-motion="reduced"] .hct-dot { transition: none !important; }
  :root[data-motion="reduced"] .hct-spinner { animation: none !important; }

  @media (prefers-reduced-motion: reduce) {
    :root:not([data-reduce-motion="off"]) .hct-chevron,
    :root:not([data-reduce-motion="off"]) .hct-toggle,
    :root:not([data-reduce-motion="off"]) .hct-dot { transition: none !important; }
    :root:not([data-reduce-motion="off"]) .hct-spinner { animation: none !important; }
  }
`;

export default function HealthCheckTestRow({ test }) {
  const [open, setOpen] = useState(false);

  const hasDetails = !!(test.error || test.reason || test.notes);
  const isRunning = test.status === 'running';
  const rowClass = [
    'hct-row',
    `is-${test.status || 'pending'}`,
    open ? 'is-open' : '',
  ].filter(Boolean).join(' ');

  const handleToggle = () => {
    if (hasDetails) setOpen((v) => !v);
  };

  return (
    <>
      <style>{CSS}</style>
      <div className={rowClass}>
        <button
          type="button"
          className="hct-toggle"
          onClick={handleToggle}
          disabled={!hasDetails}
          aria-expanded={open}
        >
          <ChevronDown
            size={11}
            className={`hct-chevron${hasDetails ? '' : ' is-hidden'}`}
          />
          <span className="hct-dot" aria-hidden />
          <span className="hct-name" title={test.name}>
            {test.name}
          </span>
          {isRunning && <Loader2 size={11} className="hct-spinner" />}
          {!isRunning && test.durationMs > 0 && (
            <span className="hct-dur">{test.durationMs}ms</span>
          )}
        </button>

        {open && hasDetails && (
          <div className="hct-details">
            {test.error && <div className="hct-error">{test.error}</div>}
            {test.reason && (
              <div className="hct-reason">Skipped — {test.reason}</div>
            )}
            {test.notes && <div className="hct-notes">{test.notes}</div>}
            {(test.status_code || test.id) && (
              <div className="hct-meta">
                {test.id && <span>{test.id}</span>}
                {test.status_code && <span>HTTP {test.status_code}</span>}
              </div>
            )}
          </div>
        )}
      </div>
    </>
  );
}