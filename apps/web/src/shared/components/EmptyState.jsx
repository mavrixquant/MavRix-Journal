
import { Link } from 'react-router-dom';


const CSS = `
  .emptystate {
    --line: rgba(255,255,255,.10);
    --ink-1: #EEF0F5;
    --ink-2: #949CAB;
    --ink-3: #5B6474;

    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    text-align: center;
    font-family: var(--font-sans, 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif);
    color: var(--ink-1);
    -webkit-font-smoothing: antialiased;
    width: 100%;
    box-sizing: border-box;
  }

  /* ---------- Sizes ---------- */
  .emptystate--sm { padding: 32px 20px; }
  .emptystate--md { padding: 60px 24px; }
  .emptystate--lg { padding: 80px 32px; }

  /* ---------- Variants ---------- */
  .emptystate--default {
    border: 1px dashed var(--line);
    border-radius: 14px;
    background:
      linear-gradient(180deg, rgba(255,255,255,.022), rgba(255,255,255,.006));
  }
  .emptystate--bare {
    /* Nothing — parent card already provides chrome. */
  }

  /* ---------- Icon tile ---------- */
  .emptystate-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    background: linear-gradient(
      135deg,
      color-mix(in srgb, var(--accent) 14%, transparent),
      color-mix(in srgb, var(--accent) 4%, transparent)
    );
    border: 1px solid var(--accent-soft2);
    color: var(--accent);
    box-shadow: 0 0 30px -10px color-mix(in srgb, var(--accent) 55%, transparent);
  }
  .emptystate--sm .emptystate-icon {
    width: 44px; height: 44px; border-radius: 13px; margin-bottom: 12px;
  }
  .emptystate--md .emptystate-icon {
    width: 56px; height: 56px; border-radius: 16px; margin-bottom: 16px;
  }
  .emptystate--lg .emptystate-icon {
    width: 72px; height: 72px; border-radius: 20px; margin-bottom: 20px;
  }

  /* ---------- Eyebrow ---------- */
  .emptystate-eyebrow {
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(10px * var(--font-scale, 1));
    font-weight: 700;
    letter-spacing: .18em;
    text-transform: uppercase;
    color: var(--accent);
    opacity: .85;
    margin-bottom: 8px;
  }

  /* ---------- Title ---------- */
  .emptystate-title {
    margin: 0 0 6px;
    font-family: var(--font-display, 'Outfit', system-ui, sans-serif);
    font-weight: 700;
    color: var(--ink-1);
    letter-spacing: -.01em;
    line-height: 1.25;
  }
  .emptystate--sm .emptystate-title { font-size: calc(14px * var(--font-scale, 1)); }
  .emptystate--md .emptystate-title { font-size: calc(16px * var(--font-scale, 1)); }
  .emptystate--lg .emptystate-title { font-size: calc(18px * var(--font-scale, 1)); }

  /* ---------- Description ---------- */
  .emptystate-desc {
    margin: 0 auto;
    max-width: 420px;
    color: var(--ink-2);
    line-height: 1.65;
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    letter-spacing: .01em;
  }
  .emptystate--sm .emptystate-desc { font-size: calc(11.5px * var(--font-scale, 1)); max-width: 340px; }
  .emptystate--md .emptystate-desc { font-size: calc(12.5px * var(--font-scale, 1)); }
  .emptystate--lg .emptystate-desc { font-size: calc(13.5px * var(--font-scale, 1)); max-width: 480px; }

  /* ---------- Actions ---------- */
  .emptystate-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    justify-content: center;
    margin-top: 22px;
  }
  .emptystate--sm .emptystate-actions {
    margin-top: 14px;
    gap: 8px;
  }

  .emptystate-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 7px;
    padding: 9px 18px;
    border-radius: 10px;
    border: 1px solid rgba(255,255,255,.1);
    background: rgba(255,255,255,.03);
    color: var(--ink-2);
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(11.5px * var(--font-scale, 1));
    font-weight: 600;
    letter-spacing: .02em;
    cursor: pointer;
    text-decoration: none;
    white-space: nowrap;
    transition: all .22s var(--ease-out, cubic-bezier(0.16, 1, 0.3, 1));
  }
  .emptystate--sm .emptystate-btn {
    padding: 7px 14px;
    font-size: calc(11px * var(--font-scale, 1));
  }

  .emptystate-btn:hover:not(:disabled) {
    color: var(--ink-1);
    background: rgba(255,255,255,.06);
    border-color: rgba(255,255,255,.2);
    transform: translateY(-1px);
  }
  .emptystate-btn:active:not(:disabled) {
    transform: translateY(0) scale(.98);
  }
  .emptystate-btn:disabled {
    opacity: .5;
    cursor: not-allowed;
    transform: none;
  }
  .emptystate-btn svg { flex-shrink: 0; }

  .emptystate-btn--primary {
    background: linear-gradient(135deg, var(--accent), var(--accent-2));
    border-color: transparent;
    color: #060709;
    font-weight: 700;
    box-shadow:
      0 10px 30px -8px color-mix(in srgb, var(--accent) 55%, transparent),
      inset 0 1px 0 rgba(255,255,255,.4);
  }
  .emptystate-btn--primary:hover:not(:disabled) {
    color: #060709;
    background: linear-gradient(135deg, var(--accent), var(--accent-2));
    border-color: transparent;
    box-shadow:
      0 16px 42px -10px color-mix(in srgb, var(--accent) 70%, transparent),
      inset 0 1px 0 rgba(255,255,255,.5);
  }

  .emptystate-btn--ghost {
    background: transparent;
    border-color: rgba(255,255,255,.1);
  }

  .emptystate-btn--danger {
    color: #F45866;
    border-color: rgba(244,88,102,.3);
    background: rgba(244,88,102,.05);
  }
  .emptystate-btn--danger:hover:not(:disabled) {
    color: #FDA4AF;
    background: rgba(244,88,102,.12);
    border-color: rgba(244,88,102,.55);
  }

  :root[data-density="compact"] .emptystate--sm { padding: 22px 14px; }
  :root[data-density="compact"] .emptystate--md { padding: 42px 18px; }
  :root[data-density="compact"] .emptystate--lg { padding: 56px 24px; }
  :root[data-density="compact"] .emptystate-actions { margin-top: 16px; gap: 8px; }
  :root[data-density="compact"] .emptystate-btn { padding: 7px 14px; border-radius: 8px; }
  :root[data-density="compact"] .emptystate--sm .emptystate-btn { padding: 5px 11px; }

  :root[data-motion="reduced"] .emptystate-btn { transition: none !important; }
  @media (prefers-reduced-motion: reduce) {
    :root:not([data-reduce-motion="off"]) .emptystate-btn { transition: none !important; }
  }
`;


