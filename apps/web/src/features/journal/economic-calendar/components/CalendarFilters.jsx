import { useEffect, useMemo, useState } from 'react';
import { ChevronDown, Search, Check } from 'lucide-react';
import { Command } from 'cmdk';

import { IMPACT_LEVELS, CURRENCY_NAMES } from '@mavrix/shared';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/shared/ui/popover';

const CSS = `
  .cf-root { --ink-1: #EEF0F5; --ink-2: #949CAB; --ink-3: #5B6474;
    display: flex; flex-wrap: wrap; align-items: center; gap: 10px; }
  .cf-spacer { flex: 1; min-width: 8px; }
  .cf-sep { width: 1px; height: 22px; background: rgba(255,255,255,.085); flex-shrink: 0; }

  .cf-seg { display: inline-flex; padding: 3px; background: rgba(0,0,0,.32);
    border: 1px solid rgba(255,255,255,.06); border-radius: 10px; gap: 2px; }
  .cf-seg-btn { display: inline-flex; align-items: center; gap: 6px;
    padding: 6px 12px; border-radius: 7px; background: transparent; border: none;
    color: var(--ink-2); font-family: var(--font-mono, 'JetBrains Mono', ui-monospace, monospace);
    font-size: calc(11px * var(--font-scale, 1)); font-weight: 600; letter-spacing: .02em; cursor: pointer;
    transition: all .18s cubic-bezier(0.16, 1, 0.3, 1); white-space: nowrap; outline: none; }
  .cf-seg-btn:hover { color: var(--ink-1); background: rgba(255,255,255,.04); }
  .cf-seg-btn:focus-visible { box-shadow: 0 0 0 2px color-mix(in srgb, var(--accent) 45%, transparent); }
  .cf-seg-btn.is-active { background: rgba(255,255,255,.09); color: var(--ink-1); }
  .cf-impact-dot { width: 7px; height: 7px; border-radius: 50%; flex-shrink: 0; }
  .cf-impact-dot.high   { background: var(--accent); box-shadow: 0 0 8px color-mix(in srgb, var(--accent) 60%, transparent); }
  .cf-impact-dot.medium { background: #4DA6FF; box-shadow: 0 0 8px rgba(77,166,255,.45); }
  .cf-impact-dot.low    { background: #5B6474; }

  .cf-date { display: inline-flex; align-items: center; gap: 6px; }
  .cf-date-input { background: rgba(11,13,18,.75);
    border: 1px solid rgba(255,255,255,.1); border-radius: 8px; color: var(--ink-1);
    font-family: var(--font-mono, 'JetBrains Mono', ui-monospace, monospace); font-size: calc(11.5px * var(--font-scale, 1));
    padding: 6px 10px; outline: none; transition: border-color .18s; color-scheme: dark; }
  .cf-date-input:hover { border-color: rgba(255,255,255,.2); }
  .cf-date-input:focus { border-color: var(--accent); box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 15%, transparent); }

  .cf-ms-btn { display: inline-flex; align-items: center; gap: 8px;
    padding: 7px 11px 7px 12px; border-radius: 9px;
    border: 1px solid rgba(255,255,255,.1); background: rgba(255,255,255,.025);
    color: var(--ink-2); font-family: var(--font-mono, 'JetBrains Mono', ui-monospace, monospace);
    font-size: calc(11.5px * var(--font-scale, 1)); font-weight: 600; letter-spacing: .02em; cursor: pointer;
    transition: all .18s cubic-bezier(0.16, 1, 0.3, 1); white-space: nowrap; outline: none; }
  .cf-ms-btn:hover { color: var(--ink-1); border-color: rgba(255,255,255,.18);
    background: rgba(255,255,255,.05); }
  .cf-ms-btn.is-active { background: linear-gradient(135deg, color-mix(in srgb, var(--accent) 16%, transparent), color-mix(in srgb, var(--accent) 6%, transparent));
    border-color: color-mix(in srgb, var(--accent) 42%, transparent); color: var(--accent); }
  .cf-ms-btn[data-state="open"] { border-color: color-mix(in srgb, var(--accent) 55%, transparent);
    box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 14%, transparent); }
  .cf-ms-count { display: inline-flex; align-items: center; justify-content: center;
    min-width: 18px; height: 18px; padding: 0 6px; border-radius: 5px;
    background: var(--accent); color: #060709; font-size: calc(10px * var(--font-scale, 1)); font-weight: 700; line-height: 1; }
  .cf-ms-chevron { flex-shrink: 0; color: var(--ink-3);
    transition: transform .18s ease, color .16s ease; }
  .cf-ms-btn:hover .cf-ms-chevron { color: var(--ink-2); }
  .cf-ms-btn[data-state="open"] .cf-ms-chevron { color: var(--accent); transform: rotate(180deg); }

  .cf-ms-pop { width: 320px !important; padding: 0 !important;
    background: #101217 !important; border: 1px solid rgba(255,255,255,.1) !important;
    border-radius: 12px !important;
    box-shadow: 0 20px 50px -20px rgba(0,0,0,.85), inset 0 1px 0 rgba(255,255,255,.06), 0 0 0 1px color-mix(in srgb, var(--accent) 6%, transparent) !important;
    overflow: hidden; z-index: 3000 !important; }
  .cf-ms-cmd { display: flex; flex-direction: column; background: transparent; width: 100%; }
  .cf-ms-search { display: flex; align-items: center; gap: 8px; padding: 10px 12px;
    border-bottom: 1px solid rgba(255,255,255,.06); color: #5B6474; flex-shrink: 0; }
  .cf-ms-search input { flex: 1; background: transparent; border: none; outline: none;
    color: var(--ink-1); font-family: var(--font-mono, 'JetBrains Mono', ui-monospace, monospace);
    font-size: calc(12.5px * var(--font-scale, 1)); min-width: 0; }
  .cf-ms-search input::placeholder { color: var(--ink-3); }
  .cf-ms-list { max-height: 320px; overflow-y: auto; padding: 6px; }
  .cf-ms-list::-webkit-scrollbar { width: 6px; }
  .cf-ms-list::-webkit-scrollbar-thumb { background: rgba(255,255,255,.08); border-radius: 4px; }
  .cf-ms-empty { padding: 28px 14px; text-align: center; color: var(--ink-3);
    font-family: var(--font-mono, 'JetBrains Mono', ui-monospace, monospace); font-size: calc(11.5px * var(--font-scale, 1)); }

  .cf-ms-sep { display: flex; align-items: center; gap: 8px; padding: 8px 10px 4px;
    font-family: var(--font-mono, 'JetBrains Mono', ui-monospace, monospace); font-size: calc(9px * var(--font-scale, 1)); font-weight: 700;
    letter-spacing: .16em; text-transform: uppercase; color: var(--ink-3); user-select: none; }
  .cf-ms-sep::after { content: ''; flex: 1; height: 1px;
    background: linear-gradient(90deg, rgba(255,255,255,.08), transparent); }

  .cf-ms-item { position: relative; display: flex; align-items: center; gap: 10px;
    padding: 9px 12px 9px 14px; border-radius: 8px; border: 1px solid transparent;
    cursor: pointer; color: var(--ink-2);
    font-family: var(--font-mono, 'JetBrains Mono', ui-monospace, monospace); font-size: calc(12px * var(--font-scale, 1));
    user-select: none; transition: background-color .14s ease, border-color .14s ease;
    outline: none; }
  .cf-ms-item:not([data-checked="true"]):hover,
  .cf-ms-item:not([data-checked="true"])[data-selected="true"] {
    background: rgba(255,255,255,.07);
    border-color: rgba(255,255,255,.12);
    color: #EEF0F5;
  }
  .cf-ms-item-code { font-weight: 700; letter-spacing: .04em; flex-shrink: 0;
    min-width: 42px; }
  .cf-ms-item-name { flex: 1; min-width: 0; font-size: calc(11px * var(--font-scale, 1)); color: #5B6474;
    overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .cf-ms-item-count { font-size: calc(10px * var(--font-scale, 1)); font-weight: 700; color: #5B6474;
    padding: 2px 7px; border-radius: 4px; background: rgba(255,255,255,.03); flex-shrink: 0; }
  .cf-ms-item-check { display: inline-flex; align-items: center; justify-content: center;
    flex-shrink: 0; width: 20px; height: 20px; border-radius: 50%;
    background: linear-gradient(135deg, var(--accent), var(--accent-2)); color: #060709;
    opacity: 0; transform: scale(.5);
    transition: opacity .16s ease, transform .2s cubic-bezier(0.16, 1, 0.3, 1); }

  .cf-ms-foot { display: flex; align-items: center; justify-content: space-between;
    padding: 8px 12px; border-top: 1px solid rgba(255,255,255,.06); background: rgba(0,0,0,.15); }
  .cf-ms-foot-btn { background: none; border: none;
    font-family: var(--font-mono, 'JetBrains Mono', ui-monospace, monospace); font-size: calc(10.5px * var(--font-scale, 1));
    font-weight: 700; letter-spacing: .04em; text-transform: uppercase; cursor: pointer;
    padding: 3px 6px; border-radius: 4px; transition: all .15s; }
  .cf-ms-foot-btn.all { color: var(--accent); }
  .cf-ms-foot-btn.all:hover { background: color-mix(in srgb, var(--accent) 10%, transparent); }
  .cf-ms-foot-btn.clear { color: var(--ink-3); }
  .cf-ms-foot-btn.clear:hover { color: var(--ink-2); background: rgba(255,255,255,.04); }

  .cf-view-toggle { display: inline-flex; padding: 3px; background: rgba(0,0,0,.32);
    border: 1px solid rgba(255,255,255,.06); border-radius: 10px; gap: 2px; }
  .cf-view-btn { display: inline-flex; align-items: center; gap: 6px;
    padding: 6px 12px; border-radius: 7px; background: transparent; border: none;
    color: var(--ink-2); font-family: var(--font-mono, 'JetBrains Mono', ui-monospace, monospace);
    font-size: calc(11px * var(--font-scale, 1)); font-weight: 600; letter-spacing: .02em; cursor: pointer;
    transition: all .18s; white-space: nowrap; outline: none; }
  .cf-view-btn:hover { color: var(--ink-1); background: rgba(255,255,255,.04); }
  .cf-view-btn:focus-visible { box-shadow: 0 0 0 2px color-mix(in srgb, var(--accent) 45%, transparent); }
  .cf-view-btn.is-active { background: linear-gradient(135deg, var(--accent), var(--accent-2));
    color: #060709; font-weight: 700; box-shadow: 0 6px 16px -8px color-mix(in srgb, var(--accent) 60%, transparent); }

  @media (max-width: 700px) { .cf-sep { display: none; } .cf-spacer { flex-basis: 100%; height: 0; } }
  :root[data-density="compact"] .cf-root { gap: 7px; }
  :root[data-density="compact"] .cf-seg-btn,
  :root[data-density="compact"] .cf-view-btn { padding: 4px 9px; }
  :root[data-density="compact"] .cf-date-input { padding: 4px 8px; }
  :root[data-density="compact"] .cf-ms-btn { padding: 5px 9px 5px 10px; }
  :root[data-density="compact"] .cf-ms-item { padding: 7px 10px 7px 12px; }
  :root[data-motion="reduced"] .cf-ms-btn,
  :root[data-motion="reduced"] .cf-ms-item,
  :root[data-motion="reduced"] .cf-ms-item-check,
  :root[data-motion="reduced"] .cf-ms-chevron,
  :root[data-motion="reduced"] .cf-seg-btn,
  :root[data-motion="reduced"] .cf-view-btn,
  :root[data-motion="reduced"] .cf-ms-foot-btn,
  :root[data-motion="reduced"] .cf-date-input { transition: none !important; }
  @media (prefers-reduced-motion: reduce) {
    :root:not([data-reduce-motion="off"]) .cf-ms-btn,
    :root:not([data-reduce-motion="off"]) .cf-ms-item,
    :root:not([data-reduce-motion="off"]) .cf-ms-item-check,
    :root:not([data-reduce-motion="off"]) .cf-ms-chevron,
    :root:not([data-reduce-motion="off"]) .cf-seg-btn,
    :root:not([data-reduce-motion="off"]) .cf-view-btn,
    :root:not([data-reduce-motion="off"]) .cf-ms-foot-btn,
    :root:not([data-reduce-motion="off"]) .cf-date-input { transition: none !important; }
  }
`;

