import { useState } from 'react';
import {
  Check,
  SlidersHorizontal,
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  RotateCcw,
  RefreshCw,
} from 'lucide-react';
import { CHECKLIST_CATEGORIES } from '@mavrix/shared/validators';

export default function PreTradeChecklistCard({
  items,
  isLoading,
  isError,
  errorMessage,
  onRetry,
  checks,
  onToggleCheck,
  onCreateItem,
  onUpdateItem,
  onDeleteItem,
  onReorderItems,
  onResetDefaults,
  isMutating,
}) {
  const [customizing, setCustomizing] = useState(false);
  const [newText, setNewText] = useState('');
  const [newCategory, setNewCategory] = useState('Pre-Market');
  const [editingDrafts, setEditingDrafts] = useState({});
  const [confirmReset, setConfirmReset] = useState(false);
  const [ruleError, setRuleError] = useState('');

  const activeItems = (items || []).filter((item) => item.isActive);
  const checkedCount = activeItems.filter((item) => !!checks?.[item.id]).length;
  const totalActive = activeItems.length;
  const pct = totalActive > 0 ? Math.round((checkedCount / totalActive) * 100) : 0;
  const allReady = totalActive > 0 && checkedCount === totalActive;

  const handleAddRule = async (e) => {
    e.preventDefault();
    const text = newText.trim();
    if (!text) return;
    setRuleError('');
    try {
      await onCreateItem({ text, category: newCategory, isActive: true });
      setNewText('');
    } catch (err) {
      setRuleError(err?.message || 'Unable to add checklist rule.');
    }
  };

  const handleCommitEdit = async (item) => {
    const draft = editingDrafts[item.id];
    if (draft === undefined) return;
    const trimmed = draft.trim();
    setEditingDrafts((prev) => {
      const next = { ...prev };
      delete next[item.id];
      return next;
    });
    if (!trimmed || trimmed === item.text) return;
    setRuleError('');
    try {
      await onUpdateItem({ id: item.id, patch: { text: trimmed } });
    } catch (err) {
      setRuleError(err?.message || 'Unable to update checklist rule.');
    }
  };

  const commitPendingEdits = async () => {
    const entries = Object.entries(editingDrafts);
    if (entries.length === 0) return;
    setEditingDrafts({});
    for (const [id, rawText] of entries) {
      const item = (items || []).find((i) => i.id === id);
      const trimmed = rawText.trim();
      if (item && trimmed && trimmed !== item.text) {
        try {
          await onUpdateItem({ id, patch: { text: trimmed } });
        } catch (err) {
          setRuleError(err?.message || 'Unable to save one or more rule edits.');
        }
      }
    }
  };

  const handleToggleCustomize = async () => {
    if (customizing) {
      await commitPendingEdits();
    }
    setCustomizing((v) => !v);
    setConfirmReset(false);
    setRuleError('');
  };

  const handleMove = async (idx, delta) => {
    const target = idx + delta;
    if (target < 0 || target >= items.length) return;
    const ids = items.map((i) => i.id);
    const [moved] = ids.splice(idx, 1);
    ids.splice(target, 0, moved);
    setRuleError('');
    try {
      await onReorderItems(ids);
    } catch (err) {
      setRuleError(err?.message || 'Unable to reorder checklist.');
    }
  };

  const handleReset = async () => {
    setRuleError('');
    try {
      await onResetDefaults();
      setConfirmReset(false);
    } catch (err) {
      setRuleError(err?.message || 'Unable to reset checklist.');
    }
  };

  return (
    <section className="nb-card" aria-label="Pre-Trade Checklist">
      <div className="nb-card-head">
        <div className="nb-card-title-group">
          <h2 className="nb-card-title">Pre-Trade Checklist</h2>
          <span
            className="nb-card-sub"
            style={{ color: allReady ? 'var(--nb-win)' : undefined }}
          >
            {isError
              ? 'Personal rules'
              : totalActive > 0
                ? allReady
                  ? `${checkedCount}/${totalActive} ready to trade`
                  : `${checkedCount}/${totalActive} completed`
                : 'No active rules'}
          </span>
        </div>

        <button
          type="button"
          className={`nb-ghost-btn${customizing ? ' is-active' : ''}`}
          disabled={isLoading || isError}
          onClick={handleToggleCustomize}
        >
          <SlidersHorizontal size={12} />
          <span>{customizing ? 'Done editing' : 'Manage rules'}</span>
        </button>
      </div>

      <div className="nb-progress-track" aria-hidden="true">
        <div
          className={`nb-progress-fill${allReady ? ' is-complete' : ''}`}
          style={{ width: `${pct}%` }}
        />
      </div>

      <div className="nb-card-body" style={{ gap: 12 }}>
        {isLoading ? (
          <div className="nb-state-msg">Loading your personal pre-market checklist...</div>
        ) : isError ? (
          <div className="nb-error-box">
            <span>{errorMessage || 'Unable to load checklist items.'}</span>
            <button type="button" className="nb-ghost-btn" onClick={onRetry}>
              <RefreshCw size={12} />
              <span>Retry</span>
            </button>
          </div>
        ) : !customizing ? (
          <>
            {activeItems.length === 0 ? (
              <div className="nb-state-msg">
                No active rules yet. Add your first pre-trade rule below.
              </div>
            ) : (
              <div className="nb-check-list">
                {activeItems.map((item) => {
                  const checked = !!checks?.[item.id];
                  return (
                    <div
                      key={item.id}
                      className={`nb-check-row${checked ? ' is-checked' : ''}`}
                    >
                      <button
                        type="button"
                        className="nb-check-toggle"
                        role="checkbox"
                        aria-checked={checked}
                        onClick={() => onToggleCheck(item.id)}
                      >
                        <span className={`nb-check-box${checked ? ' is-checked' : ''}`}>
                          {checked && <Check size={12} strokeWidth={3} />}
                        </span>
                        <span className="nb-check-text">{item.text}</span>
                      </button>
                      <span className="nb-check-cat">{item.category}</span>
                    </div>
                  );
                })}
              </div>
            )}

            <form className="nb-add-rule-form" onSubmit={handleAddRule}>
              <input
                type="text"
                className="nb-input"
                value={newText}
                onChange={(e) => setNewText(e.target.value)}
                placeholder="Add your own checklist rule (e.g. Confirm HTF bias & daily risk cap)"
                maxLength={200}
                aria-label="Add personal checklist rule"
              />
              <select
                className="nb-select"
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value)}
                aria-label="New rule category"
              >
                {CHECKLIST_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                className="nb-ghost-btn"
                disabled={isMutating || !newText.trim()}
                style={{ height: 35, padding: '0 12px', color: 'var(--accent)' }}
              >
                <Plus size={13} />
                <span>Add rule</span>
              </button>
            </form>

            {ruleError && (
              <div style={{ fontSize: 11.5, color: 'var(--nb-loss)' }}>{ruleError}</div>
            )}
          </>
        ) : (
          <>
            <div style={{ display: 'flex', flexDirection: 'column' }}>
              {(items || []).map((item, idx) => {
                const draftVal =
                  editingDrafts[item.id] !== undefined ? editingDrafts[item.id] : item.text;
                return (
                  <div key={item.id} className="nb-edit-row">
                    <input
                      type="text"
                      className="nb-input"
                      value={draftVal}
                      onChange={(e) =>
                        setEditingDrafts((prev) => ({
                          ...prev,
                          [item.id]: e.target.value,
                        }))
                      }
                      onBlur={() => handleCommitEdit(item)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          e.currentTarget.blur();
                        }
                      }}
                      maxLength={200}
                      aria-label={`Edit rule ${item.text}`}
                    />

                    <select
                      className="nb-select"
                      value={item.category}
                      onChange={(e) =>
                        onUpdateItem({
                          id: item.id,
                          patch: { category: e.target.value },
                        })
                      }
                      aria-label="Rule category"
                    >
                      {CHECKLIST_CATEGORIES.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                      <button
                        type="button"
                        className="nb-ghost-btn"
                        style={{
                          color: item.isActive ? 'var(--nb-win)' : 'var(--nb-ink-3)',
                        }}
                        onClick={() =>
                          onUpdateItem({
                            id: item.id,
                            patch: { isActive: !item.isActive },
                          })
                        }
                      >
                        {item.isActive ? 'Active' : 'Paused'}
                      </button>

                      <button
                        type="button"
                        className="nb-icon-btn"
                        disabled={idx === 0 || isMutating}
                        onClick={() => handleMove(idx, -1)}
                        aria-label="Move rule up"
                      >
                        <ArrowUp size={13} />
                      </button>

                      <button
                        type="button"
                        className="nb-icon-btn"
                        disabled={idx === items.length - 1 || isMutating}
                        onClick={() => handleMove(idx, 1)}
                        aria-label="Move rule down"
                      >
                        <ArrowDown size={13} />
                      </button>

                      <button
                        type="button"
                        className="nb-icon-btn is-danger"
                        disabled={isMutating}
                        onClick={() => onDeleteItem(item.id)}
                        aria-label={`Delete rule ${item.text}`}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            <form className="nb-add-rule-form" onSubmit={handleAddRule}>
              <input
                type="text"
                className="nb-input"
                value={newText}
                onChange={(e) => setNewText(e.target.value)}
                placeholder="Add new checklist rule (e.g. Check HTF liquidity sweep)"
                maxLength={200}
                aria-label="New checklist rule"
              />
              <select
                className="nb-select"
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value)}
                aria-label="New rule category"
              >
                {CHECKLIST_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                className="nb-ghost-btn"
                disabled={isMutating || !newText.trim()}
                style={{ height: 35, padding: '0 12px', color: 'var(--accent)' }}
              >
                <Plus size={13} />
                <span>Add rule</span>
              </button>
            </form>

            {ruleError && (
              <div style={{ fontSize: 11.5, color: 'var(--nb-loss)' }}>{ruleError}</div>
            )}

            <div className="nb-cal-legend">
              <span>Personal checklist template · Applies to every day</span>
              {!confirmReset ? (
                <button
                  type="button"
                  className="nb-ghost-btn"
                  onClick={() => setConfirmReset(true)}
                >
                  <RotateCcw size={11} />
                  <span>Reset starter defaults</span>
                </button>
              ) : (
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span>Replace custom rules?</span>
                  <button
                    type="button"
                    className="nb-ghost-btn"
                    style={{ color: 'var(--nb-loss)', borderColor: 'rgba(244,88,102,0.4)' }}
                    disabled={isMutating}
                    onClick={handleReset}
                  >
                    Confirm reset
                  </button>
                  <button
                    type="button"
                    className="nb-ghost-btn"
                    onClick={() => setConfirmReset(false)}
                  >
                    Cancel
                  </button>
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </section>
  );
}
