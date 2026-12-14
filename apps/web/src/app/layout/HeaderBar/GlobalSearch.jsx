import { useState, useMemo, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search, X } from 'lucide-react';
import { Command } from 'cmdk';
import { Dialog, DialogContent } from '@/shared/ui/dialog';
import { useHotkey } from '@/shared/hooks/useHotkey';
import { useJournalSearch } from '@/shared/api/proFeatures';
import { useAppContext, actions } from '@/app/providers/AppProvider';
import { tradeNetAmount } from '@mavrix/shared';

const PAGE_INDEX = [
  { id: '/journal', title: 'Dashboard', category: 'Journal', path: '/journal', description: 'Track open positions, daily P&L and recent performance' },
  { id: '/journal/logs', title: 'Trade Logs', category: 'Journal', path: '/journal/logs', description: 'View and manage your trade history' },
  { id: '/journal/analyse', title: 'Analyse', category: 'Journal', path: '/journal/analyse', description: 'Analyze trading performance with detailed metrics and reports' },
  { id: '/journal/notebook', title: 'Notebook', category: 'Journal', path: '/journal/notebook', description: 'Daily pre-market plan, checklists and EOD review' },
  { id: '/utilities/chart', title: 'Chart', category: 'Markets', path: '/utilities/chart', description: 'Real-time market chart with technical analysis' },
  { id: '/utilities/sessions', title: 'Sessions', category: 'Markets', path: '/utilities/sessions', description: 'View market trading hours and session times' },
  { id: '/utilities/calendar', title: 'Economic Calendar', category: 'Markets', path: '/utilities/calendar', description: 'Economic releases and high-impact news' },
  { id: '/utilities/macro', title: 'Currency & Macro', category: 'Markets', path: '/utilities/macro', description: 'Automated 8-currency relative strength & cross-asset Pearson correlations' },
  { id: '/backtester', title: 'Backtester', category: 'Quant & Tools', path: '/backtester', description: 'Replay market history, place simulated trades, and analyze sessions' },
  { id: '/journal/monte-carlo', title: 'Monte Carlo', category: 'Quant & Tools', path: '/journal/monte-carlo', description: 'Simulate 1,000+ trade sequences for Risk of Ruin, drawdowns and prop challenge odds' },
  { id: '/utilities/gex', title: 'GEX Levels', category: 'Quant & Tools', path: '/utilities/gex', description: 'Gamma exposure levels and market maker positioning' },
  { id: '/utilities/calculators', title: 'Calculators', category: 'Quant & Tools', path: '/utilities/calculators', description: 'Access all trading calculators and tools' },
  { id: '/manage/accounts', title: 'Accounts', category: 'Workspace', path: '/manage/accounts', description: 'Manage trading accounts and balances' },
  { id: '/manage/strategies', title: 'Playbooks & Strategies', category: 'Workspace', path: '/manage/strategies', description: 'Create and manage trading playbooks and rule adherence' },
  { id: '/personal/chats', title: 'Chats', category: 'Workspace', path: '/personal/chats', description: 'Direct messages, channels and discussions' },
];

function snippet(text, maxLen = 88) {
  const s = String(text || '').replace(/\s+/g, ' ').trim();
  if (!s) return '';
  return s.length > maxLen ? `${s.slice(0, maxLen - 1)}…` : s;
}

