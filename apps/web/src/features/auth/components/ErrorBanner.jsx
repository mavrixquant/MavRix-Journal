export function ErrorBanner({ message }) {
  return (
    <div
      role="alert"
      style={{
        background: 'rgba(244,88,102,.08)',
        border: '1px solid rgba(244,88,102,.28)',
        color: '#FDA4AF',
        padding: '11px 13px',
        borderRadius: 10,
        fontSize: 12,
        fontFamily: "var(--font-mono, 'JetBrains Mono', ui-monospace, monospace)",
        lineHeight: 1.55,
        marginBottom: 18,
        display: 'flex',
        alignItems: 'center',
        gap: 8,
      }}
    >
      <span style={{ flexShrink: 0 }}>⚠</span>
      <span>{message}</span>
    </div>
  );
}

export default ErrorBanner;