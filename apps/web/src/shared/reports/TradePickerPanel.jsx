import { useMemo, useState } from 'react';
import { Check, ChevronDown, ChevronUp, Search } from 'lucide-react';
import { computeRealizedR } from '@mavrix/shared';

function netPnlOf(trade) {
  if (trade?.netPnl != null && Number.isFinite(Number(trade.netPnl))) {
    return +Number(trade.netPnl).toFixed(2);
  }
  const gross = Number(trade?.pnl) || 0;
  const rawComm = Number(trade?.commission);
  const comm = Number.isFinite(rawComm) && rawComm > 0 ? rawComm : 0;
  return +(gross - comm).toFixed(2);
}

function fmtMoneyCompact(val, currency = 'USD') {
  const num = Number(val) || 0;
  const abs = Math.abs(num);
  const formatted = abs.toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  const sym = currency === 'EUR' ? '€' : currency === 'GBP' ? '£' : '$';
  if (num > 0) return `+${sym}${formatted}`;
  if (num < 0) return `-${sym}${formatted}`;
  return `${sym}0.00`;
}

function directionOf(trade) {
  const raw = trade?.direction ?? trade?.dir;
  return typeof raw === 'string' && raw.trim() ? raw.trim() : '';
}

function strategyOf(trade) {
  if (typeof trade?.strategy?.name === 'string' && trade.strategy.name.trim()) {
    return trade.strategy.name.trim();
  }
  if (typeof trade?.strategyName === 'string' && trade.strategyName.trim()) {
    return trade.strategyName.trim();
  }
  return '';
}

function entryTimeOf(trade) {
  return trade?.entryTime || trade?.entry || '';
}

