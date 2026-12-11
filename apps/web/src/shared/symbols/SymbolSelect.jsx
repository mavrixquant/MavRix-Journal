
import { useCallback, useMemo, useState } from 'react';
import { Check, ChevronDown, Search } from 'lucide-react';
import { Command } from 'cmdk';

import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/shared/ui/popover';
import { useMarketCatalog } from '@/shared/api/marketData';
import SymbolIcon from './SymbolIcon';


const CSS = `
  /* ---------- Trigger ---------- */
  .symsel-trigger {
    width: 100%;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 9px 32px 9px 12px;
    background: rgba(11,13,18,.68);
    border: 1px solid rgba(255,255,255,.1);
    border-radius: 10px;
    color: #EEF0F5;
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(13px * var(--font-scale, 1));
    outline: none;
    box-sizing: border-box;
    cursor: pointer;
    text-align: left;
    position: relative;
    transition: border-color .2s, box-shadow .2s, background-color .2s;
  }
  .symsel-trigger:hover:not(:disabled) {
    border-color: rgba(255,255,255,.2);
  }
  .symsel-trigger:focus-visible,
  .symsel-trigger[data-state="open"] {
    border-color: var(--accent);
    box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 15%, transparent);
    background: rgba(11,13,18,.92);
  }
  .symsel-trigger:disabled {
    opacity: .55;
    cursor: not-allowed;
  }
  .symsel-trigger.has-error {
    border-color: rgba(244,88,102,.6);
    box-shadow: 0 0 0 3px rgba(244,88,102,.10);
  }
  .symsel-trigger.has-error:focus-visible,
  .symsel-trigger.has-error[data-state="open"] {
    border-color: #F45866;
    box-shadow: 0 0 0 3px rgba(244,88,102,.20);
  }

  .symsel-trigger-code {
    font-weight: 700;
    color: #EEF0F5;
    letter-spacing: .02em;
    flex-shrink: 0;
  }
  .symsel-trigger-label {
    color: #5B6474;
    font-weight: 400;
    font-size: calc(12px * var(--font-scale, 1));
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    min-width: 0;
    flex: 1;
  }
  .symsel-trigger-placeholder {
    color: #5B6474;
    font-weight: 400;
    flex: 1;
  }
  .symsel-trigger-chevron {
    position: absolute;
    right: 11px;
    top: 50%;
    transform: translateY(-50%);
    color: #5B6474;
    pointer-events: none;
    transition: transform .18s ease, color .16s ease;
    flex-shrink: 0;
  }
  .symsel-trigger:hover:not(:disabled) .symsel-trigger-chevron {
    color: #949CAB;
  }
  .symsel-trigger[data-state="open"] .symsel-trigger-chevron {
    color: var(--accent);
    transform: translateY(-50%) rotate(180deg);
  }

  /* ---------- Panel ----------
     z-index: 3000 !important — must float above the AddTradeModal overlay
     (z-index 1000) and any Alert overlay (z-index 2000). */
  .symsel-pop {
    padding: 0 !important;
    background: #101217 !important;
    border: 1px solid rgba(255,255,255,.12) !important;
    border-radius: 10px !important;
    box-shadow: inset 0 1px 0 rgba(255,255,255,.05), 0 16px 40px -12px rgba(0,0,0,.78) !important;
    overflow: hidden;
    width: var(--radix-popover-trigger-width);
    min-width: 280px;
    max-width: 420px;
    z-index: 3000 !important;
  }

  .symsel-cmd {
    display: flex;
    flex-direction: column;
    background: transparent;
    width: 100%;
  }

  /* ---------- Search row ---------- */
  .symsel-cmd-input-wrap {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 10px 12px;
    border-bottom: 1px solid rgba(255,255,255,.07);
    color: #5B6474;
    flex-shrink: 0;
  }
  .symsel-cmd-input {
    flex: 1;
    background: transparent;
    border: none;
    outline: none;
    color: #EEF0F5;
    font-size: calc(12.5px * var(--font-scale, 1));
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    min-width: 0;
  }
  .symsel-cmd-input::placeholder {
    color: #5B6474;
  }

  /* ---------- List ---------- */
  .symsel-cmd-list {
    max-height: 340px;
    overflow-y: auto;
    padding: 6px;
  }
  .symsel-cmd-list::-webkit-scrollbar { width: 6px; }
  .symsel-cmd-list::-webkit-scrollbar-thumb {
    background: rgba(255,255,255,.08);
    border-radius: 99px;
  }

  .symsel-cmd-empty {
    padding: 24px 12px;
    text-align: center;
    color: #5B6474;
    font-size: calc(11.5px * var(--font-scale, 1));
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    line-height: 1.6;
  }

  /* ---------- Group ---------- */
  .symsel-cmd-group {
    padding: 0;
    margin-bottom: 4px;
  }
  .symsel-cmd-group:last-child {
    margin-bottom: 0;
  }
  .symsel-cmd-group [cmdk-group-heading] {
    padding: 8px 10px 4px;
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(9px * var(--font-scale, 1));
    font-weight: 700;
    letter-spacing: .14em;
    text-transform: uppercase;
    color: #5B6474;
    user-select: none;
  }

  /* ---------- Item ---------- */
  .symsel-cmd-item {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 8px 10px;
    border-radius: 7px;
    cursor: pointer;
    color: #949CAB;
    font-size: calc(12.5px * var(--font-scale, 1));
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    user-select: none;
    transition: background-color .12s ease, color .12s ease;
    scroll-margin-top: 8px;
  }
  .symsel-cmd-item[data-selected="true"] {
    background: color-mix(in srgb, var(--accent) 8%, transparent);
    color: #EEF0F5;
  }
  .symsel-cmd-item[data-selected="true"] .symsel-cmd-item-code {
    color: var(--accent);
  }
  .symsel-cmd-item:hover {
    background: rgba(255,255,255,.04);
    color: #EEF0F5;
  }

  .symsel-cmd-item-icon {
    flex-shrink: 0;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 20px;
    height: 20px;
  }

  .symsel-cmd-item-code {
    font-weight: 700;
    color: #EEF0F5;
    letter-spacing: .02em;
    flex-shrink: 0;
    min-width: 52px;
  }

  .symsel-cmd-item-label {
    color: #5B6474;
    font-weight: 400;
    font-size: calc(11.5px * var(--font-scale, 1));
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    flex: 1;
    min-width: 0;
  }
  .symsel-cmd-item[data-selected="true"] .symsel-cmd-item-label {
    color: #949CAB;
  }

  .symsel-cmd-item-check {
    flex-shrink: 0;
    color: var(--accent);
    opacity: 0;
    transition: opacity .12s ease;
  }
  .symsel-cmd-item.is-current .symsel-cmd-item-check {
    opacity: 1;
  }

  :root[data-density="compact"] .symsel-trigger { padding: 7px 28px 7px 10px; border-radius: 8px; }
  :root[data-density="compact"] .symsel-cmd-input-wrap { padding: 7px 10px; }
  :root[data-density="compact"] .symsel-cmd-list { padding: 4px; }
  :root[data-density="compact"] .symsel-cmd-item { padding: 6px 8px; gap: 8px; }

  :root[data-motion="reduced"] .symsel-trigger,
  :root[data-motion="reduced"] .symsel-trigger-chevron,
  :root[data-motion="reduced"] .symsel-cmd-item,
  :root[data-motion="reduced"] .symsel-cmd-item-check { transition: none !important; }

  @media (prefers-reduced-motion: reduce) {
    :root:not([data-reduce-motion="off"]) .symsel-trigger,
    :root:not([data-reduce-motion="off"]) .symsel-trigger-chevron,
    :root:not([data-reduce-motion="off"]) .symsel-cmd-item,
    :root:not([data-reduce-motion="off"]) .symsel-cmd-item-check { transition: none !important; }
  }
`;


