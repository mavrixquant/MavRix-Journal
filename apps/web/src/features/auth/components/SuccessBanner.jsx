export function SuccessBanner({ message }) {
  return (
    <div
      role="status"
      style={{
        background: 'rgba(24,212,158,.08)',
        border: '1px solid rgba(24,212,158,.28)',
        color: '#6EE7B7',
        padding: '11px 13px',
        borderRadius: 10,
        fontSize: 12,
        fontFamily: "var(--font-mono, 'JetBrains Mono', ui-monospace, monospace)",
        lineHeight: 1.55,
        marginBottom: 18,
      }}
    >
      {message}
    </div>
  );
}

export default SuccessBanner;