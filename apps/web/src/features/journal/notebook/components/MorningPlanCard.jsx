import { useState } from 'react';
import {
  TrendingUp,
  TrendingDown,
  Minus,
  MoveHorizontal,
  Plus,
  X,
} from 'lucide-react';
import VoiceNoteButton from '@/shared/pwa/VoiceNoteButton';

const BIAS_OPTIONS = [
  { id: 'bullish', label: 'Bullish', Icon: TrendingUp },
  { id: 'bearish', label: 'Bearish', Icon: TrendingDown },
  { id: 'neutral', label: 'Neutral', Icon: Minus },
  { id: 'range', label: 'Range', Icon: MoveHorizontal },
];

const REGIME_OPTIONS = [
  'Trend · High Vol',
  'Trend · Low Vol',
  'Range · High Vol',
  'Range · Low Vol',
];

const REGIME_RE = /^\[Regime:\s*([^\]]+)\]\n?/;

function parseMorningPlanRegime(text = '') {
  const m = String(text || '').match(REGIME_RE);
  return {
    regime: m ? m[1].trim() : '',
    body: m ? String(text || '').replace(REGIME_RE, '') : String(text || ''),
  };
}

function makeId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID().slice(0, 12);
  }
  return `lvl_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

export default function MorningPlanCard({
  bias,
  watchlist,
  keyLevels,
  morningPlan,
  onChange,
}) {
  const [tickerInput, setTickerInput] = useState('');
  const [draftSymbol, setDraftSymbol] = useState('');
  const [draftLabel, setDraftLabel] = useState('');
  const [draftPrice, setDraftPrice] = useState('');
  const [draftNote, setDraftNote] = useState('');
  const [levelError, setLevelError] = useState('');

  const { regime: activeRegime, body: planBody } = parseMorningPlanRegime(morningPlan);

  const handleSelectRegime = (label) => {
    const nextRegime = activeRegime === label ? '' : label;
    const prefix = nextRegime ? `[Regime: ${nextRegime}]\n` : '';
    onChange({ morningPlan: `${prefix}${planBody}` });
  };

  const handlePlanBodyChange = (nextBody) => {
    const prefix = activeRegime ? `[Regime: ${activeRegime}]\n` : '';
    onChange({ morningPlan: `${prefix}${nextBody}` });
  };

  const handleAddTicker = (e) => {
    e.preventDefault();
    const cleaned = tickerInput.trim().toUpperCase().slice(0, 20);
    if (!cleaned) return;
    if (!watchlist.includes(cleaned) && watchlist.length < 20) {
      onChange({ watchlist: [...watchlist, cleaned] });
    }
    setTickerInput('');
  };

  const handleRemoveTicker = (sym) => {
    onChange({ watchlist: watchlist.filter((s) => s !== sym) });
  };

  const handleAddLevel = (e) => {
    e.preventDefault();
    const label = draftLabel.trim().slice(0, 80);
    const price = draftPrice.trim().slice(0, 32);
    if (!label || !price) {
      setLevelError('Enter both a level label and price.');
      return;
    }
    setLevelError('');
    const next = [
      ...keyLevels,
      {
        id: makeId(),
        symbol: draftSymbol.trim().toUpperCase().slice(0, 20),
        label,
        price,
        note: draftNote.trim().slice(0, 240),
      },
    ];
    onChange({ keyLevels: next });
    setDraftLabel('');
    setDraftPrice('');
    setDraftNote('');
  };

  const handleUpdateLevel = (id, field, value) => {
    const next = keyLevels.map((lvl) =>
      lvl.id === id ? { ...lvl, [field]: value } : lvl
    );
    onChange({ keyLevels: next });
  };

  const handleRemoveLevel = (id) => {
    onChange({ keyLevels: keyLevels.filter((lvl) => lvl.id !== id) });
  };

  return (
    <section className="nb-card" aria-label="Morning Plan">
      <div className="nb-card-head">
        <div className="nb-card-title-group">
          <h2 className="nb-card-title">Morning Plan</h2>
          <span className="nb-card-sub">Bias, market regime, focus symbols &amp; key price levels</span>
        </div>
      </div>

      <div className="nb-card-body">
        <div className="nb-field-group">
          <div className="nb-label-row">
            <span className="nb-label">Market Bias</span>
            {bias && (
              <button
                type="button"
                className="nb-ghost-btn"
                onClick={() => onChange({ bias: '' })}
              >
                Clear
              </button>
            )}
          </div>
          <div className="nb-bias-grid" role="group" aria-label="Directional bias">
            {BIAS_OPTIONS.map(({ id, label, Icon }) => {
              const active = bias === id;
              return (
                <button
                  key={id}
                  type="button"
                  aria-pressed={active}
                  className={`nb-bias-btn${active ? ` is-${id}` : ''}`}
                  onClick={() => onChange({ bias: active ? '' : id })}
                >
                  <Icon size={14} />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="nb-field-group">
          <div className="nb-label-row">
            <span className="nb-label">Daily Market Regime</span>
            {activeRegime && (
              <button
                type="button"
                className="nb-ghost-btn"
                onClick={() => handleSelectRegime(activeRegime)}
              >
                Clear
              </button>
            )}
          </div>
          <div className="nb-bias-grid" role="group" aria-label="Daily market regime">
            {REGIME_OPTIONS.map((reg) => {
              const active = activeRegime === reg;
              return (
                <button
                  key={reg}
                  type="button"
                  aria-pressed={active}
                  className={`nb-bias-btn${active ? ' is-range' : ''}`}
                  onClick={() => handleSelectRegime(reg)}
                >
                  <span>{reg}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="nb-field-group">
          <div className="nb-label-row">
            <span className="nb-label">Focus Watchlist</span>
            <span className="nb-card-sub">{watchlist.length} / 20</span>
          </div>
          <div className="nb-watchlist-bar">
            {watchlist.map((sym) => (
              <span key={sym} className="nb-symbol-chip">
                <span>{sym}</span>
                <button
                  type="button"
                  className="nb-chip-del"
                  onClick={() => handleRemoveTicker(sym)}
                  aria-label={`Remove ${sym}`}
                >
                  <X size={12} />
                </button>
              </span>
            ))}

            <form className="nb-watchlist-form" onSubmit={handleAddTicker}>
              <input
                type="text"
                className="nb-input"
                style={{ width: 120, height: 30, fontSize: 12 }}
                value={tickerInput}
                onChange={(e) => setTickerInput(e.target.value)}
                placeholder="Add ticker (NQ)"
                maxLength={20}
                aria-label="Add focus symbol"
              />
              <button type="submit" className="nb-ghost-btn">
                <Plus size={12} />
                <span>Add</span>
              </button>
            </form>
          </div>
        </div>

        <div className="nb-field-group">
          <div className="nb-label-row">
            <span className="nb-label">Key Price Levels</span>
            <span className="nb-card-sub">{keyLevels.length} levels</span>
          </div>

          {keyLevels.length > 0 && (
            <div className="nb-levels-list">
              {keyLevels.map((lvl) => (
                <div key={lvl.id} className="nb-level-row">
                  <input
                    type="text"
                    className="nb-input"
                    value={lvl.symbol || ''}
                    onChange={(e) =>
                      handleUpdateLevel(lvl.id, 'symbol', e.target.value.toUpperCase())
                    }
                    placeholder="Symbol"
                    maxLength={20}
                    aria-label="Level symbol"
                  />
                  <input
                    type="text"
                    className="nb-input"
                    value={lvl.label || ''}
                    onChange={(e) => handleUpdateLevel(lvl.id, 'label', e.target.value)}
                    placeholder="Label (PDH / ONH)"
                    maxLength={80}
                    aria-label="Level label"
                  />
                  <input
                    type="text"
                    className="nb-input"
                    style={{ fontFamily: 'var(--nb-mono)' }}
                    value={lvl.price || ''}
                    onChange={(e) => handleUpdateLevel(lvl.id, 'price', e.target.value)}
                    placeholder="Price"
                    maxLength={32}
                    aria-label="Level price"
                  />
                  <input
                    type="text"
                    className="nb-input"
                    value={lvl.note || ''}
                    onChange={(e) => handleUpdateLevel(lvl.id, 'note', e.target.value)}
                    placeholder="Reaction / trigger note"
                    maxLength={240}
                    aria-label="Level note"
                  />
                  <button
                    type="button"
                    className="nb-icon-btn is-danger"
                    onClick={() => handleRemoveLevel(lvl.id)}
                    aria-label={`Remove level ${lvl.label}`}
                  >
                    <X size={14} />
                  </button>
                </div>
              ))}
            </div>
          )}

          <form className="nb-level-row" onSubmit={handleAddLevel}>
            <input
              type="text"
              className="nb-input"
              value={draftSymbol}
              onChange={(e) => setDraftSymbol(e.target.value)}
              placeholder="NQ"
              maxLength={20}
              aria-label="New level symbol"
            />
            <input
              type="text"
              className="nb-input"
              value={draftLabel}
              onChange={(e) => setDraftLabel(e.target.value)}
              placeholder="Level label (e.g. PDH)"
              maxLength={80}
              aria-label="New level label"
            />
            <input
              type="text"
              className="nb-input"
              style={{ fontFamily: 'var(--nb-mono)' }}
              value={draftPrice}
              onChange={(e) => setDraftPrice(e.target.value)}
              placeholder="Price"
              maxLength={32}
              aria-label="New level price"
            />
            <input
              type="text"
              className="nb-input"
              value={draftNote}
              onChange={(e) => setDraftNote(e.target.value)}
              placeholder="Note (optional)"
              maxLength={240}
              aria-label="New level note"
            />
            <button
              type="submit"
              className="nb-ghost-btn"
              title="Add price level"
              aria-label="Add price level"
              style={{
                height: 35,
                padding: '0 10px',
                color: 'var(--accent)',
                justifyContent: 'center',
              }}
            >
              <Plus size={13} />
              <span>Add</span>
            </button>
          </form>
          {levelError && (
            <span style={{ fontSize: 11.5, color: 'var(--nb-loss)' }}>{levelError}</span>
          )}
        </div>

        <div className="nb-field-group">
          <div className="nb-label-row">
            <label htmlFor="nb-morning-plan" className="nb-label">
              Session Gameplan &amp; Scenarios
            </label>
            <VoiceNoteButton
              onTranscript={(txt) =>
                handlePlanBodyChange(planBody ? `${planBody} ${txt}` : txt)
              }
            />
          </div>
          <textarea
            id="nb-morning-plan"
            className="nb-textarea"
            rows={4}
            value={planBody}
            onChange={(e) => handlePlanBodyChange(e.target.value)}
            placeholder="Outline your primary thesis, A+ setup criteria, liquidity targets, and what invalidates the bias..."
            maxLength={10000}
          />
        </div>
      </div>
    </section>
  );
}
