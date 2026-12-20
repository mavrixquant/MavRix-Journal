import { useMemo, useState } from 'react';
import { AlertTriangle, Download, FileSpreadsheet, Plus, Split, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { usePageHeader } from '@/app/layout/PageHeaderProvider';
import { useAccounts } from '@/shared/api/accounts';
import {
  downloadForm8949Csv,
  useCorporateActions,
  useCreateCorporateAction,
  useDeleteCorporateAction,
  useTaxReport,
} from '@/shared/api/wave3';

const CURRENCIES = ['USD', 'EUR', 'GBP', 'JPY', 'CAD', 'AUD', 'CHF'];
const METHODS = [
  { id: 'fifo', label: 'FIFO (First-In, First-Out)' },
  { id: 'lifo', label: 'LIFO (Last-In, First-Out)' },
  { id: 'spec_id', label: 'Spec-ID (Highest Basis First)' },
];

function fmtCcy(n, currency = 'USD', signed = false) {
  if (n == null || !Number.isFinite(Number(n))) return '—';
  const v = Number(n);
  const sym = currency === 'EUR' ? '€' : currency === 'GBP' ? '£' : currency === 'JPY' ? '¥' : '$';
  const prefix = v < 0 ? '-' : signed && v > 0 ? '+' : '';
  return `${prefix}${sym}${Math.abs(v).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export default function TaxAccountingPage() {
  usePageHeader({
    title: 'Tax Lots, Wash Sales & Splits',
    subtitle: 'FIFO/LIFO/Spec-ID matching, 30-day Wash-Sale flags, ECB FX normalization & IRS Form 8949 CSV',
  });

  const { data: accounts = [] } = useAccounts();
  const liveDemoAccounts = useMemo(
    () => accounts.filter((a) => a.type === 'Live' || a.type === 'Demo'),
    [accounts]
  );

  const currentYear = new Date().getFullYear();
  const years = useMemo(
    () => ['all', String(currentYear), String(currentYear - 1), String(currentYear - 2), String(currentYear - 3)],
    [currentYear]
  );

  const [accountId, setAccountId] = useState('');
  const [year, setYear] = useState(String(currentYear));
  const [method, setMethod] = useState('fifo');
  const [baseCurrency, setBaseCurrency] = useState('USD');
  const [tab, setTab] = useState('lots');
  const [exporting, setExporting] = useState(false);

  // Corporate action form state
  const [symbol, setSymbol] = useState('NVDA');
  const [actionType, setActionType] = useState('split');
  const [ratio, setRatio] = useState('10');
  const [rollAdjustment, setRollAdjustment] = useState('');
  const [effectiveDate, setEffectiveDate] = useState(new Date().toISOString().slice(0, 10));
  const [notes, setNotes] = useState('');
  const [applyToExisting, setApplyToExisting] = useState(true);

  const reportQuery = useTaxReport({ accountId: accountId || null, year, method, baseCurrency });
  const actionsQuery = useCorporateActions();
  const createAction = useCreateCorporateAction();
  const deleteAction = useDeleteCorporateAction();

  const report = reportQuery.data;
  const summary = report?.summary || {};
  const rows = report?.rows || [];
  const actions = actionsQuery.data?.actions || [];

  const handleExportCsv = async () => {
    setExporting(true);
    try {
      await downloadForm8949Csv({ accountId: accountId || null, year, method, baseCurrency });
      toast.success('Form 8949 CSV downloaded');
    } catch (err) {
      toast.error(err?.message || 'CSV export failed');
    } finally {
      setExporting(false);
    }
  };

  const handleCreateAction = async (e) => {
    e.preventDefault();
    try {
      const res = await createAction.mutateAsync({
        symbol: symbol.trim().toUpperCase(),
        actionType,
        ratio: actionType === 'rollover' ? null : Number(ratio),
        rollAdjustment: actionType === 'rollover' ? Number(rollAdjustment) : null,
        effectiveDate,
        notes: notes.trim(),
        applyToExisting,
      });
      toast.success(
        `Saved ${actionType.replace('_', ' ')} for ${symbol.toUpperCase()}${
          res.appliedCount ? ` · adjusted ${res.appliedCount} historical trade(s)` : ''
        }`
      );
      setNotes('');
    } catch (err) {
      toast.error(err?.message || 'Could not apply corporate action');
    }
  };

  return (
    <div className="space-y-4">
      {/* Filter & Export Controls */}
      <section className="rounded-2xl border border-white/10 bg-[#101217] p-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="grid flex-1 grid-cols-2 gap-3 sm:grid-cols-4">
            <label className="text-[11px] text-[#9098A9]">
              Account Scope
              <select
                value={accountId}
                onChange={(e) => setAccountId(e.target.value)}
                className="mt-1 w-full rounded-lg border border-white/10 bg-[#0A0C10] px-3 py-2 text-xs text-white"
              >
                <option value="">All Live &amp; Demo</option>
                <option value="__ALL_LIVE__">All Live Accounts</option>
                <option value="__ALL_DEMO__">All Demo Accounts</option>
                {liveDemoAccounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.name} ({acc.currency})
                  </option>
                ))}
              </select>
            </label>

            <label className="text-[11px] text-[#9098A9]">
              Tax Year
              <select
                value={year}
                onChange={(e) => setYear(e.target.value)}
                className="mt-1 w-full rounded-lg border border-white/10 bg-[#0A0C10] px-3 py-2 font-mono text-xs text-white"
              >
                {years.map((y) => (
                  <option key={y} value={y}>
                    {y === 'all' ? 'All Years' : y}
                  </option>
                ))}
              </select>
            </label>

            <label className="text-[11px] text-[#9098A9]">
              Lot Matching Method
              <select
                value={method}
                onChange={(e) => setMethod(e.target.value)}
                className="mt-1 w-full rounded-lg border border-white/10 bg-[#0A0C10] px-3 py-2 text-xs text-white"
              >
                {METHODS.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="text-[11px] text-[#9098A9]">
              Report Currency
              <select
                value={baseCurrency}
                onChange={(e) => setBaseCurrency(e.target.value)}
                className="mt-1 w-full rounded-lg border border-white/10 bg-[#0A0C10] px-3 py-2 font-mono text-xs text-white"
              >
                {CURRENCIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={exporting}
            className="inline-flex items-center gap-2 rounded-xl bg-[#E4B45A] px-4 py-2.5 text-xs font-bold text-[#090B0E] transition hover:brightness-105 disabled:opacity-50"
          >
            <Download size={14} />
            <span>{exporting ? 'Preparing CSV...' : 'Export Form 8949 CSV'}</span>
          </button>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px] text-[#9098A9]">
          <span className="rounded border border-white/10 bg-white/[0.03] px-2 py-0.5 font-mono">
            FX Source: {report?.fxSource === 'frankfurter_ecb' ? 'Frankfurter ECB Live' : 'Static ECB Baseline'}
          </span>
          <span>Short-Term vs Long-Term split automatically at &gt; 365 holding days.</span>
        </div>
      </section>

      {/* Summary KPIs */}
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <div className="rounded-xl border border-white/10 bg-[#101217] p-3.5">
          <div className="font-mono text-[10px] uppercase tracking-wider text-[#9098A9]">Total Proceeds</div>
          <div className="mt-1 font-mono text-lg font-bold text-white">
            {fmtCcy(summary.totalProceeds || 0, baseCurrency)}
          </div>
          <div className="mt-0.5 text-[11px] text-[#9098A9]">{summary.tradeCount || 0} lots matched</div>
        </div>

        <div className="rounded-xl border border-white/10 bg-[#101217] p-3.5">
          <div className="font-mono text-[10px] uppercase tracking-wider text-[#9098A9]">Cost Basis</div>
          <div className="mt-1 font-mono text-lg font-bold text-white">
            {fmtCcy(summary.totalCostBasis || 0, baseCurrency)}
          </div>
          <div className="mt-0.5 text-[11px] text-[#9098A9]">Includes commissions</div>
        </div>

        <div className="rounded-xl border border-white/10 bg-[#101217] p-3.5">
          <div className="font-mono text-[10px] uppercase tracking-wider text-[#9098A9]">Realized Net P&amp;L</div>
          <div
            className={`mt-1 font-mono text-lg font-bold ${
              (summary.totalRealizedPnl || 0) >= 0 ? 'text-[#18D49E]' : 'text-[#FB7185]'
            }`}
          >
            {fmtCcy(summary.totalRealizedPnl || 0, baseCurrency, true)}
          </div>
          <div className="mt-0.5 text-[11px] text-[#9098A9]">Before wash-sale deferral</div>
        </div>

        <div className="rounded-xl border border-[#E4B45A]/30 bg-[#101217] p-3.5">
          <div className="font-mono text-[10px] uppercase tracking-wider text-[#E4B45A]">Wash Sale Disallowed</div>
          <div className="mt-1 font-mono text-lg font-bold text-[#E4B45A]">
            {fmtCcy(summary.totalDisallowedWashSale || 0, baseCurrency)}
          </div>
          <div className="mt-0.5 text-[11px] text-[#9098A9]">
            {summary.washSaleCount || 0} trade(s) flagged (±30d)
          </div>
        </div>

        <div className="rounded-xl border border-white/10 bg-[#101217] p-3.5">
          <div className="font-mono text-[10px] uppercase tracking-wider text-[#9098A9]">Allowable Taxable Net</div>
          <div
            className={`mt-1 font-mono text-lg font-bold ${
              (summary.totalAllowablePnl || 0) >= 0 ? 'text-[#18D49E]' : 'text-[#FB7185]'
            }`}
          >
            {fmtCcy(summary.totalAllowablePnl || 0, baseCurrency, true)}
          </div>
          <div className="mt-0.5 font-mono text-[10px] text-[#9098A9]">
            ST {fmtCcy(summary.shortTermPnl || 0, baseCurrency, true)} · LT {fmtCcy(summary.longTermPnl || 0, baseCurrency, true)}
          </div>
        </div>
      </section>

      {/* Tabs: Tax Lots vs Splits & Rollovers */}
      <section className="rounded-2xl border border-white/10 bg-[#101217] p-4">
        <div className="mb-4 flex gap-2">
          <button
            type="button"
            onClick={() => setTab('lots')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold ${
              tab === 'lots'
                ? 'bg-[#E4B45A] text-[#090B0E]'
                : 'border border-white/10 bg-white/[0.03] text-[#9098A9] hover:text-white'
            }`}
          >
            <FileSpreadsheet size={13} />
            <span>Tax Lots &amp; Wash Sales ({rows.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('actions')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold ${
              tab === 'actions'
                ? 'bg-[#E4B45A] text-[#090B0E]'
                : 'border border-white/10 bg-white/[0.03] text-[#9098A9] hover:text-white'
            }`}
          >
            <Split size={13} />
            <span>Stock Splits &amp; Futures Rollovers ({actions.length})</span>
          </button>
        </div>

        {tab === 'lots' && (
          rows.length === 0 ? (
            <div className="rounded-xl border border-dashed border-white/10 p-8 text-center text-xs text-[#9098A9]">
              No closed Live/Demo trades found for this filter scope.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-white/10 font-mono text-[10px] uppercase text-[#9098A9]">
                  <tr>
                    <th className="py-2">Sold</th>
                    <th className="py-2">Symbol</th>
                    <th className="py-2">Qty</th>
                    <th className="py-2">Term</th>
                    <th className="py-2 text-right">Proceeds</th>
                    <th className="py-2 text-right">Basis</th>
                    <th className="py-2">Wash Sale</th>
                    <th className="py-2 text-right">Allowable Net</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06]">
                  {rows.map((r) => (
                    <tr key={r.id}>
                      <td className="py-2.5 font-mono text-[#C7CEDB]">{r.dateSold}</td>
                      <td className="py-2.5 font-mono font-bold text-white">
                        {r.symbol}{' '}
                        <span className="text-[10px] font-normal text-[#9098A9]">
                          ({r.accountName || r.originalCurrency})
                        </span>
                      </td>
                      <td className="py-2.5 font-mono text-white">{r.quantity}</td>
                      <td className="py-2.5 text-[11px] text-[#9098A9]">
                        {r.term === 'long_term' ? 'Long' : 'Short'} ({r.heldDays}d)
                      </td>
                      <td className="py-2.5 text-right font-mono text-white">
                        {fmtCcy(r.proceedsBase, baseCurrency)}
                      </td>
                      <td className="py-2.5 text-right font-mono text-[#C7CEDB]">
                        {fmtCcy(r.costBasisBase, baseCurrency)}
                      </td>
                      <td className="py-2.5">
                        {r.washSale ? (
                          <span
                            title={`Disallowed due to re-entry on ${r.washSaleTriggerDate}`}
                            className="inline-flex items-center gap-1 rounded border border-[#E4B45A]/40 bg-[#E4B45A]/15 px-2 py-0.5 font-mono text-[10px] font-bold text-[#E4B45A]"
                          >
                            <AlertTriangle size={10} /> W · {fmtCcy(r.disallowedLossBase, baseCurrency)}
                          </span>
                        ) : (
                          <span className="text-[#5B6474]">—</span>
                        )}
                      </td>
                      <td
                        className={`py-2.5 text-right font-mono font-bold ${
                          r.allowableGainOrLossBase >= 0 ? 'text-[#18D49E]' : 'text-[#FB7185]'
                        }`}
                      >
                        {fmtCcy(r.allowableGainOrLossBase, baseCurrency, true)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        )}

        {tab === 'actions' && (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <form
              onSubmit={handleCreateAction}
              className="space-y-3 rounded-xl border border-white/10 bg-[#0A0C10] p-4 lg:col-span-5"
            >
              <h3 className="text-xs font-bold uppercase tracking-wider text-white">
                Add Split / Reverse Split / Rollover
              </h3>
              <div className="grid grid-cols-2 gap-2.5">
                <label className="text-[11px] text-[#9098A9]">
                  Symbol
                  <input
                    value={symbol}
                    onChange={(e) => setSymbol(e.target.value.toUpperCase())}
                    required
                    placeholder="NVDA / NQ"
                    className="mt-1 w-full rounded-lg border border-white/10 bg-[#101217] px-3 py-2 font-mono text-xs text-white"
                  />
                </label>
                <label className="text-[11px] text-[#9098A9]">
                  Action Type
                  <select
                    value={actionType}
                    onChange={(e) => setActionType(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-white/10 bg-[#101217] px-3 py-2 text-xs text-white"
                  >
                    <option value="split">Forward Split (e.g. 4:1)</option>
                    <option value="reverse_split">Reverse Split (e.g. 0.1)</option>
                    <option value="rollover">Futures Rollover Adjustment</option>
                  </select>
                </label>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                {actionType === 'rollover' ? (
                  <label className="text-[11px] text-[#9098A9]">
                    Roll Price Delta (pts)
                    <input
                      type="number"
                      step="any"
                      value={rollAdjustment}
                      onChange={(e) => setRollAdjustment(e.target.value)}
                      required
                      placeholder="+42.5"
                      className="mt-1 w-full rounded-lg border border-white/10 bg-[#101217] px-3 py-2 font-mono text-xs text-white"
                    />
                  </label>
                ) : (
                  <label className="text-[11px] text-[#9098A9]">
                    Multiplier Ratio
                    <input
                      type="number"
                      step="any"
                      min="0.0001"
                      value={ratio}
                      onChange={(e) => setRatio(e.target.value)}
                      required
                      placeholder="10"
                      className="mt-1 w-full rounded-lg border border-white/10 bg-[#101217] px-3 py-2 font-mono text-xs text-white"
                    />
                  </label>
                )}

                <label className="text-[11px] text-[#9098A9]">
                  Effective Date
                  <input
                    type="date"
                    value={effectiveDate}
                    onChange={(e) => setEffectiveDate(e.target.value)}
                    required
                    className="mt-1 w-full rounded-lg border border-white/10 bg-[#101217] px-3 py-2 font-mono text-xs text-white"
                  />
                </label>
              </div>

              <label className="block text-[11px] text-[#9098A9]">
                Notes (optional)
                <input
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="e.g. NVDA 10-for-1 split"
                  className="mt-1 w-full rounded-lg border border-white/10 bg-[#101217] px-3 py-2 text-xs text-white"
                />
              </label>

              <label className="flex items-center gap-2 text-xs text-[#C7CEDB]">
                <input
                  type="checkbox"
                  checked={applyToExisting}
                  onChange={(e) => setApplyToExisting(e.target.checked)}
                />
                <span>Retroactively adjust historical trades before effective date</span>
              </label>

              <button
                type="submit"
                disabled={createAction.isPending}
                className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#E4B45A] py-2 text-xs font-bold text-[#090B0E]"
              >
                <Plus size={14} /> Apply Corporate Action
              </button>
            </form>

            <div className="space-y-2 lg:col-span-7">
              {actions.length === 0 ? (
                <div className="rounded-xl border border-dashed border-white/10 p-8 text-center text-xs text-[#9098A9]">
                  No splits or futures rollovers recorded yet.
                </div>
              ) : (
                actions.map((act) => (
                  <div
                    key={act.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#0A0C10] p-3"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-sm font-bold text-white">{act.symbol}</span>
                        <span className="rounded border border-[#E4B45A]/30 bg-[#E4B45A]/10 px-2 py-0.5 font-mono text-[10px] uppercase text-[#E4B45A]">
                          {act.actionType.replace('_', ' ')}
                        </span>
                        <span className="font-mono text-xs text-[#C7CEDB]">
                          {act.actionType === 'rollover'
                            ? `${act.rollAdjustment >= 0 ? '+' : ''}${act.rollAdjustment} pts`
                            : `${act.ratio}x`}
                        </span>
                      </div>
                      <div className="mt-0.5 text-[11px] text-[#9098A9]">
                        Effective {act.effectiveDate} · Adjusted {act.appliedCount || 0} trade(s)
                        {act.notes ? ` · ${act.notes}` : ''}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => deleteAction.mutate(act.id)}
                      className="rounded-lg border border-white/10 p-2 text-[#9098A9] hover:border-[#F45866]/40 hover:text-[#FB7185]"
                      aria-label="Delete corporate action"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
