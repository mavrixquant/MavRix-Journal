import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, Layers, ShieldAlert, ShieldCheck, SlidersHorizontal } from 'lucide-react';
import {
  detectCorrelatedCopyRisk,
  evaluateLiveAccountRisk,
} from '@mavrix/shared';
import { useFloatingPropRisk } from '@/shared/api/wave3';

function fmtMoney(n, currency = 'USD') {
  if (n == null || !Number.isFinite(Number(n))) return '—';
  const v = Number(n);
  const sym = currency === 'EUR' ? '€' : currency === 'GBP' ? '£' : currency === 'INR' ? '₹' : '$';
  return `${v < 0 ? '-' : ''}${sym}${Math.abs(v).toLocaleString('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })}`;
}

function fmtSigned(n, currency = 'USD') {
  if (n == null || !Number.isFinite(Number(n))) return '—';
  const v = Number(n);
  const sym = currency === 'EUR' ? '€' : currency === 'GBP' ? '£' : currency === 'INR' ? '₹' : '$';
  return `${v < 0 ? '-' : v > 0 ? '+' : ''}${sym}${Math.abs(v).toLocaleString('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })}`;
}

const CSS = `
  .rgs-wrap {
    margin-bottom: 14px;
    border-radius: 14px;
    border: 1px solid rgba(255,255,255,.08);
    background: linear-gradient(180deg, rgba(21,24,32,.9), rgba(11,13,18,.88));
    padding: 13px 16px;
    color: #EEF0F5;
    font-family: var(--font-sans, 'Plus Jakarta Sans', system-ui, sans-serif);
  }
  .rgs-wrap.is-caution { border-color: rgba(228,180,90,.42); }
  .rgs-wrap.is-breached { border-color: rgba(244,88,102,.52); background: linear-gradient(180deg, rgba(46,16,22,.42), rgba(14,11,15,.92)); }
  .rgs-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    flex-wrap: wrap;
    margin-bottom: 10px;
  }
  .rgs-title-row {
    display: flex;
    align-items: center;
    gap: 10px;
    flex-wrap: wrap;
  }
  .rgs-status {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(10.5px * var(--font-scale, 1));
    font-weight: 700;
    letter-spacing: .08em;
    text-transform: uppercase;
    padding: 3px 9px;
    border-radius: 6px;
    border: 1px solid rgba(24,212,158,.32);
    background: rgba(24,212,158,.08);
    color: #18D49E;
  }
  .rgs-wrap.is-caution .rgs-status {
    border-color: rgba(228,180,90,.4);
    background: rgba(228,180,90,.1);
    color: #E4B45A;
  }
  .rgs-wrap.is-breached .rgs-status {
    border-color: rgba(244,88,102,.48);
    background: rgba(244,88,102,.12);
    color: #FB7185;
  }
  .rgs-heading {
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(11.5px * var(--font-scale, 1));
    font-weight: 700;
    color: #EEF0F5;
  }
  .rgs-sub {
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(11px * var(--font-scale, 1));
    color: #8E97A8;
  }
  .rgs-edit-link {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 5px 10px;
    border-radius: 8px;
    border: 1px solid rgba(255,255,255,.1);
    background: rgba(255,255,255,.03);
    color: #9AA3B5;
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(10.5px * var(--font-scale, 1));
    font-weight: 600;
    text-decoration: none;
    transition: border-color .15s, color .15s, background-color .15s;
  }
  .rgs-edit-link:hover {
    color: var(--accent, #E4B45A);
    border-color: color-mix(in srgb, var(--accent, #E4B45A) 45%, transparent);
    background: color-mix(in srgb, var(--accent, #E4B45A) 8%, transparent);
  }
  .rgs-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(170px, 1fr));
    gap: 10px;
  }
  .rgs-cell {
    padding: 10px 12px;
    border-radius: 10px;
    background: rgba(255,255,255,.025);
    border: 1px solid rgba(255,255,255,.055);
    display: flex;
    flex-direction: column;
    gap: 5px;
    min-width: 0;
  }
  .rgs-cell-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
  }
  .rgs-k {
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(9.5px * var(--font-scale, 1));
    font-weight: 700;
    letter-spacing: .1em;
    text-transform: uppercase;
    color: #6E788A;
  }
  .rgs-v {
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(14px * var(--font-scale, 1));
    font-weight: 700;
    font-variant-numeric: tabular-nums;
    color: #EEF0F5;
  }
  .rgs-v.pos { color: #18D49E; }
  .rgs-v.warn { color: #E4B45A; }
  .rgs-v.neg { color: #FB7185; }
  .rgs-meta {
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(10.5px * var(--font-scale, 1));
    color: #8E97A8;
    font-variant-numeric: tabular-nums;
  }
  .rgs-bar {
    height: 4px;
    width: 100%;
    border-radius: 99px;
    background: rgba(255,255,255,.07);
    overflow: hidden;
  }
  .rgs-bar-fill {
    height: 100%;
    border-radius: 99px;
    transition: width .25s ease;
  }
  .rgs-alerts {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-top: 10px;
    padding-top: 9px;
    border-top: 1px solid rgba(255,255,255,.055);
  }
  .rgs-alert-item {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(11px * var(--font-scale, 1));
    color: #E4B45A;
  }
  .rgs-alert-item.is-breach { color: #FB7185; }
  .rgs-portfolio-note {
    margin-top: 8px;
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(11px * var(--font-scale, 1));
    color: #9AA3B5;
  }
`;

