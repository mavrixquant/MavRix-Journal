export default function RoleBadge({ role }) {
  const cls =
    role === 'superadmin' ? 'rb-super'
    : role === 'admin'    ? 'rb-admin'
    : 'rb-user';

  return (
    <>
      <style>{CSS}</style>
      <span className={`rb ${cls}`}>{role || 'user'}</span>
    </>
  );
}

const CSS = `
  .rb {
    display: inline-flex;
    align-items: center;
    padding: 2px 8px;
    border-radius: 5px;
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(9.5px * var(--font-scale, 1));
    font-weight: 700;
    letter-spacing: .08em;
    text-transform: uppercase;
    border: 1px solid;
    white-space: nowrap;
  }
  .rb-super {
    color: var(--accent);
    background: color-mix(in srgb, var(--accent) 10%, transparent);
    border-color: color-mix(in srgb, var(--accent) 35%, transparent);
  }
  .rb-admin {
    color: #4DA6FF;
    background: rgba(77,166,255,.10);
    border-color: rgba(77,166,255,.30);
  }
  .rb-user {
    color: #949CAB;
    background: rgba(255,255,255,.03);
    border-color: rgba(255,255,255,.10);
  }
`;