import { useState, useMemo, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search, X } from 'lucide-react';
import { Command } from 'cmdk';
import { Dialog, DialogContent } from '@/shared/ui/dialog';
import { useHotkey } from '@/shared/hooks/useHotkey';
import { useJournalSearch } from '@/shared/api/proFeatures';
import { useAppContext, actions } from '@/app/providers/AppProvider';
import { usePageAccess } from '@/app/providers/usePageAccess';
import { APP_PAGE_REGISTRY, tradeNetAmount } from '@mavrix/shared';

const PAGE_INDEX = APP_PAGE_REGISTRY.filter((p) => !p.unlistedInNav).map((p) => ({
  id: p.path,
  pageKey: p.key,
  title: p.searchTitle || p.label,
  category: p.category,
  path: p.path,
  description: p.searchDescription || p.description,
}));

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
  const { getPageAccess } = usePageAccess();
  const [search, setSearch] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');

  useEffect(() => {
    const t = setTimeout(() => setDebouncedQuery(search.trim()), 220);
    return () => clearTimeout(t);
  }, [search]);

  const { data: liveResults, isFetching } = useJournalSearch(open ? debouncedQuery : '');

  const visiblePages = useMemo(
    () =>
      PAGE_INDEX.map((page) => ({
        ...page,
        access: getPageAccess(page.pageKey),
      })).filter((page) => page.access.showInNav !== false),
    [getPageAccess]
  );

  const filteredPages = useMemo(() => {
    if (!search.trim()) return visiblePages;
    const q = search.toLowerCase();
    return visiblePages.filter((page) =>
      page.title.toLowerCase().includes(q) ||
      page.description.toLowerCase().includes(q) ||
      page.category.toLowerCase().includes(q)
    );
  }, [search, visiblePages]);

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
                    <span className="gs-item-title">
                      {page.title}
                      {page.access?.navTag ? ` · ${page.access.navTag}` : ''}
                    </span>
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

  useEffect(() => {
    const onOpen = () => setOpen(true);
    window.addEventListener('mavrix:open-global-search', onOpen);
    return () => window.removeEventListener('mavrix:open-global-search', onOpen);
  }, []);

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
