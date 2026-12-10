import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { computePlaybookAdherence, getBehaviorTagMeta } from '@mavrix/shared';
import { fmtDuration } from './Card';

const PAGE = 25;

function resolveTags(o, customTagById) {
  const items = [];
  for (const id of o.behaviorTags || []) {
    const meta = getBehaviorTagMeta(id);
    items.push({
      key: `b:${id}`,
      label: meta?.label || id,
      tone: meta?.tone || 'positive',
      color: null,
    });
  }
  for (const id of o.customTagIds || []) {
    const tag = customTagById?.get(id);
    if (tag) {
      items.push({
        key: `c:${id}`,
        label: tag.name,
        tone: tag.tone || 'neutral',
        color: tag.color || null,
      });
    }
  }
  return items;
}

const tagLabelList = (o, customTagById) =>
  resolveTags(o, customTagById).map((t) => t.label).join(' · ');

const COLS = [
  { id: 'date', label: 'Date', get: (o) => `${o.date} ${String(o.entryMinutes ?? 0).padStart(4, '0')}` },
  { id: 'entry', label: 'Entry', get: (o) => o.entryMinutes ?? 0 },
  { id: 'symbol', label: 'Symbol', get: (o) => o.symbol },
  { id: 'dir', label: 'Side', get: (o) => o.dir },
  { id: 'session', label: 'Session', get: (o) => o.session },
  { id: 'strategy', label: 'Strategy', get: (o) => o.__strategy },
  { id: 'adherence', label: 'Adherence', get: (o) => o.__adherence ?? -1, right: true },
  { id: 'executionScore', label: 'Score', get: (o) => o.executionScore ?? 0, right: true },
  { id: 'behaviorTags', label: 'Tags', get: (o) => o.__tagsText },
  { id: 'duration', label: 'Hold', get: (o) => o.durationMinutes ?? 0, right: true },
  { id: 'score', label: 'Result', get: (o) => o.score, right: true },
];

export default function TradesTable({ outcomes, fmt, strategyName, strategyById, customTagById }) {
  const [sort, setSort] = useState({ id: 'date', dir: -1 });
  const [page, setPage] = useState(0);
  const [query, setQuery] = useState('');

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    let list = outcomes.map((o) => {
      const strat =
        (typeof o.strategy === 'object' && o.strategy) ||
        (o.strategyId != null ? strategyById?.get(o.strategyId) : null);
      const adh = computePlaybookAdherence(strat, o.playbookChecks);
      const tags = resolveTags(o, customTagById);
      return {
        ...o,
        __strategy: strategyName(o) || '',
        __adherence: adh.total > 0 ? adh.pct : null,
        __tags: tags,
        __tagsText: tags.map((t) => t.label).join(' · '),
      };
    });
    if (q) {
      list = list.filter((o) =>
        [
          o.symbol,
          o.dir,
          o.session,
          o.__strategy,
          o.executionScore ? `${o.executionScore}/5` : '',
          o.__tagsText,
          o.notes,
          o.date,
        ]
          .join(' ')
          .toLowerCase()
          .includes(q)
      );
    }
    const col = COLS.find((c) => c.id === sort.id) || COLS[0];
    return list.sort((a, b) => {
      const av = col.get(a);
      const bv = col.get(b);
      if (av === bv) return 0;
      return (av > bv ? 1 : -1) * sort.dir;
    });
  }, [outcomes, query, sort, strategyName, strategyById, customTagById]);

  const pages = Math.max(1, Math.ceil(rows.length / PAGE));
  const cur = Math.min(page, pages - 1);
  const slice = rows.slice(cur * PAGE, cur * PAGE + PAGE);

  const toggle = (id) => {
    setSort((s) => (s.id === id ? { id, dir: -s.dir } : { id, dir: id === 'date' ? -1 : 1 }));
    setPage(0);
  };

  return (
    <div className="ax-trades">
      <div className="ax-trades-bar">
        <label className="ax-search">
          <Search size={13} />
          <input
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(0);
            }}
            placeholder="Search symbol, strategy, tag, session, notes"
            aria-label="Search trades"
          />
        </label>
        <span className="ax-trades-count">
          {rows.length} {rows.length === 1 ? 'trade' : 'trades'}
        </span>
      </div>

      <div className="ax-table-wrap">
        <table className="ax-table">
          <thead>
            <tr>
              {COLS.map((c) => (
                <th
                  key={c.id}
                  className={c.right ? 'ax-r' : ''}
                  aria-sort={sort.id === c.id ? (sort.dir === 1 ? 'ascending' : 'descending') : 'none'}
                >
                  <button type="button" onClick={() => toggle(c.id)}>
                    {c.label}
                    {sort.id === c.id && <span aria-hidden="true">{sort.dir === 1 ? ' \u25B4' : ' \u25BE'}</span>}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {slice.map((o, i) => (
              <tr key={`${o.id}-${i}`}>
                <td>{o.date}</td>
                <td>{o.entry || '-'}</td>
                <td>{o.symbol}</td>
                <td>{o.dir}</td>
                <td>{o.session}</td>
                <td>{o.__strategy || '-'}</td>
                <td className={`ax-r ${o.__adherence != null && o.__adherence >= 80 ? 'pos' : o.__adherence != null && o.__adherence < 50 ? 'neg' : ''}`}>
                  {o.__adherence != null ? `${o.__adherence}%` : '-'}
                </td>
                <td className={`ax-r ${o.executionScore >= 4 ? 'pos' : o.executionScore && o.executionScore <= 2 ? 'neg' : ''}`}>
                  {o.executionScore ? `${o.executionScore}/5` : '-'}
                </td>
                <td title={tagLabelList(o, customTagById) || undefined}>
                  {o.__tags.length ? (
                    o.__tags.map((t, idx) => {
                      const cls = t.tone === 'mistake' ? 'neg' : t.tone === 'positive' ? 'pos' : '';
                      return (
                        <span key={t.key}>
                          {idx > 0 && ' · '}
                          <span
                            className={cls}
                            style={t.color ? { color: t.color, fontWeight: 600 } : undefined}
                          >
                            {t.label}
                          </span>
                        </span>
                      );
                    })
                  ) : (
                    '-'
                  )}
                </td>
                <td className="ax-r">{fmtDuration(o.durationMinutes)}</td>
                <td className={`ax-r ${o.score > 0 ? 'pos' : o.score < 0 ? 'neg' : ''}`}>
                  {fmt(o.score)}
                </td>
              </tr>
            ))}
            {slice.length === 0 && (
              <tr>
                <td colSpan={COLS.length} className="ax-table-empty">No trades match your search.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="ax-pager">
        <button type="button" disabled={cur === 0} onClick={() => setPage(cur - 1)}>Previous</button>
        <span>Page {cur + 1} of {pages}</span>
        <button type="button" disabled={cur >= pages - 1} onClick={() => setPage(cur + 1)}>Next</button>
      </div>
    </div>
  );
}
