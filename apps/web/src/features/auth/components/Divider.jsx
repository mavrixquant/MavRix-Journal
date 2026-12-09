export function Divider() {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 12,
        margin: '22px 0',
      }}
    >
      <span style={{ flex: 1, height: 1, background: 'rgba(255,255,255,.06)' }} />
      <span
        style={{
          color: '#596173',
          fontSize: 10,
          fontFamily: "var(--font-mono, 'JetBrains Mono', ui-monospace, monospace)",
          letterSpacing: '.18em',
          fontWeight: 700,
        }}
      >
        OR
      </span>
      <span style={{ flex: 1, height: 1, background: 'rgba(255,255,255,.06)' }} />
    </div>
  );
}

export default Divider;