function ddTypeLabel(t) {
  if (t === 'eod_trailing') return 'EOD Trailing';
  if (t === 'intraday_trailing') return 'Intraday Trailing';
  return 'Static DD';
}

export default function RiskGuardianStrip({ account, trades = [], accounts = [] }) {
  const isPortfolio = Boolean(account?.isPortfolio);
  const { data: liveRiskData } = useFloatingPropRisk(isPortfolio ? null : account?.id, {
    enabled: Boolean(account && account.type !== 'Backtest'),
  });

  const floatingExtraPnl = useMemo(() => {
    if (!account || isPortfolio) return 0;
    const match = (liveRiskData?.evaluations || []).find((e) => e.accountId === account.id);
    return Number(match?.floatingExtraPnl || 0);
  }, [account, isPortfolio, liveRiskData]);

  const singleEval = useMemo(() => {
    if (!account || isPortfolio || account.type === 'Backtest') return null;
    return evaluateLiveAccountRisk(account, trades, { extraPnl: floatingExtraPnl });
  }, [account, isPortfolio, trades, floatingExtraPnl]);

  const portfolioEval = useMemo(() => {
    if (!account || !isPortfolio) return null;
    const members = Array.isArray(account.memberAccounts)
      ? account.memberAccounts
      : accounts.filter((a) => a.type === account.type);

    const byAcc = new Map();
    for (const t of trades) {
      if (!t.accountId) continue;
      if (!byAcc.has(t.accountId)) byAcc.set(t.accountId, []);
      byAcc.get(t.accountId).push(t);
    }

    const memberRisks = members
      .map((m) => ({
        account: m,
        risk: evaluateLiveAccountRisk(m, byAcc.get(m.id) || []),
      }))
      .filter((x) => x.risk);

    const totalNet = memberRisks.reduce((s, m) => s + (m.risk.netProfit || 0), 0);
    const totalEquity = memberRisks.reduce((s, m) => s + (m.risk.currentEquity || 0), 0);
    const breachedCount = memberRisks.filter((m) => m.risk.enabled && m.risk.status === 'breached').length;
    const cautionCount = memberRisks.filter((m) => m.risk.enabled && m.risk.status === 'caution').length;
    const copyRisks = detectCorrelatedCopyRisk(members, trades);

    let status = 'safe';
    if (breachedCount > 0) status = 'breached';
    else if (cautionCount > 0 || copyRisks.length > 0) status = 'caution';

    return {
      memberCount: members.length,
      totalEquity,
      totalNet,
      breachedCount,
      cautionCount,
      copyRisks,
      status,
    };
  }, [account, isPortfolio, accounts, trades]);

  if (!account || account.type === 'Backtest') return null;

  if (isPortfolio && portfolioEval) {
    const toneClass = portfolioEval.status === 'breached'
      ? 'is-breached'
      : portfolioEval.status === 'caution'
        ? 'is-caution'
        : '';
    return (
      <>
        <style>{CSS}</style>
        <section className={`rgs-wrap ${toneClass}`} aria-label="Portfolio Risk Overview">
          <div className="rgs-head">
            <div className="rgs-title-row">
              <span className="rgs-status">
                <Layers size={12} />
                Portfolio Mode
              </span>
              <span className="rgs-heading">
                {account.name} · {portfolioEval.memberCount} accounts aggregated
              </span>
            </div>
            <Link to="/manage/accounts" className="rgs-edit-link">
              <SlidersHorizontal size={11} />
              <span>Manage accounts</span>
            </Link>
          </div>

          <div className="rgs-grid">
            <div className="rgs-cell">
              <span className="rgs-k">Combined Equity</span>
              <span className="rgs-v">{fmtMoney(portfolioEval.totalEquity, account.currency)}</span>
              <span className="rgs-meta">
                Net P&amp;L: {fmtSigned(portfolioEval.totalNet, account.currency)}
              </span>
            </div>

            <div className="rgs-cell">
              <span className="rgs-k">Guardrail Status</span>
              <span
                className={`rgs-v ${
                  portfolioEval.breachedCount > 0
                    ? 'neg'
                    : portfolioEval.cautionCount > 0
                      ? 'warn'
                      : 'pos'
                }`}
              >
                {portfolioEval.breachedCount > 0
                  ? `${portfolioEval.breachedCount} Breached`
                  : portfolioEval.cautionCount > 0
                    ? `${portfolioEval.cautionCount} Caution`
                    : 'All Safe'}
              </span>
              <span className="rgs-meta">Across funded/personal accounts</span>
            </div>

            <div className="rgs-cell">
              <span className="rgs-k">Copy-Trade Overlap</span>
              <span className={`rgs-v ${portfolioEval.copyRisks.length > 0 ? 'warn' : 'pos'}`}>
                {portfolioEval.copyRisks.length} clusters
              </span>
              <span className="rgs-meta">
                {portfolioEval.copyRisks.length > 0
                  ? `Latest: ${portfolioEval.copyRisks[0].symbol} ${portfolioEval.copyRisks[0].direction} on ${portfolioEval.copyRisks[0].accountCount} accts`
                  : 'No multi-account concentration clusters'}
              </span>
            </div>
          </div>
        </section>
      </>
    );
  }

  if (!singleEval) return null;

  // Compact unconfigured callout when guardrails are not enabled yet
  if (!singleEval.enabled) {
    return (
      <>
        <style>{CSS}</style>
        <section className="rgs-wrap" aria-label="Risk Guardian">
          <div className="rgs-head" style={{ marginBottom: 0 }}>
            <div className="rgs-title-row">
              <span className="rgs-status">
                <ShieldCheck size={12} />
                Risk Guardian Off
              </span>
              <span className="rgs-sub">
                Enable prop-firm / personal drawdown, daily loss cap &amp; consistency guardrails on <b>{account.name}</b>.
              </span>
            </div>
            <Link to="/manage/accounts" className="rgs-edit-link">
              <SlidersHorizontal size={11} />
              <span>Configure guardrails</span>
            </Link>
          </div>
        </section>
      </>
    );
  }

  const currency = account.currency || 'USD';
  const toneClass = singleEval.status === 'breached'
    ? 'is-breached'
    : singleEval.status === 'caution'
      ? 'is-caution'
      : '';
  const ddColor = singleEval.ddRemaining != null && singleEval.ddRemaining <= 0
    ? '#FB7185'
    : singleEval.ddUsedPct >= (singleEval.profile.warningThresholdPct || 75)
      ? '#E4B45A'
      : '#18D49E';
  const dllColor = singleEval.dailyRemaining != null && singleEval.dailyRemaining <= 0
    ? '#FB7185'
    : singleEval.dailyUsedPct >= (singleEval.profile.warningThresholdPct || 75)
      ? '#E4B45A'
      : '#18D49E';

  return (
    <>
      <style>{CSS}</style>
      <section className={`rgs-wrap ${toneClass}`} aria-label="Risk Guardian">
        <div className="rgs-head">
          <div className="rgs-title-row">
            <span className="rgs-status">
              {singleEval.status === 'breached' ? (
                <ShieldAlert size={12} />
              ) : singleEval.status === 'caution' ? (
                <AlertTriangle size={12} />
              ) : (
                <CheckCircle2 size={12} />
              )}
              {singleEval.status === 'breached'
                ? 'Breached'
                : singleEval.status === 'caution'
                  ? 'Caution'
                  : 'Safe'}
            </span>
            <span className="rgs-heading">
              {singleEval.profile.firmLabel
                ? `${singleEval.profile.firmLabel}${singleEval.profile.planName ? ` · ${singleEval.profile.planName}` : ''}`
                : 'Account Risk Guardian'}
            </span>
            <span className="rgs-sub">
              {ddTypeLabel(singleEval.profile.drawdownType)} · Equity {fmtMoney(singleEval.currentEquity, currency)}
              {floatingExtraPnl !== 0 && ` · Live Float ${fmtSigned(floatingExtraPnl, currency)}`}
            </span>
          </div>

          <Link to="/manage/accounts" className="rgs-edit-link">
            <SlidersHorizontal size={11} />
            <span>Edit guardrails</span>
          </Link>
        </div>

        <div className="rgs-grid">
          <div className="rgs-cell">
            <div className="rgs-cell-top">
              <span className="rgs-k">Drawdown Room</span>
              <span className="rgs-meta">{singleEval.ddUsedPct.toFixed(0)}% used</span>
            </div>
            <span
              className={`rgs-v ${
                singleEval.ddRemaining != null && singleEval.ddRemaining <= 0
                  ? 'neg'
                  : singleEval.ddUsedPct >= (singleEval.profile.warningThresholdPct || 75)
                    ? 'warn'
                    : 'pos'
              }`}
            >
              {singleEval.ddRemaining != null
                ? fmtMoney(singleEval.ddRemaining, currency)
                : 'No DD cap'}
            </span>
            {singleEval.ddRemaining != null && (
              <>
                <div className="rgs-bar">
                  <div
                    className="rgs-bar-fill"
                    style={{ width: `${Math.min(100, singleEval.ddUsedPct)}%`, background: ddColor }}
                  />
                </div>
                <span className="rgs-meta">
                  Floor {fmtMoney(singleEval.floorEquity, currency)} · Peak {fmtMoney(singleEval.referencePeak, currency)}
                </span>
              </>
            )}
          </div>

          <div className="rgs-cell">
            <div className="rgs-cell-top">
              <span className="rgs-k">Daily Loss Room</span>
              <span className="rgs-meta">{singleEval.todayDate}</span>
            </div>
            <span
              className={`rgs-v ${
                singleEval.dailyRemaining != null && singleEval.dailyRemaining <= 0
                  ? 'neg'
                  : singleEval.dailyUsedPct >= (singleEval.profile.warningThresholdPct || 75)
                    ? 'warn'
                    : singleEval.todayPnl >= 0
                      ? 'pos'
                      : ''
              }`}
            >
              {singleEval.dailyRemaining != null
                ? fmtMoney(singleEval.dailyRemaining, currency)
                : fmtSigned(singleEval.todayPnl, currency)}
            </span>
            {singleEval.dailyRemaining != null ? (
              <>
                <div className="rgs-bar">
                  <div
                    className="rgs-bar-fill"
                    style={{ width: `${Math.min(100, singleEval.dailyUsedPct)}%`, background: dllColor }}
                  />
                </div>
                <span className="rgs-meta">Today: {fmtSigned(singleEval.todayPnl, currency)}</span>
              </>
            ) : (
              <span className="rgs-meta">Today P&amp;L ({singleEval.todayTrades} trades)</span>
            )}
          </div>

          <div className="rgs-cell">
            <div className="rgs-cell-top">
              <span className="rgs-k">
                {singleEval.target != null ? 'Profit Target' : 'Net Progress'}
              </span>
              {singleEval.targetProgressPct != null && (
                <span className="rgs-meta">{singleEval.targetProgressPct.toFixed(0)}%</span>
              )}
            </div>
            <span className={`rgs-v ${singleEval.netProfit >= 0 ? 'pos' : 'neg'}`}>
              {fmtSigned(singleEval.netProfit, currency)}
            </span>
            {singleEval.target != null ? (
              <>
                <div className="rgs-bar">
                  <div
                    className="rgs-bar-fill"
                    style={{
                      width: `${Math.min(100, singleEval.targetProgressPct || 0)}%`,
                      background: '#18D49E',
                    }}
                  />
                </div>
                <span className="rgs-meta">Target {fmtMoney(singleEval.target, currency)}</span>
              </>
            ) : (
              <span className="rgs-meta">Cumulative net return</span>
            )}
          </div>

          <div className="rgs-cell">
            <div className="rgs-cell-top">
              <span className="rgs-k">Discipline &amp; Pace</span>
              <span className="rgs-meta">
                {singleEval.profile.consistencyMaxDayPct
                  ? `Best-day cap ${singleEval.profile.consistencyMaxDayPct}%`
                  : 'Pace check'}
              </span>
            </div>
            <span className={`rgs-v ${singleEval.consistencyBreach || singleEval.tiltTriggered ? 'warn' : ''}`}>
              {singleEval.profile.consistencyMaxDayPct
                ? `${singleEval.consistencyPct.toFixed(0)}% best day`
                : `${singleEval.todayTrades}${singleEval.profile.maxTradesPerDay ? `/${singleEval.profile.maxTradesPerDay}` : ''} today`}
            </span>
            <span className="rgs-meta">
              {singleEval.consecutiveLosses > 0
                ? `${singleEval.consecutiveLosses} loss streak`
                : 'Clean streak'}
              {singleEval.bestDayDate ? ` · Top day ${fmtSigned(singleEval.bestDayPnl, currency)}` : ''}
            </span>
          </div>
        </div>

        {singleEval.alerts.length > 0 && (
          <div className="rgs-alerts">
            {singleEval.alerts.map((al) => (
              <span
                key={al.code}
                className={`rgs-alert-item ${al.severity === 'breach' ? 'is-breach' : ''}`}
              >
                {al.severity === 'breach' ? <ShieldAlert size={12} /> : <AlertTriangle size={12} />}
                <span>{al.label}</span>
              </span>
            ))}
          </div>
        )}
      </section>
    </>
  );
}
