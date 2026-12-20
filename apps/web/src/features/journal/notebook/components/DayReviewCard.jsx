import { Link } from 'react-router-dom';
import { ArrowUpRight } from 'lucide-react';
import { computePlaybookAdherence, getBehaviorTagMeta } from '@mavrix/shared';
import { fmtMoney, toneColor } from '@/features/dashboard/components/viz/format';
import VoiceNoteButton from '@/shared/pwa/VoiceNoteButton';

function resolveTagToneColor(tone) {
  if (tone === 'mistake') return 'var(--nb-loss)';
  if (tone === 'neutral') return 'var(--nb-ink-2)';
  return 'var(--nb-win)';
}

function resolveScopeLabel(scope, accounts) {
  if (!scope || scope === 'live_demo') return 'Live & Demo';
  if (scope === 'all') return 'All accounts';
  const match = accounts.find((a) => a.id === scope);
  return match ? match.name : 'Selected account';
}

export default function DayReviewCard({
  date,
  dayTrades,
  scope = 'live_demo',
  onScopeChange,
  accounts = [],
  avgTradeScore = null,
  userTagMap = new Map(),
  onSelectTrade,
  eodReview,
  lessons,
  disciplineRating,
  onChange,
}) {
  const scopeLabel = resolveScopeLabel(scope, accounts);

  return (
    <section className="nb-card" aria-label="Session Trades and End of Day Review">
      <div className="nb-card-head">
        <div className="nb-card-title-group">
          <h2 className="nb-card-title">Session Trades &amp; Review</h2>
          <span className="nb-card-sub">
            {dayTrades.length} {dayTrades.length === 1 ? 'trade' : 'trades'} · {scopeLabel} · {date}
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          {onScopeChange && (
            <select
              className="nb-scope-select"
              value={scope}
              onChange={(e) => onScopeChange(e.target.value)}
              aria-label="Notebook trades account scope"
            >
              <option value="live_demo">Live &amp; Demo</option>
              <option value="all">All accounts</option>
              {accounts.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {acc.name} ({acc.type})
                </option>
              ))}
            </select>
          )}

          <Link
            to="/journal/logs"
            className="nb-ghost-btn"
            style={{ textDecoration: 'none' }}
          >
            <span>Trade logs</span>
            <ArrowUpRight size={12} />
          </Link>
        </div>
      </div>

      <div className="nb-card-body">
        {dayTrades.length === 0 ? (
          <div
            style={{
              padding: '12px 14px',
              borderRadius: 10,
              border: '1px dashed var(--nb-line)',
              fontSize: 12.5,
              color: 'var(--nb-ink-3)',
            }}
          >
            No trades logged in {scopeLabel} on {date}.
          </div>
        ) : (
          <div className="nb-trades-table-wrap">
            <table className="nb-trades-table">
              <thead>
                <tr>
                  <th>Time</th>
                  <th>Account</th>
                  <th>Symbol</th>
                  <th>Side</th>
                  <th>Strategy</th>
                  <th>Adherence</th>
                  <th>Score</th>
                  <th>Tags</th>
                  <th>Notes</th>
                  <th className="is-right">Net P&amp;L</th>
                </tr>
              </thead>
              <tbody>
                {dayTrades.map((t) => {
                  const dir = String(t.direction || '').toLowerCase();
                  const isLong = dir === 'long' || dir === 'buy';
                  const bTags = Array.isArray(t.behaviorTags) ? t.behaviorTags : [];
                  const cTags = Array.isArray(t.customTagIds) ? t.customTagIds : [];
                  const tagItems = [
                    ...bTags.map((id) => {
                      const meta = getBehaviorTagMeta(id);
                      return {
                        key: `b:${id}`,
                        label: meta?.label || id,
                        color: resolveTagToneColor(meta?.tone || 'positive'),
                      };
                    }),
                    ...cTags
                      .map((id) => {
                        const tag = userTagMap.get(id);
                        if (!tag) return null;
                        return {
                          key: `c:${id}`,
                          label: tag.name,
                          color: tag.color || resolveTagToneColor(tag.tone),
                        };
                      })
                      .filter(Boolean),
                  ];
                  const adh = computePlaybookAdherence(t.strategy, t.playbookChecks);
                  const score = t.executionScore;
                  return (
                    <tr
                      key={t.id}
                      className={onSelectTrade ? 'nb-trade-row' : undefined}
                      tabIndex={onSelectTrade ? 0 : undefined}
                      onClick={() => onSelectTrade?.(t)}
                      onKeyDown={(e) => {
                        if (onSelectTrade && (e.key === 'Enter' || e.key === ' ')) {
                          e.preventDefault();
                          onSelectTrade(t);
                        }
                      }}
                      title={onSelectTrade ? 'Click to review tags, playbook adherence, and notes' : undefined}
                    >
                      <td style={{ fontFamily: 'var(--nb-mono)', color: 'var(--nb-ink-2)' }}>
                        {t.entryTime || '—'}
                      </td>
                      <td style={{ color: 'var(--nb-ink-2)' }}>
                        {t.accountName || '—'}
                      </td>
                      <td style={{ fontFamily: 'var(--nb-mono)', fontWeight: 600 }}>
                        {t.symbol || '—'}
                      </td>
                      <td
                        style={{
                          fontFamily: 'var(--nb-mono)',
                          color: isLong ? 'var(--nb-win)' : 'var(--nb-loss)',
                          textTransform: 'uppercase',
                          fontSize: 11,
                          fontWeight: 600,
                        }}
                      >
                        {t.direction || '—'}
                      </td>
                      <td style={{ color: 'var(--nb-ink-2)' }}>{t.strategyName || '—'}</td>
                      <td
                        style={{
                          fontFamily: 'var(--nb-mono)',
                          fontWeight: 600,
                          color:
                            adh.pct == null
                              ? 'var(--nb-ink-3)'
                              : adh.pct >= 80
                                ? 'var(--nb-win)'
                                : adh.pct >= 50
                                  ? 'var(--accent)'
                                  : 'var(--nb-loss)',
                        }}
                      >
                        {adh.pct != null ? `${adh.pct}%` : '—'}
                      </td>
                      <td
                        style={{
                          fontFamily: 'var(--nb-mono)',
                          fontWeight: 700,
                          color:
                            score == null
                              ? 'var(--nb-ink-3)'
                              : score >= 4
                                ? 'var(--nb-win)'
                                : score <= 2
                                  ? 'var(--nb-loss)'
                                  : 'var(--nb-ink-1)',
                        }}
                      >
                        {score != null ? `${score}/5` : '—'}
                      </td>
                      <td
                        style={{
                          maxWidth: 220,
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          fontFamily: 'var(--nb-mono)',
                          fontSize: 11,
                        }}
                        title={tagItems.map((m) => m.label).join(', ')}
                      >
                        {tagItems.length === 0 ? (
                          <span style={{ color: 'var(--nb-ink-3)' }}>—</span>
                        ) : (
                          tagItems.map((m, i) => (
                            <span key={m.key}>
                              {i > 0 && <span style={{ color: 'var(--nb-ink-3)' }}> · </span>}
                              <span style={{ color: m.color, fontWeight: 600 }}>
                                {m.label}
                              </span>
                            </span>
                          ))
                        )}
                      </td>
                      <td
                        style={{
                          maxWidth: 220,
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          color: 'var(--nb-ink-2)',
                        }}
                        title={t.notes || ''}
                      >
                        {t.notes || '—'}
                      </td>
                      <td
                        className="is-right"
                        style={{ color: toneColor(t.netPnl), fontWeight: 700 }}
                      >
                        {fmtMoney(t.netPnl)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        <div className="nb-field-group">
          <div className="nb-label-row">
            <span className="nb-label">Execution Discipline</span>
            <div className="nb-review-scores">
              <span className="nb-card-sub">
                Day rating: {disciplineRating ? `${disciplineRating} / 5` : 'Unrated'}
              </span>
              {avgTradeScore != null && (
                <span className="nb-card-sub" style={{ color: 'var(--nb-ink-2)' }}>
                  · Avg trade score: {avgTradeScore.toFixed(2)} / 5
                </span>
              )}
            </div>
          </div>
          <div className="nb-rating-row" role="group" aria-label="Execution discipline rating">
            {[1, 2, 3, 4, 5].map((n) => {
              const active = disciplineRating === n;
              return (
                <button
                  key={n}
                  type="button"
                  aria-pressed={active}
                  className={`nb-rating-btn${active ? ' is-active' : ''}`}
                  onClick={() => onChange({ disciplineRating: active ? null : n })}
                >
                  {n}
                </button>
              );
            })}
          </div>
        </div>

        <div className="nb-review-grid">
          <div className="nb-field-group">
            <div className="nb-label-row">
              <label htmlFor="nb-eod-review" className="nb-label">
                End-of-Day Reflection
              </label>
              <VoiceNoteButton
                onTranscript={(txt) =>
                  onChange({ eodReview: eodReview ? `${eodReview} ${txt}` : txt })
                }
              />
            </div>
            <textarea
              id="nb-eod-review"
              className="nb-textarea"
              rows={4}
              value={eodReview}
              onChange={(e) => onChange({ eodReview: e.target.value })}
              placeholder="Did you follow your morning plan? How were entries, management, and emotional control?"
              maxLength={10000}
            />
          </div>

          <div className="nb-field-group">
            <label htmlFor="nb-lessons" className="nb-label">
              Key Lessons &amp; Adjustments
            </label>
            <textarea
              id="nb-lessons"
              className="nb-textarea"
              rows={4}
              value={lessons}
              onChange={(e) => onChange({ lessons: e.target.value })}
              placeholder="One adjustment to carry into the next trading session..."
              maxLength={5000}
            />
          </div>
        </div>
      </div>
    </section>
  );
}