const IMPACT_LABELS = { high: 'High', medium: 'Medium', low: 'Low' };
const RANGES = [
  { id: 'today', label: 'Today' },
];

const SELECTED_ITEM_STYLE = {
  background: 'color-mix(in srgb, var(--accent) 10%, transparent)',
  borderColor: 'color-mix(in srgb, var(--accent) 34%, transparent)',
  color: '#EEF0F5',
};
const SELECTED_CODE_STYLE = { color: 'var(--accent)', fontWeight: 700 };
const SELECTED_NAME_STYLE = { color: '#949CAB' };
const SELECTED_COUNT_STYLE = {
  color: 'var(--accent)',
  background: 'color-mix(in srgb, var(--accent) 14%, transparent)',
};
const SELECTED_CHECK_STYLE = {
  opacity: 1,
  transform: 'scale(1)',
  background: 'var(--accent)',
  boxShadow: 'none',
};
const SELECTED_BAR_STYLE = {
  width: 6,
  height: 6,
  borderRadius: '50%',
  background: 'var(--accent)',
  flexShrink: 0,
  boxShadow: '0 0 8px color-mix(in srgb, var(--accent) 55%, transparent)',
};

function normalizeCurrencyOptions(items) {
  if (!Array.isArray(items)) return [];
  const seen = new Set();
  const out = [];
  for (const item of items) {
    const raw =
      typeof item === 'string'
        ? item
        : item && typeof item.currency === 'string'
          ? item.currency
          : '';
    const currency = raw.trim().toUpperCase();
    if (!currency || seen.has(currency)) continue;
    seen.add(currency);
    out.push({
      currency,
      count: typeof item === 'object' && item ? Number(item.count) || 0 : 0,
    });
  }
  return out;
}

