const S = {
  base: {
    position: 'relative',
    width: '100%',
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    padding: 13.5,
    borderRadius: 10,
    border: 'none',
    fontFamily: "var(--font-mono, 'JetBrains Mono', ui-monospace, monospace)",
    fontSize: 13,
    fontWeight: 700,
    letterSpacing: '.02em',
    cursor: 'pointer',
    overflow: 'hidden',
    transition:
      'transform .2s cubic-bezier(0.16, 1, 0.3, 1), box-shadow .22s ease, background-color .18s ease, border-color .18s ease',
  },
  primary: {
    background: 'linear-gradient(135deg, var(--accent), var(--accent-2))',
    color: '#090A0D',
    boxShadow:
      '0 10px 30px -8px color-mix(in srgb, var(--accent) 55%, transparent), inset 0 1px 0 rgba(255,255,255,.45)',
  },
  ghost: {
    background: 'rgba(255,255,255,.035)',
    border: '1px solid rgba(255,255,255,.12)',
    color: '#F2F4F8',
    backdropFilter: 'blur(8px)',
  },
  danger: {
    background: 'transparent',
    border: '1px solid transparent',
    color: '#596173',
    fontSize: 11.5,
    padding: 10,
  },
  spinner: {
    width: 16,
    height: 16,
    border: '2px solid rgba(9,10,13,.25)',
    borderTopColor: '#090A0D',
    borderRadius: '50%',
    animation: 'authSpin .8s linear infinite',
  },
  spinnerGhost: {
    width: 16,
    height: 16,
    border: '2px solid rgba(255,255,255,.2)',
    borderTopColor: '#F2F4F8',
    borderRadius: '50%',
    animation: 'authSpin .8s linear infinite',
  },
};

const CSS = `
  @keyframes authSpin { to { transform: rotate(360deg); } }
  @keyframes authShine {
    0%,100% { transform: translateX(-130%) skewX(-18deg); }
    55%     { transform: translateX(230%) skewX(-18deg); }
  }
  .auth-btn-primary::after {
    content: '';
    position: absolute;
    inset: 0;
    pointer-events: none;
    background: linear-gradient(105deg, transparent 32%, rgba(255,255,255,.28) 50%, transparent 68%);
    animation: authShine 4.2s ease-in-out infinite;
  }
  .auth-btn-primary:hover:not(:disabled) {
    transform: translateY(-1px);
    box-shadow: 0 14px 36px -8px color-mix(in srgb, var(--accent) 68%, transparent), inset 0 1px 0 rgba(255,255,255,.55);
  }
  .auth-btn-primary:disabled { opacity: .65; cursor: not-allowed; }
  .auth-btn-primary:disabled::after { display: none; }

  .auth-btn-ghost:hover:not(:disabled) {
    background: rgba(255,255,255,.07);
    border-color: rgba(255,255,255,.22);
    transform: translateY(-1px);
  }
  .auth-btn-ghost:disabled { opacity: .55; cursor: not-allowed; }

  .auth-btn-danger:hover:not(:disabled) {
    color: #FB7185;
    background: rgba(244,88,102,.08);
    border-color: rgba(244,88,102,.28);
  }
`;

export default function AuthButton({
  variant = 'primary',
  loading = false,
  children,
  className = '',
  ...rest
}) {
  const variantStyle =
    variant === 'ghost' ? S.ghost : variant === 'danger' ? S.danger : S.primary;

  return (
    <>
      <style>{CSS}</style>
      <button
        {...rest}
        disabled={loading || rest.disabled}
        style={{ ...S.base, ...variantStyle }}
        className={`auth-btn auth-btn-${variant} ${className}`}
      >
        {loading ? (
          <span style={variant === 'ghost' ? S.spinnerGhost : S.spinner} />
        ) : (
          children
        )}
      </button>
    </>
  );
}