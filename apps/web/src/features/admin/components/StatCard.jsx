
export default function StatCard({ label, value, sub, accent = 'plain', icon: Icon }) {
  const iconCls = `sc-icon sc-icon-${accent}`;
  return (
    <div className="sc-card">
      <div className="sc-row">
        {Icon && (
          <span className={iconCls}>
            <Icon size={16} />
          </span>
        )}
        <div className="sc-text">
          <div className="sc-label">{label}</div>
          <div className={`sc-value sc-value-${accent}`}>{value}</div>
          {sub && <div className="sc-sub">{sub}</div>}
        </div>
      </div>
    </div>
  );
}

if (typeof document !== 'undefined') {
  const ID = 'admin-stat-card-styles';
  if (!document.getElementById(ID)) {
    const s = document.createElement('style');
    s.id = ID;
    s.textContent = `
      .sc-card {
        position: relative;
        padding: 16px 18px;
        border-radius: 14px;
        background: linear-gradient(180deg, rgba(16,18,23,.86), rgba(11,13,18,.78));
        border: 1px solid rgba(255,255,255,.08);
        box-shadow: 0 20px 50px -30px rgba(0,0,0,.9), inset 0 1px 0 rgba(255,255,255,.06);
        transition: border-color .25s cubic-bezier(0.16, 1, 0.3, 1), transform .25s cubic-bezier(0.16, 1, 0.3, 1);
      }
      .sc-card:hover {
        border-color: color-mix(in srgb, var(--accent) 28%, transparent);
        transform: translateY(-1px);
      }
      .sc-row { display: flex; align-items: center; gap: 14px; }
      .sc-icon {
        flex-shrink: 0;
        width: 42px; height: 42px;
        border-radius: 12px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        background: rgba(255,255,255,.04);
        border: 1px solid rgba(255,255,255,.08);
        color: #949CAB;
      }
      .sc-icon-amber { color: var(--accent); background: color-mix(in srgb, var(--accent) 10%, transparent); border-color: color-mix(in srgb, var(--accent) 28%, transparent); }
      .sc-icon-win   { color: #18D49E; background: rgba(24,212,158,.10); border-color: rgba(24,212,158,.28); }
      .sc-icon-loss  { color: #F45866; background: rgba(244,88,102,.10); border-color: rgba(244,88,102,.28); }
      .sc-text { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
      .sc-label {
        font-family: 'JetBrains Mono', ui-monospace, monospace;
        font-size: calc(9.5px * var(--font-scale, 1)); font-weight: 700; letter-spacing: .14em;
        text-transform: uppercase; color: #5B6474;
      }
      .sc-value {
        font-family: 'JetBrains Mono', ui-monospace, monospace;
        font-variant-numeric: tabular-nums;
        font-size: calc(20px * var(--font-scale, 1)); font-weight: 700; letter-spacing: -.01em;
        color: #EEF0F5; line-height: 1.15;
      }
      .sc-value-amber { color: var(--accent); }
      .sc-value-win   { color: #18D49E; }
      .sc-value-loss  { color: #F45866; }
      .sc-sub {
        font-family: 'JetBrains Mono', ui-monospace, monospace;
        font-size: calc(10px * var(--font-scale, 1)); color: #5B6474;
      }
      :root[data-density="compact"] .sc-card { padding: 12px 14px; }
      :root[data-density="compact"] .sc-row { gap: 10px; }
      :root[data-density="compact"] .sc-icon { width: 34px; height: 34px; border-radius: 10px; }
      :root[data-motion="reduced"] .sc-card { transition: none !important; transform: none !important; }
      @media (prefers-reduced-motion: reduce) {
        :root:not([data-reduce-motion="off"]) .sc-card { transition: none !important; transform: none !important; }
      }
    `;
    document.head.appendChild(s);
  }
}