function CurrencyMultiSelect({
  availableCurrencies = [],
  selected = [],
  toggleCurrency,
  clearCurrencies,
  selectAllCurrencies,
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const hasSelection = selected.length > 0;

  useEffect(() => { if (!open) setQuery(''); }, [open]);

  const normalizedCurrencies = useMemo(
    () => normalizeCurrencyOptions(availableCurrencies),
    [availableCurrencies],
  );

  const ordered = useMemo(() => {
    const selSet = new Set(selected);
    return [...normalizedCurrencies].sort((a, b) => {
      const aSel = selSet.has(a.currency);
      const bSel = selSet.has(b.currency);
      if (aSel !== bSel) return aSel ? -1 : 1;
      if (b.count !== a.count) return b.count - a.count;
      return String(a.currency || '').localeCompare(String(b.currency || ''));
    });
  }, [normalizedCurrencies, selected]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return ordered;
    return ordered.filter((c) => {
      const code = String(c.currency || '').toLowerCase();
      const name = String(CURRENCY_NAMES[c.currency] || '').toLowerCase();
      return code.includes(q) || name.includes(q);
    });
  }, [ordered, query]);

  const showSplit = hasSelection && !query.trim();
  const selectedRows = showSplit ? filtered.filter((c) => selected.includes(c.currency)) : [];
  const unselectedRows = showSplit ? filtered.filter((c) => !selected.includes(c.currency)) : filtered;

  const triggerLabel = hasSelection ? 'Currencies' : 'All currencies';

  const renderItem = ({ currency, count }) => {
    const isSelected = selected.includes(currency);
    const name = CURRENCY_NAMES[currency] || currency;
    return (
      <Command.Item
        key={currency}
        value={`${currency} ${name}`}
        onSelect={() => toggleCurrency(currency)}
        data-checked={String(isSelected)}
        className="cf-ms-item"
        style={isSelected ? SELECTED_ITEM_STYLE : undefined}
      >
        {isSelected && <span style={SELECTED_BAR_STYLE} aria-hidden />}
        <span className="cf-ms-item-code" style={isSelected ? SELECTED_CODE_STYLE : undefined}>
          {currency}
        </span>
        <span className="cf-ms-item-name" style={isSelected ? SELECTED_NAME_STYLE : undefined}>
          {name}
        </span>
        <span className="cf-ms-item-count" style={isSelected ? SELECTED_COUNT_STYLE : undefined}>
          {count}
        </span>
        <span className="cf-ms-item-check" style={isSelected ? SELECTED_CHECK_STYLE : undefined} aria-hidden>
          <Check size={12} strokeWidth={3.5} />
        </span>
      </Command.Item>
    );
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className={`cf-ms-btn${hasSelection ? ' is-active' : ''}`}
          aria-label="Currency filter"
        >
          <span className="cf-ms-label">{triggerLabel}</span>
          {hasSelection && <span className="cf-ms-count">{selected.length}</span>}
          <ChevronDown size={11} className="cf-ms-chevron" />
        </button>
      </PopoverTrigger>

      <PopoverContent align="start" sideOffset={6} className="cf-ms-pop">
        <Command className="cf-ms-cmd" shouldFilter={false}>
          <div className="cf-ms-search">
            <Search size={12} />
            <Command.Input
              value={query}
              onValueChange={setQuery}
              placeholder="Search currencies…"
              autoComplete="off"
              spellCheck={false}
            />
          </div>

          <Command.List className="cf-ms-list">
            {filtered.length === 0 && (
              <div className="cf-ms-empty">
                {availableCurrencies.length === 0 ? 'Loading currencies…' : 'No currencies match.'}
              </div>
            )}

            {showSplit ? (
              <>
                {selectedRows.length > 0 && (
                  <>
                    <div className="cf-ms-sep">Selected</div>
                    {selectedRows.map(renderItem)}
                  </>
                )}
                {unselectedRows.length > 0 && (
                  <>
                    <div className="cf-ms-sep">All currencies</div>
                    {unselectedRows.map(renderItem)}
                  </>
                )}
              </>
            ) : (
              filtered.map(renderItem)
            )}
          </Command.List>

          <div className="cf-ms-foot">
            <button type="button" className="cf-ms-foot-btn all" onClick={selectAllCurrencies}>
              All
            </button>
            <button type="button" className="cf-ms-foot-btn clear" onClick={clearCurrencies}>
              Reset
            </button>
          </div>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

export default function CalendarFilters({
  availableCurrencies = [],
  currencies,
  impacts,
  toggleCurrency,
  clearCurrencies,
  toggleImpact,
  clearImpacts,
  from,
  to,
  rangePreset,
  applyPreset,
  setCustomRange,
}) {
  const handleSelectAllCurrencies = () => {
    normalizeCurrencyOptions(availableCurrencies).forEach(({ currency }) => {
      if (!currencies.includes(currency)) toggleCurrency(currency);
    });
  };

  return (
    <>
      <style>{CSS}</style>
      <div className="cf-root">
        {/* Date range */}
        <div className="cf-seg" role="group" aria-label="Date range">
          {RANGES.map((r) => (
            <button
              key={r.id}
              type="button"
              aria-pressed={rangePreset === r.id}
              className={`cf-seg-btn ${rangePreset === r.id ? 'is-active' : ''}`}
              onClick={() => applyPreset(r.id)}
            >
              {r.label}
            </button>
          ))}
          <button
            type="button"
            aria-pressed={rangePreset === 'custom'}
            className={`cf-seg-btn ${rangePreset === 'custom' ? 'is-active' : ''}`}
            onClick={() => setCustomRange(from, to)}
          >
            Custom
          </button>
        </div>

        {rangePreset === 'custom' && (
          <div className="cf-date">
            <input
              type="date"
              className="cf-date-input"
              aria-label="From date"
              value={from}
              onChange={(e) => e.target.value && setCustomRange(e.target.value, to)}
            />
            <span style={{ color: 'var(--ink-3)', fontSize: 11 }}>to</span>
            <input
              type="date"
              className="cf-date-input"
              aria-label="To date"
              value={to}
              onChange={(e) => e.target.value && setCustomRange(from, e.target.value)}
            />
          </div>
        )}

        <span className="cf-sep" aria-hidden />

        {/* Impact */}
        <div className="cf-seg" role="group" aria-label="Impact">
          <button
            type="button"
            aria-pressed={impacts.length === 0}
            className={`cf-seg-btn ${impacts.length === 0 ? 'is-active' : ''}`}
            onClick={clearImpacts}
          >
            All
          </button>
          {IMPACT_LEVELS.map((level) => {
            const active = impacts.includes(level);
            return (
              <button
                key={level}
                type="button"
                aria-pressed={active}
                className={`cf-seg-btn ${active ? 'is-active' : ''}`}
                onClick={() => toggleImpact(level)}
              >
                <span className={`cf-impact-dot ${level}`} />
                {IMPACT_LABELS[level]}
              </button>
            );
          })}
        </div>

        {/* Currency */}
        <CurrencyMultiSelect
          availableCurrencies={availableCurrencies}
          selected={currencies}
          toggleCurrency={toggleCurrency}
          clearCurrencies={clearCurrencies}
          selectAllCurrencies={handleSelectAllCurrencies}
        />

        <div className="cf-spacer" />
      </div>
    </>
  );
}