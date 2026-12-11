import { useMemo, useState } from 'react';
import { FaPlus, FaTimes, FaTrash } from 'react-icons/fa';
import { toast } from 'sonner';
import {
  TRADE_BEHAVIOR_TAGS,
  CUSTOM_TAG_CATEGORIES,
  CUSTOM_TAG_COLORS,
} from '@mavrix/shared';
import { useTags, useCreateTag, useDeleteTag } from '@/shared/api/tags';

const CSS = `
  .utp-root { display: flex; flex-direction: column; gap: 12px; }
  .utp-group { display: flex; flex-direction: column; gap: 6px; }
  .utp-head {
    display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap;
  }
  .utp-sub {
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(10px * var(--font-scale, 1)); font-weight: 700; letter-spacing: .08em; text-transform: uppercase;
    color: var(--ink-3, #6C7686);
  }
  .utp-actions { display: inline-flex; align-items: center; gap: 6px; }
  .utp-link-btn {
    display: inline-flex; align-items: center; gap: 5px;
    padding: 3px 8px; border-radius: 6px;
    border: 1px solid rgba(255,255,255,.1);
    background: rgba(255,255,255,.03);
    color: var(--ink-2, #949CAB);
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(10px * var(--font-scale, 1)); font-weight: 600; cursor: pointer;
    transition: border-color .15s, color .15s, background-color .15s;
  }
  .utp-link-btn:hover:not(:disabled) {
    color: var(--ink-1, #EEF0F5);
    border-color: rgba(255,255,255,.22);
    background: rgba(255,255,255,.06);
  }
  .utp-link-btn.is-active {
    color: var(--accent, #E4B45A);
    border-color: var(--accent, #E4B45A);
    background: color-mix(in srgb, var(--accent, #E4B45A) 12%, transparent);
  }
  .utp-grid { display: flex; flex-wrap: wrap; gap: 6px; }
  .utp-tag {
    display: inline-flex; align-items: center; gap: 6px;
    height: 30px; padding: 0 10px; border-radius: 8px;
    border: 1px solid rgba(255,255,255,.1);
    background: rgba(6,7,9,.65);
    color: var(--ink-2, #949CAB);
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(11px * var(--font-scale, 1)); font-weight: 600; white-space: nowrap;
    cursor: pointer; transition: border-color .15s, background-color .15s, color .15s;
  }
  .utp-tag:hover:not(:disabled):not(.is-active) {
    color: var(--ink-1, #EEF0F5);
    border-color: rgba(255,255,255,.22);
    background: rgba(255,255,255,.04);
  }
  .utp-tag.is-active.is-positive {
    background: rgba(24,212,158,.14); border-color: rgba(24,212,158,.55); color: #18D49E;
  }
  .utp-tag.is-active.is-mistake {
    background: rgba(244,88,102,.14); border-color: rgba(244,88,102,.55); color: #FB7185;
  }
  .utp-tag.is-custom.is-active {
    background: color-mix(in srgb, var(--utp-c, #E4B45A) 16%, transparent);
    border-color: color-mix(in srgb, var(--utp-c, #E4B45A) 65%, transparent);
    color: var(--utp-c, #E4B45A);
  }
  .utp-tag:disabled { opacity: .45; cursor: not-allowed; }
  .utp-dot {
    width: 6px; height: 6px; border-radius: 2px; flex-shrink: 0;
    background: var(--utp-c, #E4B45A);
  }
  .utp-del {
    display: inline-flex; align-items: center; justify-content: center;
    margin-left: 2px; padding: 2px; border: none; background: transparent;
    color: rgba(244,88,102,.8); cursor: pointer;
  }
  .utp-del:hover { color: #FB7185; }
  .utp-creator {
    display: flex; flex-direction: column; gap: 8px;
    padding: 10px 12px; border-radius: 10px;
    background: rgba(6,7,9,.75);
    border: 1px solid rgba(255,255,255,.1);
  }
  .utp-creator-row {
    display: flex; gap: 8px; align-items: center; flex-wrap: wrap;
  }
  .utp-input, .utp-select {
    height: 32px; padding: 0 10px; border-radius: 8px;
    background: #0D0F14; border: 1px solid rgba(255,255,255,.12);
    color: var(--ink-1, #EEF0F5); font-size: calc(12px * var(--font-scale, 1)); outline: none;
    font-family: 'JetBrains Mono', ui-monospace, monospace;
  }
  .utp-input { flex: 1; min-width: 150px; }
  .utp-input:focus, .utp-select:focus { border-color: var(--accent, #E4B45A); }
  .utp-colors { display: inline-flex; align-items: center; gap: 5px; }
  .utp-swatch {
    width: 18px; height: 18px; border-radius: 5px; border: 2px solid transparent;
    cursor: pointer; padding: 0; transition: transform .12s, border-color .12s;
  }
  .utp-swatch.is-active { border-color: #EEF0F5; transform: scale(1.1); }
  .utp-save-btn {
    height: 32px; padding: 0 12px; border-radius: 8px; border: none;
    background: var(--accent, #E4B45A); color: #090A0D;
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(11px * var(--font-scale, 1)); font-weight: 700; cursor: pointer;
  }
  .utp-save-btn:disabled { opacity: .45; cursor: not-allowed; }
  .utp-empty {
    font-size: calc(11.5px * var(--font-scale, 1)); color: var(--ink-3, #6C7686);
    font-family: 'JetBrains Mono', ui-monospace, monospace;
  }
  :root[data-density="compact"] .utp-root { gap: 9px; }
  :root[data-density="compact"] .utp-tag { height: 26px; padding: 0 8px; }
  :root[data-density="compact"] .utp-creator { padding: 8px 10px; gap: 6px; }
  :root[data-density="compact"] .utp-input,
  :root[data-density="compact"] .utp-select,
  :root[data-density="compact"] .utp-save-btn { height: 28px; }
  :root[data-motion="reduced"] .utp-root * { transition: none !important; }
  @media (prefers-reduced-motion: reduce) {
    :root:not([data-reduce-motion="off"]) .utp-root * { transition: none !important; }
  }
`;

