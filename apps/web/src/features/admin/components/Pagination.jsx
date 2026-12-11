import { ChevronLeft, ChevronRight } from 'lucide-react';

export default function Pagination({ page, pages, total, onChange }) {
  if (!pages || pages <= 1) return null;

  const prevDisabled = page <= 1;
  const nextDisabled = page >= pages;

  return (
    <>
      <style>{CSS}</style>
      <div className="pg-root">
        <span className="pg-info">
          Page <strong>{page}</strong> of <strong>{pages}</strong>
          <span className="pg-total"> · {total} total</span>
        </span>
        <div className="pg-btns">
          <button
            type="button"
            className="pg-btn"
            disabled={prevDisabled}
            onClick={() => onChange(page - 1)}
          >
            <ChevronLeft size={13} /> Prev
          </button>
          <button
            type="button"
            className="pg-btn"
            disabled={nextDisabled}
            onClick={() => onChange(page + 1)}
          >
            Next <ChevronRight size={13} />
          </button>
        </div>
      </div>
    </>
  );
}

const CSS = `
  .pg-root {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 14px 4px 0;
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-variant-numeric: tabular-nums;
    font-size: calc(11.5px * var(--font-scale, 1));
    color: #949CAB;
  }
  .pg-info strong { color: #EEF0F5; font-weight: 700; }
  .pg-total { color: #5B6474; }
  .pg-btns { display: inline-flex; gap: 6px; }
  .pg-btn {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 6px 12px;
    border-radius: 8px;
    border: 1px solid rgba(255,255,255,.1);
    background: rgba(255,255,255,.03);
    color: #949CAB;
    font-family: inherit;
    font-size: calc(11.5px * var(--font-scale, 1));
    font-weight: 600;
    cursor: pointer;
    transition: all .18s;
  }
  .pg-btn:hover:not(:disabled) {
    color: var(--accent);
    border-color: color-mix(in srgb, var(--accent) 35%, transparent);
    background: color-mix(in srgb, var(--accent) 6%, transparent);
  }
  .pg-btn:disabled { opacity: .35; cursor: not-allowed; }
  :root[data-density="compact"] .pg-root { padding: 10px 4px 0; gap: 8px; }
  :root[data-density="compact"] .pg-btn { padding: 4px 10px; }
  :root[data-motion="reduced"] .pg-btn { transition: none !important; }
  @media (prefers-reduced-motion: reduce) {
    :root:not([data-reduce-motion="off"]) .pg-btn { transition: none !important; }
  }
`;