import { useMemo } from 'react';
import { formatExecutionScoreLabel, getBehaviorTagMeta } from '@mavrix/shared';
import { useAppContext } from '@/app/providers/AppProvider';
import { useStats } from '@/features/dashboard/hooks/useStats';
import DataTable from '@/shared/ui/data-table';

function formatTimeWithAMPM(timeStr) {
  if (!timeStr) return '—';
  if (/^\d{2}:\d{2}/.test(timeStr)) {
    const [hours, minutes] = timeStr.split(':').map(Number);
    const ampm = hours >= 12 ? 'PM' : 'AM';
    const hours12 = hours % 12 || 12;
    return `${String(hours12).padStart(2, '0')}:${String(minutes).padStart(2, '0')} ${ampm}`;
  }
  return timeStr;
}

function formatMoney(v) {
  if (v == null || Number.isNaN(Number(v))) return '—';
  const n = Number(v);
  const sign = n < 0 ? '-' : '+';
  return `${sign}$${Math.abs(n).toFixed(2)}`;
}

function ResultTag({ value }) {
  if (!value) return '—';
  const cls =
    value === 'win' ? 'dt-tag-win' : value === 'loss' ? 'dt-tag-loss' : 'dt-tag-be';
  return <span className={`dt-tag ${cls}`}>{String(value).toUpperCase()}</span>;
}

function DirText({ value }) {
  if (!value) return '—';
  const color = value === 'Long' ? '#18D49E' : '#F45866';
  return <span style={{ color, fontWeight: 600 }}>{value}</span>;
}

function buildColumns(dynamicKeys, isMoney) {
  const base = [
    {
      id: 'date',
      accessorKey: 'date',
      header: 'Date',
      meta: { label: 'Date' },
      size: 110,
      cell: (ctx) => ctx.getValue() || '—',
    },
    {
      id: 'entry',
      accessorKey: 'entry',
      header: 'Entry',
      meta: { label: 'Entry' },
      size: 96,
      cell: (ctx) => formatTimeWithAMPM(ctx.getValue()),
    },
    {
      id: 'exit',
      accessorKey: 'exit',
      header: 'Exit',
      meta: { label: 'Exit' },
      size: 96,
      cell: (ctx) => formatTimeWithAMPM(ctx.getValue()),
    },
    {
      id: 'dir',
      accessorKey: 'dir',
      header: 'Dir',
      meta: { label: 'Direction' },
      size: 70,
      cell: (ctx) => <DirText value={ctx.getValue()} />,
    },
    {
      id: 'mae',
      accessorKey: 'mae',
      header: 'MAE',
      meta: { label: 'MAE' },
      size: 70,
      cell: (ctx) => {
        const v = Number(ctx.getValue() ?? 0);
        return v.toFixed(2);
      },
    },
    {
      id: 'mfe',
      accessorKey: 'mfe',
      header: 'MFE',
      meta: { label: 'MFE' },
      size: 70,
      cell: (ctx) => {
        const v = Number(ctx.getValue() ?? 0);
        return v.toFixed(2);
      },
    },
  ];

  if (isMoney) {
    base.push({
      id: 'score',
      accessorKey: 'score',
      header: 'Net P&L',
      meta: { label: 'Net P&L' },
      size: 100,
      cell: (ctx) => {
        const v = Number(ctx.getValue() ?? 0);
        const cls = v >= 0 ? 'dt-cell-pos' : 'dt-cell-neg';
        return <span className={cls}>{formatMoney(v)}</span>;
      },
    });
  } else {
    base.push({
      id: 'rAchieved',
      accessorKey: 'rAchieved',
      header: 'R Reach',
      meta: { label: 'R Reached' },
      size: 90,
      cell: (ctx) => {
        const v = ctx.getValue();
        if (v == null) return '—';
        return `${Number(v).toFixed(2)}R`;
      },
    });
  }

  base.push({
    id: 'result',
    accessorKey: 'result',
    header: 'Outcome',
    meta: { label: 'Outcome' },
    size: 100,
    cell: (ctx) => <ResultTag value={ctx.getValue()} />,
  });

  base.push({
    id: 'executionScore',
    accessorKey: 'executionScore',
    header: 'Score',
    meta: { label: 'Score' },
    size: 76,
    cell: (ctx) => {
      const v = ctx.getValue();
      if (v == null) return <span style={{ color: 'var(--ink-3, #667085)' }}>—</span>;
      const color = v >= 4 ? '#18D49E' : v <= 2 ? '#F45866' : '#EEF0F5';
      const label = formatExecutionScoreLabel(v);
      return (
        <span style={{ color, fontWeight: 700, fontVariantNumeric: 'tabular-nums' }} title={label || `${v}/5`}>
          {v}/5
        </span>
      );
    },
  });

  base.push({
    id: 'behaviorTags',
    accessorFn: (row) =>
      (row.behaviorTags || [])
        .map((id) => getBehaviorTagMeta(id)?.label || id)
        .join(', '),
    header: 'Behavior',
    meta: { label: 'Behavior' },
    size: 180,
    cell: (ctx) => {
      const tags = ctx.row.original.behaviorTags || [];
      if (!tags.length) return <span style={{ color: 'var(--ink-3, #667085)' }}>—</span>;
      const metas = tags.map((id) => getBehaviorTagMeta(id) || { id, label: id, tone: 'positive' });
      return (
        <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', display: 'inline-block', maxWidth: '100%' }} title={metas.map((m) => m.label).join(', ')}>
          {metas.map((m, i) => (
            <span key={m.id}>
              {i > 0 && <span style={{ color: '#5B6474' }}> · </span>}
              <span style={{ color: m.tone === 'mistake' ? '#F45866' : '#18D49E', fontWeight: 600 }}>
                {m.label}
              </span>
            </span>
          ))}
        </span>
      );
    },
  });

  const dynamicCols = dynamicKeys.map((key) => ({
    id: key,
    accessorFn: (row) => row.dynamic?.[key] ?? '—',
    header: key,
    meta: { label: key },
    size: 120,
    cell: (ctx) => String(ctx.getValue() ?? '—'),
  }));

  return [...base, ...dynamicCols];
}

export default function TradeTable() {
  const { state } = useAppContext();
  const { stats, metric } = useStats();

  const isMoney = metric === '$';
  const outcomes = stats?.outcomes || [];
  const dynamicKeys = state.dynamicFilterKeys || [];

  const columns = useMemo(
    () => buildColumns(dynamicKeys, isMoney),
    [dynamicKeys, isMoney]
  );

  const searchableIds = useMemo(() => {
    const base = ['date', 'entry', 'exit', 'dir', 'mae', 'mfe', 'result', 'executionScore', 'behaviorTags'];
    if (isMoney) base.push('score');
    else base.push('rAchieved');
    return [...base, ...dynamicKeys];
  }, [dynamicKeys, isMoney]);

  if (outcomes.length === 0) {
    return (
      <div
        style={{
          color: '#5B6474',
          textAlign: 'center',
          padding: 20,
          fontFamily: "'JetBrains Mono', monospace",
          fontSize: 'calc(12px * var(--font-scale, 1))',
        }}
      >
        No trades to display.
      </div>
    );
  }

  return (
    <DataTable
      data={outcomes}
      columns={columns}
      getRowId={(row, idx) => row.id ?? `${row.date}-${row.entry}-${idx}`}
      searchPlaceholder="Search trades…"
      searchableColumnIds={searchableIds}
      initialSort={[{ id: 'date', desc: true }]}
      estimateRowHeight={36}
      maxHeight={560}
      emptyMessage="No trades match your filters."
    />
  );
}