export default function UnifiedTagPicker({
  behaviorTags = [],
  customTagIds = [],
  onBehaviorChange,
  onCustomChange,
  disabled = false,
}) {
  const { data: userTags = [] } = useTags();
  const createTagM = useCreateTag();
  const deleteTagM = useDeleteTag();

  const [creating, setCreating] = useState(false);
  const [managing, setManaging] = useState(false);
  const [name, setName] = useState('');
  const [category, setCategory] = useState('setup');
  const [color, setColor] = useState(CUSTOM_TAG_COLORS[0].hex);

  const positiveTags = useMemo(
    () => TRADE_BEHAVIOR_TAGS.filter((t) => t.tone === 'positive'),
    []
  );
  const mistakeTags = useMemo(
    () => TRADE_BEHAVIOR_TAGS.filter((t) => t.tone === 'mistake'),
    []
  );

  const groupedCustom = useMemo(() => {
    const byCat = new Map();
    for (const cat of CUSTOM_TAG_CATEGORIES) byCat.set(cat.id, []);
    for (const tag of userTags) {
      const bucket = byCat.get(tag.category) || byCat.get('setup');
      bucket.push(tag);
    }
    return CUSTOM_TAG_CATEGORIES.map((cat) => ({
      ...cat,
      items: byCat.get(cat.id) || [],
    })).filter((g) => g.items.length > 0);
  }, [userTags]);

  const toggleBehavior = (tagId) => {
    if (!onBehaviorChange) return;
    const active = behaviorTags.includes(tagId);
    onBehaviorChange(
      active ? behaviorTags.filter((id) => id !== tagId) : [...behaviorTags, tagId]
    );
  };

  const toggleCustom = (tagId) => {
    if (!onCustomChange) return;
    const active = customTagIds.includes(tagId);
    onCustomChange(
      active ? customTagIds.filter((id) => id !== tagId) : [...customTagIds, tagId]
    );
  };

  const handleCreate = async (e) => {
    e?.preventDefault?.();
    const clean = name.trim();
    if (!clean) return;
    const tone = category === 'mistake' ? 'mistake' : category === 'setup' ? 'positive' : 'neutral';
    try {
      const created = await createTagM.mutateAsync({
        name: clean,
        category,
        tone,
        color,
      });
      if (created?.id && onCustomChange && !customTagIds.includes(created.id)) {
        onCustomChange([...customTagIds, created.id]);
      }
      setName('');
      setCreating(false);
      toast.success(`Created tag "${created.name}"`);
    } catch (err) {
      toast.error(err?.message || 'Could not create tag');
    }
  };

  const handleDeleteCustom = async (e, tag) => {
    e.stopPropagation();
    try {
      await deleteTagM.mutateAsync(tag.id);
      if (onCustomChange && customTagIds.includes(tag.id)) {
        onCustomChange(customTagIds.filter((id) => id !== tag.id));
      }
      toast.success(`Deleted tag "${tag.name}"`);
    } catch (err) {
      toast.error(err?.message || 'Could not delete tag');
    }
  };

  return (
    <div className="utp-root">
      <style>{CSS}</style>

      <div className="utp-group">
        <span className="utp-sub">Positive Habits</span>
        <div className="utp-grid" role="group" aria-label="Positive Habits">
          {positiveTags.map((tag) => {
            const active = behaviorTags.includes(tag.id);
            return (
              <button
                key={tag.id}
                type="button"
                aria-pressed={active}
                disabled={disabled}
                className={`utp-tag is-positive${active ? ' is-active' : ''}`}
                onClick={() => toggleBehavior(tag.id)}
              >
                {tag.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="utp-group">
        <span className="utp-sub">Mistakes &amp; Psychology</span>
        <div className="utp-grid" role="group" aria-label="Mistakes & Psychology">
          {mistakeTags.map((tag) => {
            const active = behaviorTags.includes(tag.id);
            return (
              <button
                key={tag.id}
                type="button"
                aria-pressed={active}
                disabled={disabled}
                className={`utp-tag is-mistake${active ? ' is-active' : ''}`}
                onClick={() => toggleBehavior(tag.id)}
              >
                {tag.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="utp-group">
        <div className="utp-head">
          <span className="utp-sub">Custom Tags</span>
          <div className="utp-actions">
            {userTags.length > 0 && (
              <button
                type="button"
                className={`utp-link-btn${managing ? ' is-active' : ''}`}
                disabled={disabled}
                onClick={() => setManaging((v) => !v)}
              >
                {managing ? 'Done' : 'Manage'}
              </button>
            )}
            <button
              type="button"
              className={`utp-link-btn${creating ? ' is-active' : ''}`}
              disabled={disabled}
              onClick={() => setCreating((v) => !v)}
            >
              {creating ? <><FaTimes size={9} /> Close</> : <><FaPlus size={9} /> New tag</>}
            </button>
          </div>
        </div>

        {creating && (
          <div className="utp-creator">
            <div className="utp-creator-row">
              <input
                type="text"
                className="utp-input"
                placeholder="e.g. A+ Sweep, High Impact News, Chop..."
                maxLength={32}
                value={name}
                disabled={createTagM.isPending}
                onChange={(e) => setName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleCreate();
                  }
                }}
              />
              <select
                className="utp-select"
                value={category}
                disabled={createTagM.isPending}
                onChange={(e) => setCategory(e.target.value)}
                aria-label="Tag category"
              >
                {CUSTOM_TAG_CATEGORIES.map((c) => (
                  <option key={c.id} value={c.id}>{c.label}</option>
                ))}
              </select>
            </div>
            <div className="utp-creator-row" style={{ justifyContent: 'space-between' }}>
              <div className="utp-colors" role="group" aria-label="Tag color">
                {CUSTOM_TAG_COLORS.map((c) => (
                  <button
                    key={c.hex}
                    type="button"
                    aria-label={c.name}
                    className={`utp-swatch${color === c.hex ? ' is-active' : ''}`}
                    style={{ background: c.hex }}
                    onClick={() => setColor(c.hex)}
                  />
                ))}
              </div>
              <button
                type="button"
                className="utp-save-btn"
                disabled={!name.trim() || createTagM.isPending}
                onClick={handleCreate}
              >
                {createTagM.isPending ? 'Saving...' : 'Create & Select'}
              </button>
            </div>
          </div>
        )}

        {groupedCustom.length === 0 ? (
          <span className="utp-empty">
            No custom setup, mistake, or market-condition tags yet.
          </span>
        ) : (
          groupedCustom.map((group) => (
            <div key={group.id} className="utp-grid" role="group" aria-label={group.label}>
              {group.items.map((tag) => {
                const active = customTagIds.includes(tag.id);
                return (
                  <button
                    key={tag.id}
                    type="button"
                    aria-pressed={active}
                    disabled={disabled}
                    style={{ '--utp-c': tag.color }}
                    className={`utp-tag is-custom${active ? ' is-active' : ''}`}
                    onClick={() => toggleCustom(tag.id)}
                    title={`${group.label}: ${tag.name}`}
                  >
                    <span className="utp-dot" />
                    <span>{tag.name}</span>
                    {managing && (
                      <span
                        role="button"
                        tabIndex={0}
                        aria-label={`Delete ${tag.name}`}
                        className="utp-del"
                        onClick={(e) => handleDeleteCustom(e, tag)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') handleDeleteCustom(e, tag);
                        }}
                      >
                        <FaTrash size={9} />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          ))
        )}
      </div>
    </div>
  );
}