const ICON_SIZE = { sm: 18, md: 22, lg: 28 };

export function EmptyState({
  icon: Icon,
  eyebrow,
  title,
  description,
  actions = [],
  size = 'md',
  variant = 'default',
  className = '',
  ...rest
}) {
  const classes = [
    'emptystate',
    `emptystate--${size}`,
    `emptystate--${variant}`,
    className,
  ].filter(Boolean).join(' ');

  const iconSize = ICON_SIZE[size] || ICON_SIZE.md;

  return (
    <>
      <style>{CSS}</style>
      <div
        className={classes}
        role="status"
        data-testid="empty-state"
        {...rest}
      >
        {Icon && (
          <span className="emptystate-icon" aria-hidden>
            <Icon size={iconSize} />
          </span>
        )}

        {eyebrow && (
          <span className="emptystate-eyebrow">{eyebrow}</span>
        )}

        {title && (
          <h3 className="emptystate-title">{title}</h3>
        )}

        {description && (
          <p className="emptystate-desc">{description}</p>
        )}

        {actions.length > 0 && (
          <div className="emptystate-actions">
            {actions.map((action, i) => {
              const variantCls = action.variant
                ? ` emptystate-btn--${action.variant}`
                : '';
              const cls = `emptystate-btn${variantCls}`;

              const inner = (
                <>
                  {action.icon && <action.icon size={12} />}
                  <span>{action.label}</span>
                </>
              );

              if (action.to) {
                return (
                  <Link key={i} to={action.to} className={cls}>
                    {inner}
                  </Link>
                );
              }

              return (
                <button
                  key={i}
                  type="button"
                  className={cls}
                  onClick={action.onClick}
                  disabled={action.disabled}
                >
                  {inner}
                </button>
              );
            })}
          </div>
        )}
      </div>
    </>
  );
}

export default EmptyState;