export default function SymbolSelect({
  value = '',
  onChange,
  placeholder = 'Select symbol…',
  disabled = false,
  error = false,
  id,
  className,
}) {
  const [open, setOpen] = useState(false);

  const { data: catalog, isLoading } = useMarketCatalog();
  const symbols = useMemo(() => catalog?.symbols ?? [], [catalog]);

  const current = useMemo(
    () => symbols.find((s) => s.code === value) || null,
    [symbols, value]
  );

  const grouped = useMemo(() => {
    const m = new Map();
    for (const s of symbols) {
      if (!m.has(s.category)) m.set(s.category, []);
      m.get(s.category).push(s);
    }
    return [...m.entries()];
  }, [symbols]);

  const handlePick = useCallback(
    (code) => {
      if (onChange) onChange(code);
      setOpen(false);
    },
    [onChange]
  );

  const isDisabled = disabled || isLoading;
  const showPlaceholder = !value;


  return (
    <>
      <style>{CSS}</style>

      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button
            type="button"
            id={id}
            className={`symsel-trigger ${error ? 'has-error' : ''} ${className || ''}`}
            disabled={isDisabled}
            aria-haspopup="listbox"
            aria-expanded={open}
          >
            {isLoading ? (
              <span className="symsel-trigger-placeholder">Loading symbols…</span>
            ) : showPlaceholder ? (
              <span className="symsel-trigger-placeholder">{placeholder}</span>
            ) : current ? (
              <>
                <SymbolIcon symbol={current.code} size={16} />
                <span className="symsel-trigger-code">{current.code}</span>
                <span className="symsel-trigger-label">{current.label}</span>
              </>
            ) : (
              <span className="symsel-trigger-code">{value}</span>
            )}

            <ChevronDown size={14} className="symsel-trigger-chevron" aria-hidden />
          </button>
        </PopoverTrigger>

        <PopoverContent
          align="start"
          sideOffset={6}
          className="symsel-pop"
        >
          <Command className="symsel-cmd">
            <div className="symsel-cmd-input-wrap">
              <Search size={13} />
              <Command.Input
                className="symsel-cmd-input"
                placeholder="Search symbols…"
                autoComplete="off"
                spellCheck={false}
              />
            </div>

            <Command.List className="symsel-cmd-list">
              <Command.Empty className="symsel-cmd-empty">
                No symbols match.
                <br />
                Try NQ, EUR, or BTC.
              </Command.Empty>

              {grouped.map(([category, items]) => (
                <Command.Group
                  key={category}
                  heading={category}
                  className="symsel-cmd-group"
                >
                  {items.map((s) => {
                    const isCurrent = s.code === value;
                    const searchValue = `${s.code} ${s.label} ${s.category} ${s.exchange || ''}`;
                    return (
                      <Command.Item
                        key={s.code}
                        value={searchValue}
                        onSelect={() => handlePick(s.code)}
                        className={`symsel-cmd-item${isCurrent ? ' is-current' : ''}`}
                      >
                        <span className="symsel-cmd-item-icon">
                          <SymbolIcon symbol={s.code} size={18} />
                        </span>
                        <span className="symsel-cmd-item-code">{s.code}</span>
                        <span className="symsel-cmd-item-label">{s.label}</span>
                        <Check
                          size={13}
                          className="symsel-cmd-item-check"
                          aria-hidden
                        />
                      </Command.Item>
                    );
                  })}
                </Command.Group>
              ))}
            </Command.List>
          </Command>
        </PopoverContent>
      </Popover>
    </>
  );
}