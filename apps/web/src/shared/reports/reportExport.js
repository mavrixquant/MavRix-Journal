export function exportPrivacyPngCard(report) {
  if (!report || typeof document === 'undefined') return false;
  const m = report.metrics || {};
  const trader = report.trader || {};
  const meta = report.meta || {};
  const curve = report.equityCurve || [];

  const canvas = document.createElement('canvas');
  canvas.width = 1200;
  canvas.height = 630;
  const ctx = canvas.getContext('2d');
  if (!ctx) return false;

  ctx.fillStyle = '#07080B';
  ctx.fillRect(0, 0, 1200, 630);
  ctx.strokeStyle = 'rgba(228, 180, 90, 0.34)';
  ctx.lineWidth = 2;
  ctx.strokeRect(20, 20, 1160, 590);

  ctx.fillStyle = '#E4B45A';
  ctx.font = 'bold 16px ui-monospace, SFMono-Regular, monospace';
  const seal =
    report?.tearSheet?.verifiedSeal || report?.share?.verifiedSeal
      ? 'MAVRIX JOURNAL · BROKER-VERIFIED PRIVACY CARD (ZERO USD)'
      : 'MAVRIX JOURNAL · PRIVACY PERFORMANCE CARD (ZERO USD)';
  ctx.fillText(seal, 56, 68);

  ctx.fillStyle = '#F2F4F8';
  ctx.font = 'bold 38px system-ui, -apple-system, sans-serif';
  ctx.fillText(trader.displayName || 'Trader', 56, 118);

  ctx.fillStyle = '#9098A9';
  ctx.font = '18px ui-monospace, SFMono-Regular, monospace';
  ctx.fillText(
    `${trader.username ? `@${trader.username} · ` : ''}${meta.periodLabel || 'All Time'} · ${m.tradeCount ?? 0} Trades`,
    56,
    150
  );

  const netPct =
    m.netPct != null
      ? `${Number(m.netPct) >= 0 ? '+' : ''}${Number(m.netPct).toFixed(2)}%`
      : `${Number(m.winRate ?? 0).toFixed(1)}% WR`;
  const pf = m.isInfinitePF ? '∞' : m.profitFactor != null ? Number(m.profitFactor).toFixed(2) : '—';
  const expPct =
    m.expectancyPct != null
      ? `${Number(m.expectancyPct) >= 0 ? '+' : ''}${Number(m.expectancyPct).toFixed(2)}%`
      : `${m.payoffRatio != null ? Number(m.payoffRatio).toFixed(2) : '—'}x`;
  const ddPct = m.maxDrawdownPct != null ? `${Number(m.maxDrawdownPct).toFixed(2)}%` : '0.00%';

  const kpis = [
    { label: 'NET RETURN %', value: netPct, color: (m.netPct ?? 0) >= 0 ? '#18D49E' : '#F45866' },
    { label: 'WIN RATE', value: `${Number(m.winRate ?? 0).toFixed(1)}%`, color: '#4DA6FF' },
    { label: 'PROFIT FACTOR', value: pf, color: '#E4B45A' },
    { label: 'EXPECTANCY / DD%', value: `${expPct} / ${ddPct}`, color: '#F2F4F8' },
  ];

  kpis.forEach((k, idx) => {
    const x = 56 + idx * 275;
    ctx.fillStyle = '#101217';
    ctx.fillRect(x, 185, 255, 108);
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.strokeRect(x, 185, 255, 108);
    ctx.fillStyle = '#9098A9';
    ctx.font = 'bold 12px ui-monospace, SFMono-Regular, monospace';
    ctx.fillText(k.label, x + 18, 215);
    ctx.fillStyle = k.color;
    ctx.font = 'bold 28px ui-monospace, SFMono-Regular, monospace';
    ctx.fillText(k.value, x + 18, 260);
  });

  ctx.fillStyle = '#101217';
  ctx.fillRect(56, 318, 1088, 240);
  ctx.strokeStyle = 'rgba(255,255,255,0.08)';
  ctx.strokeRect(56, 318, 1088, 240);

  if (curve.length > 1) {
    const vals = curve.map((p, i) => (Number.isFinite(Number(p.pct)) ? Number(p.pct) : i));
    const minV = Math.min(0, ...vals);
    const maxV = Math.max(0, ...vals);
    const span = maxV - minV || 1;
    const isUp = vals[vals.length - 1] >= 0;

    ctx.beginPath();
    vals.forEach((v, i) => {
      const px = 86 + (i / (vals.length - 1)) * 1028;
      const py = 528 - ((v - minV) / span) * 175;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.strokeStyle = isUp ? '#18D49E' : '#F45866';
    ctx.lineWidth = 3.5;
    ctx.stroke();
  } else {
    ctx.fillStyle = '#9098A9';
    ctx.font = '16px ui-monospace, SFMono-Regular, monospace';
    ctx.fillText('Normalized Return % Equity Curve', 420, 442);
  }

  ctx.fillStyle = '#596173';
  ctx.font = '13px ui-monospace, SFMono-Regular, monospace';
  ctx.fillText('mavrix.trade · Privacy Mode Export (No USD Figures)', 56, 588);

  const link = document.createElement('a');
  link.download = `mavrix-privacy-card-${Date.now().toString(36)}.png`;
  link.href = canvas.toDataURL('image/png');
  document.body.appendChild(link);
  link.click();
  link.remove();
  return true;
}

function escapeCsvCell(val) {
  const s = val == null ? '' : String(val);
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export function exportReportTradesCsv(report) {
  const trades = Array.isArray(report?.trades) ? report.trades : [];
  if (!trades.length || typeof document === 'undefined') return false;
  const hideAmounts = Boolean(report?.meta?.hideAmounts);

  const headers = [
    '#',
    'Date',
    'Entry Time',
    'Exit Time',
    'Symbol',
    'Direction',
    'Strategy',
    'Session',
    'Outcome',
    hideAmounts ? 'Return %' : 'Net PnL',
    'R Multiple',
    'Execution Score',
  ];

  const rows = trades.map((t, i) => [
    t.index ?? i + 1,
    t.date || '',
    t.entryTime || '',
    t.exitTime || '',
    t.symbol || '',
    t.direction || '',
    t.strategyName || '',
    t.session || '',
    t.outcome || '',
    hideAmounts ? (t.netPct != null ? `${t.netPct}%` : '') : (t.netPnl ?? ''),
    t.realizedR != null ? t.realizedR : '',
    t.executionScore != null ? t.executionScore : '',
  ]);

  const csv = [headers, ...rows].map((row) => row.map(escapeCsvCell).join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `mavrix-report-trades-${Date.now().toString(36)}.csv`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
  return true;
}

export function buildSocialShareText(report, url) {
  const m = report?.metrics || {};
  const meta = report?.meta || {};
  const parts = [];
  if (meta.title) parts.push(meta.title);
  if (meta.periodLabel && meta.shareType === 'performance') parts.push(`(${meta.periodLabel})`);
  const stats = [];
  if (m.netPct != null) stats.push(`${m.netPct >= 0 ? '+' : ''}${Number(m.netPct).toFixed(2)}%`);
  if (m.winRate != null) stats.push(`${Number(m.winRate).toFixed(1)}% WR`);
  if (m.isInfinitePF) stats.push('∞ PF');
  else if (m.profitFactor != null) stats.push(`${Number(m.profitFactor).toFixed(2)} PF`);
  if (m.tradeCount != null) stats.push(`${m.tradeCount} trades`);
  const headline = [parts.join(' '), stats.join(' · ')].filter(Boolean).join(' — ');
  return url ? `${headline}\n${url}` : headline;
}
