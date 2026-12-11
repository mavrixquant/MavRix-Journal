import { useMemo, useCallback, useEffect } from 'react';
import { ChevronDown, Check } from 'lucide-react';
import { Command } from 'cmdk';

import { useAppContext } from '@/app/providers/AppProvider';
import { useFilters } from '@/features/dashboard/hooks/useFilters';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/shared/ui/popover';

const CSS = `
  .dyn-filter-bar {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
    align-items: center;
    font-family: var(--font-sans, 'Plus Jakarta Sans', ui-sans-serif, system-ui, sans-serif);
  }

  .dyn-filter-trigger {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    height: 34px;
    padding: 0 12px;
    border-radius: 8px;
    border: 1px solid rgba(255,255,255,.085);
    background: #151820;
    color: #949CAB;
    font-size: calc(12px * var(--font-scale, 1));
    font-weight: 500;
    cursor: pointer;
    transition: all .15s var(--ease-out, cubic-bezier(0.16, 1, 0.3, 1));
  }
  .dyn-filter-trigger:hover {
    border-color: rgba(255,255,255,.16);
    background: #1C202B;
    color: #EEF0F5;
  }
  .dyn-filter-trigger.has-selection {
    background: color-mix(in srgb, var(--accent) 8%, transparent);
    border-color: var(--accent);
    color: #EEF0F5;
  }
  .dyn-filter-trigger[data-state="open"] {
    border-color: rgba(255,255,255,.18);
  }

  .dyn-badge {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 18px;
    height: 18px;
    padding: 0 6px;
    border-radius: 5px;
    background: var(--accent);
    color: #060709;
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(10px * var(--font-scale, 1));
    font-weight: 700;
  }

  .dyn-label {
    font-size: calc(11px * var(--font-scale, 1));
    color: #5B6474;
    font-weight: 400;
  }
  .dyn-filter-trigger.has-selection .dyn-label {
    color: rgba(238, 240, 245, 0.58);
  }

  .dyn-pop {
    width: 260px;
    padding: 0;
    background: #101217 !important;
    border: 1px solid rgba(255,255,255,.09) !important;
    border-radius: 10px !important;
    box-shadow: 0 16px 40px -12px rgba(0, 0, 0, 0.78), inset 0 1px 0 rgba(255,255,255,.06) !important;
    overflow: hidden;
  }

  .dyn-cmd {
    display: flex;
    flex-direction: column;
    background: transparent;
  }

  .dyn-cmd-input-wrap {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 10px 12px;
    border-bottom: 1px solid rgba(255,255,255,.06);
  }
  .dyn-cmd-input {
    flex: 1;
    background: transparent;
    border: none;
    outline: none;
    color: #EEF0F5;
    font-size: calc(12.5px * var(--font-scale, 1));
    font-family: 'JetBrains Mono', ui-monospace, monospace;
  }
  .dyn-cmd-input::placeholder {
    color: #5B6474;
  }

  .dyn-cmd-list {
    max-height: 240px;
    overflow-y: auto;
    padding: 6px;
  }
  .dyn-cmd-empty {
    padding: 16px 12px;
    text-align: center;
    color: #5B6474;
    font-size: calc(11.5px * var(--font-scale, 1));
    font-family: 'JetBrains Mono', ui-monospace, monospace;
  }

  .dyn-cmd-item {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 7px 10px;
    border-radius: 6px;
    cursor: pointer;
    color: #C5C9D3;
    font-size: calc(12px * var(--font-scale, 1));
    transition: background-color .12s ease;
  }
  .dyn-cmd-item[data-selected="true"] {
    background: color-mix(in srgb, var(--accent) 6%, transparent);
    color: #EEF0F5;
    font-weight: 500;
  }
  .dyn-cmd-item[data-selected="true"] .dyn-cmd-item-check {
    opacity: 1;
    color: var(--accent);
  }
  .dyn-cmd-item[data-selected="false"] .dyn-cmd-item-check {
    opacity: 0;
  }

  .dyn-cmd-item[data-selected="true"]:hover,
  .dyn-cmd-item[data-selected="false"]:hover {
    background: #151820;
  }

  .dyn-cmd-item-label {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    flex: 1;
  }

  .dyn-cmd-foot {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 8px 12px;
    border-top: 1px solid rgba(255,255,255,.06);
    background: rgba(0, 0, 0, 0.18);
  }
  .dyn-cmd-foot-btn {
    background: none;
    border: none;
    font-size: calc(10.5px * var(--font-scale, 1));
    font-weight: 700;
    letter-spacing: .04em;
    text-transform: uppercase;
    cursor: pointer;
    padding: 3px 6px;
    border-radius: 4px;
    font-family: 'JetBrains Mono', ui-monospace, monospace;
  }
  .dyn-cmd-foot-btn.all {
    color: var(--accent);
  }
  .dyn-cmd-foot-btn.all:hover {
    background: color-mix(in srgb, var(--accent) 10%, transparent);
  }
  .dyn-cmd-foot-btn.clear {
    color: #5B6474;
  }
  .dyn-cmd-foot-btn.clear:hover {
    color: #949CAB;
    background: rgba(255, 255, 255, 0.04);
  }

  :root[data-density="compact"] .dyn-filter-bar { gap: 6px; }
  :root[data-density="compact"] .dyn-filter-trigger { height: 28px; padding: 0 9px; gap: 6px; }
  :root[data-density="compact"] .dyn-cmd-input-wrap { padding: 7px 10px; }
  :root[data-density="compact"] .dyn-cmd-item { padding: 5px 8px; }
  :root[data-density="compact"] .dyn-cmd-foot { padding: 6px 10px; }
  :root[data-motion="reduced"] .dyn-filter-trigger,
  :root[data-motion="reduced"] .dyn-cmd-item { transition: none !important; }
  @media (prefers-reduced-motion: reduce) {
    :root:not([data-reduce-motion="off"]) .dyn-filter-trigger,
    :root:not([data-reduce-motion="off"]) .dyn-cmd-item { transition: none !important; }
  }
`;

