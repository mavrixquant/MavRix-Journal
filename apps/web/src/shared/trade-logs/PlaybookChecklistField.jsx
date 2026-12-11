import { useMemo } from 'react';
import { FaCheck } from 'react-icons/fa';
import {
  PLAYBOOK_SECTIONS,
  getStrategyPlaybookRules,
  computePlaybookAdherence,
  normalizePlaybookChecks,
} from '@mavrix/shared';

const CSS = `
  .pcf-wrap {
    display: flex; flex-direction: column; gap: 10px;
    padding: 12px 14px; border-radius: 10px;
    background: rgba(6,7,9,.55);
    border: 1px solid rgba(255,255,255,.08);
  }
  .pcf-head {
    display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap;
  }
  .pcf-title {
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(10.5px * var(--font-scale, 1)); font-weight: 700; letter-spacing: .08em; text-transform: uppercase;
    color: var(--ink-2, #949CAB);
  }
  .pcf-right {
    display: inline-flex; align-items: center; gap: 10px;
  }
  .pcf-pct {
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(11px * var(--font-scale, 1)); font-weight: 700; font-variant-numeric: tabular-nums;
    color: var(--ink-2, #949CAB);
  }
  .pcf-pct.is-good { color: #18D49E; }
  .pcf-pct.is-mid { color: #E4B45A; }
  .pcf-pct.is-low { color: #FB7185; }
  .pcf-action {
    border: none; background: transparent; padding: 0;
    color: var(--accent, #E4B45A); cursor: pointer;
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(10.5px * var(--font-scale, 1)); font-weight: 600;
  }
  .pcf-action:disabled { opacity: .45; cursor: not-allowed; }
  .pcf-sec { display: flex; flex-direction: column; gap: 5px; }
  .pcf-sec-label {
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(9.5px * var(--font-scale, 1)); font-weight: 700; letter-spacing: .12em; text-transform: uppercase;
    color: var(--ink-3, #6C7686);
  }
  .pcf-item {
    display: flex; align-items: flex-start; gap: 8px;
    padding: 6px 8px; border-radius: 7px; cursor: pointer; text-align: left;
    border: 1px solid rgba(255,255,255,.06);
    background: rgba(255,255,255,.02);
    color: var(--ink-2, #949CAB);
    font-size: calc(12px * var(--font-scale, 1)); line-height: 1.4;
    transition: border-color .15s, background-color .15s, color .15s;
  }
  .pcf-item:hover:not(:disabled) {
    border-color: rgba(255,255,255,.16);
    color: var(--ink-1, #EEF0F5);
  }
  .pcf-item.is-checked {
    border-color: rgba(24,212,158,.4);
    background: rgba(24,212,158,.08);
    color: var(--ink-1, #EEF0F5);
  }
  .pcf-item:disabled { opacity: .5; cursor: not-allowed; }
  .pcf-box {
    width: 15px; height: 15px; margin-top: 1px; flex-shrink: 0;
    border-radius: 4px; border: 1px solid rgba(255,255,255,.22);
    background: rgba(0,0,0,.35);
    display: inline-flex; align-items: center; justify-content: center;
    color: #060709;
  }
  .pcf-item.is-checked .pcf-box {
    background: #18D49E; border-color: #18D49E;
  }
  .pcf-empty {
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(11px * var(--font-scale, 1)); color: var(--ink-3, #6C7686);
  }
  :root[data-density="compact"] .pcf-wrap { padding: 9px 11px; gap: 7px; }
  :root[data-density="compact"] .pcf-item { padding: 4px 7px; gap: 6px; }
  :root[data-motion="reduced"] .pcf-item { transition: none !important; }
  @media (prefers-reduced-motion: reduce) {
    :root:not([data-reduce-motion="off"]) .pcf-item { transition: none !important; }
  }
`;

export default function PlaybookChecklistField({
  strategy,
  value = {},
  onChange,
  disabled = false,
}) {
  const normalized = useMemo(() => normalizePlaybookChecks(value), [value]);
  const rules = useMemo(() => getStrategyPlaybookRules(strategy), [strategy]);
  const adherence = useMemo(
    () => computePlaybookAdherence(strategy, normalized),
    [strategy, normalized]
  );

  if (!strategy) return null;

  if (rules.length === 0) {
    return (
      <div className="pcf-wrap">
        <style>{CSS}</style>
        <span className="pcf-empty">
          No playbook checklist rules saved on &ldquo;{strategy.name}&rdquo; yet.
        </span>
      </div>
    );
  }

  const toggleRule = (ruleId) => {
    if (!onChange) return;
    const next = { ...normalized };
    if (next[ruleId]) delete next[ruleId];
    else next[ruleId] = true;
    onChange(next);
  };

  const allChecked = adherence && adherence.followed === adherence.total;
  const toggleAll = () => {
    if (!onChange) return;
    if (allChecked) {
      const next = { ...normalized };
      for (const r of rules) delete next[r.id];
      onChange(next);
    } else {
      const next = { ...normalized };
      for (const r of rules) next[r.id] = true;
      onChange(next);
    }
  };

  const pctTone =
    adherence.pct >= 80 ? 'is-good' : adherence.pct >= 50 ? 'is-mid' : 'is-low';

  return (
    <div className="pcf-wrap">
      <style>{CSS}</style>
      <div className="pcf-head">
        <span className="pcf-title">Playbook Rules · {strategy.name}</span>
        <div className="pcf-right">
          <span className={`pcf-pct ${pctTone}`}>
            {adherence.followed}/{adherence.total} ({adherence.pct}%)
          </span>
          <button
            type="button"
            className="pcf-action"
            disabled={disabled}
            onClick={toggleAll}
          >
            {allChecked ? 'Clear' : 'Check all'}
          </button>
        </div>
      </div>

      {PLAYBOOK_SECTIONS.map((sec) => {
        const items = rules.filter((r) => r.section === sec.key);
        if (items.length === 0) return null;
        return (
          <div key={sec.key} className="pcf-sec">
            <span className="pcf-sec-label">{sec.label}</span>
            {items.map((rule) => {
              const checked = !!normalized[rule.id];
              return (
                <button
                  key={rule.id}
                  type="button"
                  role="checkbox"
                  aria-checked={checked}
                  disabled={disabled}
                  className={`pcf-item${checked ? ' is-checked' : ''}`}
                  onClick={() => toggleRule(rule.id)}
                >
                  <span className="pcf-box">
                    {checked && <FaCheck size={9} />}
                  </span>
                  <span>{rule.text}</span>
                </button>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}
