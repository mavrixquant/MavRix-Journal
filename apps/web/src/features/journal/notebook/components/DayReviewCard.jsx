import { Link } from 'react-router-dom';
import { ArrowUpRight } from 'lucide-react';
import { getBehaviorTagMeta } from '@mavrix/shared';
import { fmtMoney, toneColor } from '@/features/dashboard/components/viz/format';

export default function DayReviewCard({
  date,
  dayTrades,
  eodReview,
  lessons,
  disciplineRating,
  onChange,
}) {
  return (
    <section className="nb-card" aria-label="Session Trades and End of Day Review">
      <div className="nb-card-head">
        <div className="nb-card-title-group">
          <h2 className="nb-card-title">Session Trades &amp; Review</h2>
          <span className="nb-card-sub">
            {dayTrades.length} {dayTrades.length === 1 ? 'trade' : 'trades'} across Live &amp; Demo on {date}
          </span>
        </div>

        <Link
          to="/journal/logs"
          className="nb-ghost-btn"
          style={{ textDecoration: 'none' }}
        >
          <span>Trade logs</span>
          <ArrowUpRight size={12} />
        </Link>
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
            No Live or Demo trades logged on {date}.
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
                  <th>Score</th>
                  <th>Behavior</th>
                  <th>Notes</th>
                  <th className="is-right">Net P&amp;L</th>
                </tr>
              </thead>
              <tbody>
                {dayTrades.map((t) => {
                  const dir = String(t.direction || '').toLowerCase();
                  const isLong = dir === 'long' || dir === 'buy';
                  const tags = Array.isArray(t.behaviorTags) ? t.behaviorTags : [];
                  const metas = tags.map((id) => getBehaviorTagMeta(id) || { id, label: id, tone: 'positive' });
                  const score = t.executionScore;
                  return (
                    <tr key={t.id}>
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
                          maxWidth: 210,
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          fontFamily: 'var(--nb-mono)',
                          fontSize: 11,
                        }}
                        title={metas.map((m) => m.label).join(', ')}
                      >
                        {metas.length === 0 ? (
                          <span style={{ color: 'var(--nb-ink-3)' }}>—</span>
                        ) : (
                          metas.map((m, i) => (
                            <span key={m.id}>
                              {i > 0 && <span style={{ color: 'var(--nb-ink-3)' }}> · </span>}
                              <span
                                style={{
                                  color: m.tone === 'mistake' ? 'var(--nb-loss)' : 'var(--nb-win)',
                                  fontWeight: 600,
                                }}
                              >
                                {m.label}
                              </span>
                            </span>
                          ))
                        )}
                      </td>
                      <td
                        style={{
                          maxWidth: 240,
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
            <span className="nb-card-sub">
              {disciplineRating ? `${disciplineRating} / 5` : 'Unrated'}
            </span>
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
            <label htmlFor="nb-eod-review" className="nb-label">
              End-of-Day Reflection
            </label>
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