export default function DynamicFilters() {
  const { state } = useAppContext();
  const { setFilterSelection } = useFilters();

  const getOptions = useCallback(
    (key) => {
      const set = new Set();
      state.trades.forEach((t) => {
        const v = t.dynamic?.[key];
        if (v && v !== '—') set.add(v);
      });
      return [...set].sort();
    },
    [state.trades]
  );

  const eligibleKeys = useMemo(() => {
    return state.dynamicFilterKeys.filter((key) => {
      const set = new Set();
      state.trades.forEach((t) => {
        const v = t.dynamic?.[key];
        if (v) set.add(v);
      });
      return set.size > 1 && set.size < 10;
    });
  }, [state.dynamicFilterKeys, state.trades]);

  useEffect(() => {
    const invalidKeys = Object.keys(state.filterSelections).filter(
      (key) => !eligibleKeys.includes(key)
    );
    invalidKeys.forEach((key) => setFilterSelection(key, []));
  }, [eligibleKeys]);

  if (eligibleKeys.length === 0) return null;

  return (
    <>
      <style>{CSS}</style>
      <div className="dyn-filter-bar">
        {eligibleKeys.map((key) => (
          <FilterPopover
            key={key}
            filterKey={key}
            options={getOptions(key)}
            selected={state.filterSelections[key] || []}
            onChange={(values) => setFilterSelection(key, values)}
          />
        ))}
      </div>
    </>
  );
}

function FilterPopover({ filterKey, options, selected, onChange }) {
  const hasSelection = selected.length > 0;

  const toggleValue = (value) => {
    if (selected.includes(value)) {
      onChange(selected.filter((v) => v !== value));
    } else {
      onChange([...selected, value]);
    }
  };

  const selectAll = () => onChange([...options]);
  const clearAll = () => onChange([]);

  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          className={`dyn-filter-trigger ${hasSelection ? 'has-selection' : ''}`}
        >
          <span>{filterKey}</span>
          {hasSelection ? (
            <span className="dyn-badge">{selected.length}</span>
          ) : (
            <span className="dyn-label">All</span>
          )}
          <ChevronDown size={12} />
        </button>
      </PopoverTrigger>

      <PopoverContent align="start" sideOffset={6} className="dyn-pop">
        <Command className="dyn-cmd">
          <div className="dyn-cmd-input-wrap">
            <Command.Input
              placeholder={`Search ${filterKey}…`}
              className="dyn-cmd-input"
            />
          </div>

          <Command.List className="dyn-cmd-list">
            <Command.Empty className="dyn-cmd-empty">
              No matches.
            </Command.Empty>

            {options.map((opt) => {
              const isSelected = selected.includes(opt);
              return (
                <Command.Item
                  key={opt}
                  value={opt}
                  onSelect={() => toggleValue(opt)}
                  data-selected={String(isSelected)}
                  className="dyn-cmd-item"
                >
                  <span className="dyn-cmd-item-label">{opt}</span>
                  <Check size={14} className="dyn-cmd-item-check" />
                </Command.Item>
              );
            })}
          </Command.List>

          <div className="dyn-cmd-foot">
            <button
              type="button"
              className="dyn-cmd-foot-btn all"
              onClick={selectAll}
            >
              All
            </button>
            <button
              type="button"
              className="dyn-cmd-foot-btn clear"
              onClick={clearAll}
            >
              Reset
            </button>
          </div>
        </Command>
      </PopoverContent>
    </Popover>
  );
}