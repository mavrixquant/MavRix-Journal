import { useState, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { Search, Trash2, TrendingUp } from 'lucide-react';
import { toast } from 'sonner';
import {
  AlertDialog, AlertDialogContent, AlertDialogDescription, AlertDialogFooter,
  AlertDialogHeader, AlertDialogTitle, AlertDialogAction, AlertDialogCancel,
} from '@/shared/ui/alert-dialog';

import { useAdminTrades, useAdminDeleteTrade } from '../api';
import { useAdminPageHeader } from '../AdminPageHeader';
import Pagination from '../components/Pagination';
import EmptyState from '@/shared/components/EmptyState';

const PAGE_SIZE = 50;

const CSS = `
  .atp-root { display: flex; flex-direction: column; gap: 18px; }

  .atp-bar {
    display: flex; align-items: center; gap: 10px; flex-wrap: wrap;
  }
  .atp-search { position: relative; flex: 1; min-width: 220px; }
  .atp-search input {
    width: 100%; padding: 9px 12px 9px 34px;
    background: rgba(6,7,9,.65);
    border: 1px solid rgba(255,255,255,.1);
    border-radius: 10px; color: #EEF0F5;
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(12.5px * var(--font-scale, 1)); outline: none; box-sizing: border-box;
    transition: border-color .18s cubic-bezier(0.16, 1, 0.3, 1), box-shadow .2s cubic-bezier(0.16, 1, 0.3, 1);
  }
  .atp-search input:focus { border-color: var(--accent); box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 15%, transparent); }
  .atp-search-icon {
    position: absolute; left: 12px; top: 50%;
    transform: translateY(-50%); color: #5B6474; pointer-events: none;
  }
  .atp-input {
    padding: 9px 12px;
    background: rgba(6,7,9,.65);
    border: 1px solid rgba(255,255,255,.1);
    border-radius: 10px;
    color: #EEF0F5;
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(12px * var(--font-scale, 1));
    outline: none;
    box-sizing: border-box;
    color-scheme: dark;
    transition: border-color .18s cubic-bezier(0.16, 1, 0.3, 1), box-shadow .2s cubic-bezier(0.16, 1, 0.3, 1);
  }
  .atp-input:focus { border-color: var(--accent); box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 15%, transparent); }
  .atp-input.sm { width: 130px; }
  .atp-input.md { width: 180px; }

  .atp-card {
    border-radius: 14px;
    background: linear-gradient(180deg, rgba(16,18,23,.86), rgba(11,13,18,.78));
    border: 1px solid rgba(255,255,255,.07);
    box-shadow: 0 20px 50px -30px rgba(0,0,0,.9), inset 0 1px 0 rgba(255,255,255,.06);
    overflow: hidden;
  }
  .atp-table { width: 100%; border-collapse: collapse; font-family: 'JetBrains Mono', ui-monospace, monospace; font-size: calc(11.5px * var(--font-scale, 1)); font-variant-numeric: tabular-nums; }
  .atp-th {
    padding: 10px 12px; text-align: left;
    font-size: calc(9.5px * var(--font-scale, 1)); font-weight: 700;
    letter-spacing: .08em; text-transform: uppercase;
    color: #949CAB; background: #101217;
    border-bottom: 1px solid rgba(255,255,255,.08);
    white-space: nowrap;
  }
  .atp-th.right { text-align: right; }
  .atp-tr { transition: background-color .12s cubic-bezier(0.16, 1, 0.3, 1); }
  .atp-tr:hover { background: rgba(255,255,255,.025); }
  .atp-td {
    padding: 10px 12px;
    border-bottom: 1px solid rgba(255,255,255,.04);
    color: #EEF0F5;
    vertical-align: middle;
    white-space: nowrap;
  }
  .atp-td.muted { color: #949CAB; }
  .atp-td.right { text-align: right; }
  .atp-td.pos { color: #18D49E; font-weight: 700; }
  .atp-td.neg { color: #F45866; font-weight: 700; }
  .atp-td.notes {
    white-space: nowrap;
    max-width: 220px;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .atp-dir-long  { color: #18D49E; font-weight: 600; }
  .atp-dir-short { color: #F45866; font-weight: 600; }
  .atp-link {
    color: var(--accent); text-decoration: none; font-weight: 600;
  }
  .atp-link:hover { color: var(--accent-2); text-decoration: underline; }

  .atp-btn-icon {
    width: 26px; height: 26px; padding: 0;
    display: inline-flex; align-items: center; justify-content: center;
    border-radius: 7px;
    border: 1px solid rgba(255,255,255,.09);
    background: rgba(255,255,255,.025);
    color: #949CAB; cursor: pointer;
    transition: all .18s cubic-bezier(0.16, 1, 0.3, 1);
  }
  .atp-btn-icon.danger:hover:not(:disabled) {
    color: #F45866;
    border-color: rgba(244,88,102,.42);
    background: rgba(244,88,102,.08);
  }
  .atp-btn-icon:disabled { opacity: .35; cursor: not-allowed; }

  .atp-loading {
    padding: 60px 24px; text-align: center;
    color: #949CAB; font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(12.5px * var(--font-scale, 1));
  }
  :root[data-density="compact"] .atp-root { gap: 12px; }
  :root[data-density="compact"] .atp-search input { padding: 7px 10px 7px 32px; }
  :root[data-density="compact"] .atp-input { padding: 7px 10px; }
  :root[data-density="compact"] .atp-th { padding: 7px 10px; }
  :root[data-density="compact"] .atp-td { padding: 7px 10px; }
  :root[data-motion="reduced"] .atp-search input,
  :root[data-motion="reduced"] .atp-input,
  :root[data-motion="reduced"] .atp-tr,
  :root[data-motion="reduced"] .atp-btn-icon { transition: none !important; }
  @media (prefers-reduced-motion: reduce) {
    :root:not([data-reduce-motion="off"]) .atp-search input,
    :root:not([data-reduce-motion="off"]) .atp-input,
    :root:not([data-reduce-motion="off"]) .atp-tr,
    :root:not([data-reduce-motion="off"]) .atp-btn-icon { transition: none !important; }
  }
`;

function fmtMoney(v) {
  const n = Number(v) || 0;
  const sign = n < 0 ? '-' : '+';
  return `${sign}$${Math.abs(n).toFixed(2)}`;
}

export default function AdminTradesPage() {
  const [q, setQ] = useState('');
  const [accountId, setAccountId] = useState('');
  const [userId, setUserId] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);
  const [deleteTarget, setDeleteTarget] = useState(null);

  const filters = useMemo(
    () => ({
      q: q.trim(),
      accountId: accountId.trim(),
      userId: userId.trim(),
      from,
      to,
      page,
      limit: PAGE_SIZE,
    }),
    [q, accountId, userId, from, to, page]
  );

  const { data, isLoading } = useAdminTrades(filters);
  const trades = data?.trades || [];
  const total = data?.total || 0;
  const pages = data?.pages || 1;

  useAdminPageHeader({
    eyebrow: 'Manage',
    title: 'Trades',
    subtitle: `${total} trade${total === 1 ? '' : 's'} across every account`,
  });

  const deleteTrade = useAdminDeleteTrade();

  const hasFilter =
    q.trim().length > 0 ||
    accountId.trim().length > 0 ||
    userId.trim().length > 0 ||
    !!from ||
    !!to;

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleteTarget(null);
    try {
      await deleteTrade.mutateAsync(deleteTarget.id);
      toast.success('Trade deleted');
    } catch (err) {
      toast.error(err?.message || 'Delete failed');
    }
  };

  return (
    <>
      <style>{CSS}</style>
      <div className="atp-root">
        <div className="atp-bar">
          <div className="atp-search">
            <Search size={14} className="atp-search-icon" />
            <input
              placeholder="Search by symbol, notes, or tradeId…"
              value={q}
              onChange={(e) => { setQ(e.target.value); setPage(1); }}
            />
          </div>
          <input
            className="atp-input md"
            placeholder="Account ID"
            value={accountId}
            onChange={(e) => { setAccountId(e.target.value); setPage(1); }}
          />
          <input
            className="atp-input md"
            placeholder="User ID"
            value={userId}
            onChange={(e) => { setUserId(e.target.value); setPage(1); }}
          />
          <input
            type="date"
            className="atp-input sm"
            value={from}
            onChange={(e) => { setFrom(e.target.value); setPage(1); }}
            title="From date"
          />
          <input
            type="date"
            className="atp-input sm"
            value={to}
            onChange={(e) => { setTo(e.target.value); setPage(1); }}
            title="To date"
          />
        </div>

        <div className="atp-card">
          {isLoading ? (
            <div className="atp-loading">Loading trades…</div>
          ) : trades.length === 0 ? (
            <div style={{ padding: '32px 0' }}>
              <EmptyState
                icon={TrendingUp}
                eyebrow={hasFilter ? 'No matches' : 'No trades'}
                title={hasFilter ? 'No trades match' : 'No trades yet'}
                description={
                  hasFilter
                    ? 'Try a different search term or clear the account / user / date filters.'
                    : 'Trades will appear here as users log them from the Journal or Test Logs pages.'
                }
              />
            </div>
          ) : (
            <table className="atp-table">
              <thead>
                <tr>
                  <th className="atp-th">Date</th>
                  <th className="atp-th">Entry–Exit</th>
                  <th className="atp-th">Dir</th>
                  <th className="atp-th">Symbol</th>
                  <th className="atp-th">Account</th>
                  <th className="atp-th">Owner</th>
                  <th className="atp-th right">P&amp;L</th>
                  <th className="atp-th right">Qty</th>
                  <th className="atp-th">Notes</th>
                  <th className="atp-th right"></th>
                </tr>
              </thead>
              <tbody>
                {trades.map((t) => {
                  const pnl = Number(t.pnl) || 0;
                  const pnlCls = pnl > 0 ? 'pos' : pnl < 0 ? 'neg' : 'muted';
                  const dirCls = t.direction === 'Long' ? 'atp-dir-long' : 'atp-dir-short';
                  return (
                    <tr key={t.id} className="atp-tr">
                      <td className="atp-td">{t.date}</td>
                      <td className="atp-td muted">{t.entryTime}–{t.exitTime}</td>
                      <td className={`atp-td ${dirCls}`}>{t.direction}</td>
                      <td className="atp-td">{t.symbol || '—'}</td>
                      <td className="atp-td">
                        <span className="muted" style={{ fontSize: 'calc(11px * var(--font-scale, 1))' }}>
                          {t.account?.name || '—'}
                        </span>
                      </td>
                      <td className="atp-td">
                        {t.account?.user ? (
                          <Link to={`/admin/users/${t.account.user.id}`} className="atp-link">
                            {t.account.user.email}
                          </Link>
                        ) : (
                          <span className="muted">—</span>
                        )}
                      </td>
                      <td className={`atp-td right ${pnlCls}`}>{fmtMoney(pnl)}</td>
                      <td className="atp-td right muted">{t.quantity ?? '—'}</td>
                      <td className="atp-td notes muted" title={t.notes}>
                        {t.notes || '—'}
                      </td>
                      <td className="atp-td right">
                        <button
                          type="button"
                          className="atp-btn-icon danger"
                          title="Delete trade"
                          onClick={() => setDeleteTarget(t)}
                          disabled={deleteTrade.isPending}
                        >
                          <Trash2 size={12} />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        <Pagination page={page} pages={pages} total={total} onChange={setPage} />
      </div>

      {/* Delete trade confirmation dialog (N8) */}
      <AlertDialog open={!!deleteTarget} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete trade?</AlertDialogTitle>
            <AlertDialogDescription>
              {`Delete trade "${deleteTarget?.tradeId}"? This cannot be undone.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setDeleteTarget(null)}>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete}>Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}