function fmtSignedUsd(val) {
  const n = Number(val) || 0;
  const abs = Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${n >= 0 ? '+' : '-'}$${abs}`;
}

function GlobalSearchDialog({ open, onOpenChange }) {
  const navigate = useNavigate();
  const { dispatch } = useAppContext();
  const [search, setSearch] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');

  useEffect(() => {
    const t = setTimeout(() => setDebouncedQuery(search.trim()), 220);
    return () => clearTimeout(t);
  }, [search]);

  const { data: liveResults, isFetching } = useJournalSearch(open ? debouncedQuery : '');

  const filteredPages = useMemo(() => {
    if (!search.trim()) return PAGE_INDEX;
    const q = search.toLowerCase();
    return PAGE_INDEX.filter((page) =>
      page.title.toLowerCase().includes(q) ||
      page.description.toLowerCase().includes(q) ||
      page.category.toLowerCase().includes(q)
    );
  }, [search]);

  const groupedPages = useMemo(() => {
    const m = new Map();
    filteredPages.forEach((page) => {
      if (!m.has(page.category)) m.set(page.category, []);
      m.get(page.category).push(page);
    });
    return [...m.entries()];
  }, [filteredPages]);

  const handleSelectPath = (path) => {
    onOpenChange(false);
    setSearch('');
    navigate(path);
  };

  const handleSelectTrade = (trade) => {
    const isBt = trade.account?.type === 'Backtest';
    if (trade.accountId) {
      dispatch({
        type: actions.SET_DASHBOARD_ACCOUNT_ID,
        payload: {
          dashboardType: isBt ? 'backtester' : 'journal',
          accountId: trade.accountId,
        },
      });
    }
    handleSelectPath(isBt ? '/backtester' : '/journal/logs');
  };

  const trades = liveResults?.trades || [];
  const notebookEntries = liveResults?.notebookEntries || [];
  const periodicReviews = liveResults?.periodicReviews || [];
  const strategies = liveResults?.strategies || [];
  const accounts = liveResults?.accounts || [];

  const hasLiveMatches =
    trades.length > 0 ||
    notebookEntries.length > 0 ||
    periodicReviews.length > 0 ||
    strategies.length > 0 ||
    accounts.length > 0;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="gs-dialog" showCloseButton={false}>
        <Command className="gs-cmd" shouldFilter={false} loop>
          <div className="gs-input-wrapper">
            <Search size={16} className="gs-icon" />
            <Command.Input
              autoFocus
              placeholder="Search pages, trades, notes, playbooks..."
              value={search}
              onValueChange={setSearch}
              className="gs-input"
              spellCheck={false}
              autoComplete="off"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="gs-clear"
                aria-label="Clear search"
              >
                <X size={14} />
              </button>
            )}
          </div>

          <Command.List className="gs-list">
            {!hasLiveMatches && groupedPages.length === 0 && (
              <Command.Empty className="gs-empty">
                {isFetching ? 'Searching journal…' : `No matches found for “${search}”`}
              </Command.Empty>
            )}

            {trades.length > 0 && (
              <Command.Group heading="Trades" className="gs-group">
                {trades.map((t) => {
                  const net = tradeNetAmount(t);
                  return (
                    <Command.Item
                      key={`trade-${t.id}`}
                      value={`trade-${t.id}`}
                      onSelect={() => handleSelectTrade(t)}
                      className="gs-item"
                    >
                      <span className="gs-item-title">
                        {t.symbol || 'TRADE'} · {t.direction || 'Long'} · {fmtSignedUsd(net)}
                      </span>
                      <span className="gs-item-desc">
                        {[t.date, t.account?.name, snippet(t.notes, 64)].filter(Boolean).join(' · ')}
                      </span>
                    </Command.Item>
                  );
                })}
              </Command.Group>
            )}

            {notebookEntries.length > 0 && (
              <Command.Group heading="Daily Notebook" className="gs-group">
                {notebookEntries.map((n) => (
                  <Command.Item
                    key={`nb-${n.date}`}
                    value={`nb-${n.date}`}
                    onSelect={() => handleSelectPath(`/journal/notebook?date=${encodeURIComponent(n.date)}`)}
                    className="gs-item"
                  >
                    <span className="gs-item-title">
                      {n.date}{n.bias ? ` · ${n.bias}` : ''}
                    </span>
                    <span className="gs-item-desc">
                      {snippet(n.morningPlan || n.eodReview || n.lessons || 'Open daily entry')}
                    </span>
                  </Command.Item>
                ))}
              </Command.Group>
            )}

            {periodicReviews.length > 0 && (
              <Command.Group heading="Periodic Reviews" className="gs-group">
                {periodicReviews.map((r) => (
                  <Command.Item
                    key={`rev-${r.id}`}
                    value={`rev-${r.id}`}
                    onSelect={() =>
                      handleSelectPath(
                        `/journal/notebook?view=reviews&periodType=${encodeURIComponent(r.periodType)}&periodKey=${encodeURIComponent(r.periodKey)}`
                      )
                    }
                    className="gs-item"
                  >
                    <span className="gs-item-title">
                      {r.periodKey} · {r.periodType === 'monthly' ? 'Monthly Review' : 'Weekly Review'}
                      {r.processGrade ? ` · Grade ${r.processGrade}` : ''}
                    </span>
                    {r.summary && <span className="gs-item-desc">{snippet(r.summary)}</span>}
                  </Command.Item>
                ))}
              </Command.Group>
            )}

            {strategies.length > 0 && (
              <Command.Group heading="Playbooks" className="gs-group">
                {strategies.map((s) => (
                  <Command.Item
                    key={`strat-${s.id}`}
                    value={`strat-${s.id}`}
                    onSelect={() => handleSelectPath('/manage/strategies')}
                    className="gs-item"
                  >
                    <span className="gs-item-title">{s.name}</span>
                    <span className="gs-item-desc">Playbook · {s.status || 'Active'}</span>
                  </Command.Item>
                ))}
              </Command.Group>
            )}

            {accounts.length > 0 && (
              <Command.Group heading="Accounts" className="gs-group">
                {accounts.map((a) => (
                  <Command.Item
                    key={`acc-${a.id}`}
                    value={`acc-${a.id}`}
                    onSelect={() => handleSelectPath('/manage/accounts')}
                    className="gs-item"
                  >
                    <span className="gs-item-title">{a.name}</span>
                    <span className="gs-item-desc">
                      {a.type} · {(Number(a.balance) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} {a.currency || 'USD'}
                    </span>
                  </Command.Item>
                ))}
              </Command.Group>
            )}

            {groupedPages.map(([category, pages]) => (
              <Command.Group key={category} heading={category} className="gs-group">
                {pages.map((page) => (
                  <Command.Item
                    key={page.id}
                    value={page.id}
                    onSelect={() => handleSelectPath(page.path)}
                    className="gs-item"
                  >
                    <span className="gs-item-title">{page.title}</span>
                    {page.description && (
                      <span className="gs-item-desc">{page.description}</span>
                    )}
                  </Command.Item>
                ))}
              </Command.Group>
            ))}
          </Command.List>
        </Command>
      </DialogContent>
    </Dialog>
  );
}

export default function GlobalSearch() {
  const [open, setOpen] = useState(false);

  useHotkey('mod+k', () => {
    setOpen((v) => !v);
  });

  return (
    <>
      <button
        type="button"
        className="gs-trigger"
        onClick={() => setOpen(true)}
        title="Search pages, trades & notes (Ctrl+K)"
        aria-label="Search pages, trades and notes"
      >
        <Search size={15} className="gs-trigger-icon" />
        <span className="gs-trigger-text">Search MavRix</span>
        <kbd className="gs-trigger-kbd">
          <span className="gs-trigger-kbd-mod">⌘</span>K
        </kbd>
      </button>

      <GlobalSearchDialog open={open} onOpenChange={setOpen} />
    </>
  );
}