export default function TradePickerPanel({
  isOpenList = false,
  onToggleList,
  selectedIds = [],
  onChangeSelectedIds,
  accounts = [],
  activeAccountId = '',
  onChangeAccountId,
  trades = [],
  tradesLoading = false,
  currency = 'USD',
}) {
  const [query, setQuery] = useState('');
  const [outcome, setOutcome] = useState('all'); // 'all' | 'win' | 'loss'

  const liveAccounts = useMemo(
    () => (accounts || []).filter((a) => a && a.type !== 'Backtest'),
    [accounts]
  );

  const selectedSet = useMemo(() => new Set(selectedIds || []), [selectedIds]);

  const sortedTrades = useMemo(() => {
    return [...(trades || [])]
      .filter((t) => t && t.id)
      .sort((a, b) => {
        const d = String(b.date || '').localeCompare(String(a.date || ''));
        if (d !== 0) return d;
        return String(entryTimeOf(b)).localeCompare(String(entryTimeOf(a)));
      });
  }, [trades]);

  const filteredTrades = useMemo(() => {
    const q = query.trim().toLowerCase();
    return sortedTrades.filter((t) => {
      const net = netPnlOf(t);
      if (outcome === 'win' && net <= 0) return false;
      if (outcome === 'loss' && net >= 0) return false;
      if (!q) return true;
      const hay = [
        t.symbol,
        directionOf(t),
        strategyOf(t),
        String(t.date || '').slice(0, 10),
        t.notes,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [sortedTrades, query, outcome]);

  const toggleTrade = (id) => {
    const next = new Set(selectedSet);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    onChangeSelectedIds?.([...next]);
  };

  const handleSelectVisible = () => {
    const next = new Set(selectedSet);
    for (const t of filteredTrades) {
      next.add(t.id);
    }
    onChangeSelectedIds?.([...next]);
  };

  const handleSelectLast5 = () => {
    const recentIds = sortedTrades.slice(0, 5).map((t) => t.id);
    onChangeSelectedIds?.(recentIds);
  };

  const count = selectedIds.length;
  const countLabel =
    count === 0
      ? 'No trades selected'
      : `${count} ${count === 1 ? 'trade' : 'trades'} selected`;
  const modeHint =
    count === 0
      ? 'Pick 1 trade for a breakdown card or 2+ for a report'
      : count === 1
        ? 'Single-Trade Breakdown'
        : 'Multi-Trade Report';

  return (
    <div className="rc-picker-panel">
      <div className="rc-picker-summary">
        <div className="rc-picker-summary-meta">
          <span className="rc-picker-summary-count">{countLabel}</span>
          <span className="rc-picker-summary-mode">· {modeHint}</span>
        </div>

        <div className="rc-picker-actions">
          {count > 0 && (
            <button
              type="button"
              className="rc-mini-btn"
              onClick={() => onChangeSelectedIds?.([])}
            >
              Clear
            </button>
          )}
          <button
            type="button"
            className="rc-mini-btn"
            aria-expanded={isOpenList}
            onClick={onToggleList}
          >
            <span>{isOpenList ? 'Hide list' : 'Change trades'}</span>
            {isOpenList ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
          </button>
        </div>
      </div>

      {isOpenList && (
        <div className="rc-picker-body">
          <div className="rc-picker-toolbar">
            <div className="rc-picker-filters">
              {liveAccounts.length > 1 && (
                <select
                  aria-label="Account for trade picker"
                  className="rc-picker-select"
                  value={activeAccountId || ''}
                  onChange={(e) => onChangeAccountId?.(e.target.value)}
                >
                  {liveAccounts.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.name}
                    </option>
                  ))}
                </select>
              )}

              <div className="rc-picker-search-wrap">
                <Search size={14} className="rc-picker-search-icon" aria-hidden="true" />
                <input
                  type="search"
                  aria-label="Search trades"
                  className="rc-picker-search"
                  placeholder="Search symbol, strategy, date..."
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
              </div>

              <div className="rc-seg" role="group" aria-label="Filter trade outcome">
                {[
                  { id: 'all', label: 'All' },
                  { id: 'win', label: 'Wins' },
                  { id: 'loss', label: 'Losses' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    className={`rc-seg-btn${outcome === opt.id ? ' is-active' : ''}`}
                    aria-pressed={outcome === opt.id}
                    onClick={() => setOutcome(opt.id)}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="rc-picker-actions">
              <button
                type="button"
                className="rc-mini-btn"
                disabled={filteredTrades.length === 0}
                onClick={handleSelectVisible}
              >
                Select visible
              </button>
              <button
                type="button"
                className="rc-mini-btn"
                disabled={sortedTrades.length === 0}
                onClick={handleSelectLast5}
              >
                Last 5
              </button>
            </div>
          </div>

          <div
            className="rc-picker-list"
            role="listbox"
            aria-label="Selectable trades"
            aria-multiselectable="true"
          >
            {tradesLoading && sortedTrades.length === 0 ? (
              <div className="rc-picker-empty">Loading trades...</div>
            ) : filteredTrades.length === 0 ? (
              <div className="rc-picker-empty">
                {sortedTrades.length === 0
                  ? 'No trades found in this account.'
                  : 'No trades match your current filter.'}
              </div>
            ) : (
              filteredTrades.map((t) => {
                const isSelected = selectedSet.has(t.id);
                const net = netPnlOf(t);
                const dir = directionOf(t);
                const dirLower = dir.toLowerCase();
                const sideClass =
                  dirLower === 'long'
                    ? ' is-long'
                    : dirLower === 'short'
                      ? ' is-short'
                      : '';
                const strat = strategyOf(t);
                const rVal = computeRealizedR(t);
                const rLabel =
                  rVal != null && Number.isFinite(rVal)
                    ? `${rVal > 0 ? '+' : ''}${rVal.toFixed(2)}R`
                    : '—';
                const pnlClass = net > 0 ? 'is-win' : net < 0 ? 'is-loss' : '';

                return (
                  <button
                    key={t.id}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    className={`rc-picker-row${isSelected ? ' is-selected' : ''}`}
                    onClick={() => toggleTrade(t.id)}
                  >
                    <span className="rc-picker-check" aria-hidden="true">
                      {isSelected && <Check size={11} strokeWidth={3} />}
                    </span>
                    <span className="rc-picker-date">
                      {String(t.date || '').slice(0, 10) || '—'}
                    </span>
                    <span className="rc-picker-sym">
                      {String(t.symbol || '—').toUpperCase()}
                    </span>
                    <span className={`rc-picker-side${sideClass}`}>
                      {dir || '—'}
                    </span>
                    <span className="rc-picker-strat">{strat || 'No strategy'}</span>
                    <span className="rc-picker-r">{rLabel}</span>
                    <span className={`rc-picker-pnl ${pnlClass}`}>
                      {fmtMoneyCompact(net, currency)}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
