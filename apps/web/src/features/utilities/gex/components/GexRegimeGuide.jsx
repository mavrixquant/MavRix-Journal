import { useState } from 'react';
import { BookOpen, ChevronDown, ChevronUp } from 'lucide-react';

const fmt = (n) =>
  Number.isFinite(n)
    ? n.toLocaleString('en-US', { maximumFractionDigits: 2 })
    : '—';

export default function GexRegimeGuide({ symbol = 'NQ', summary = null }) {
  const [open, setOpen] = useState(false);

  const spot = Number(summary?.scaledSpot);
  const flip = Number(summary?.zeroGamma);
  const callWall = Number(summary?.callWall);
  const putWall = Number(summary?.putWall);
  const em = Number(summary?.expectedMovePts);
  const isPositive = summary?.regime !== 'negative_gamma';

  return (
    <section className="gxp-panel">
      <button
        type="button"
        className="gxp-guide-toggle"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
      >
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
          <BookOpen size={14} style={{ color: 'var(--accent)' }} />
          <span className="gxp-title">How to Read &amp; Trade Today&apos;s {symbol} GEX Levels</span>
          {summary && (
            <span
              className="gxp-regime-tag"
              style={{
                color: isPositive ? '#18D49E' : '#F45866',
                borderColor: isPositive ? 'rgba(24,212,158,0.35)' : 'rgba(244,88,102,0.35)',
                background: isPositive ? 'rgba(24,212,158,0.08)' : 'rgba(244,88,102,0.08)',
              }}
            >
              {isPositive ? 'Positive Gamma Mode' : 'Negative Gamma Mode'}
            </span>
          )}
        </span>
        {open ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
      </button>

      {open && (
        <div className="gxp-guide-body">
          <div className="gxp-guide-grid">
            <div className="gxp-guide-item">
              <h4>
                1. Current Regime:{' '}
                <span style={{ color: isPositive ? '#18D49E' : '#F45866' }}>
                  {isPositive ? 'Above Zero-Gamma Flip (+GEX)' : 'Below Zero-Gamma Flip (-GEX)'}
                </span>
              </h4>
              <p>
                {Number.isFinite(spot) && Number.isFinite(flip) ? (
                  isPositive ? (
                    <>
                      <b>{symbol} ({fmt(spot)})</b> is trading above the{' '}
                      <b style={{ color: '#E4B45A' }}>Zero-Gamma Flip ({fmt(flip)})</b>. Dealers
                      are long gamma and tend to hedge by buying dips and selling rips — expect tighter
                      ranges, mean-reversion fades off walls, and pinning.
                    </>
                  ) : (
                    <>
                      <b>{symbol} ({fmt(spot)})</b> is trading below the{' '}
                      <b style={{ color: '#E4B45A' }}>Zero-Gamma Flip ({fmt(flip)})</b>. Dealers
                      are short gamma and hedge in the direction of trend — breakouts accelerate and
                      intraday volatility expands rapidly.
                    </>
                  )
                ) : (
                  'Spot relative to the Zero-Gamma Flip determines whether dealer hedging dampens volatility (positive gamma) or amplifies trend moves (negative gamma).'
                )}
              </p>
            </div>

            <div className="gxp-guide-item">
              <h4>2. Call Wall ({fmt(callWall)}) &amp; Put Wall ({fmt(putWall)})</h4>
              <p>
                The <b style={{ color: '#18D49E' }}>Call Wall</b> marks peak positive call gamma and
                often acts as overhead magnet / profit-taking supply. The{' '}
                <b style={{ color: '#F45866' }}>Put Wall</b> marks peak put gamma and acts as downside
                cushion — a clean break below the Put Wall often triggers sharp liquidation.
              </p>
            </div>

            <div className="gxp-guide-item">
              <h4>
                3. 1D Expected Move ({Number.isFinite(em) && em > 0 ? `±${fmt(em)} pts` : 'ATM Straddle'}) &amp; Delayed Flow
              </h4>
              <p>
                Options market makers price a 1-standard-deviation daily swing using the nearest ATM
                straddle. Use the <b>Delayed Options Flow</b> tab (~15m delayed CBOE chain) to confirm
                whether fresh volume (<b>Vol/OI ≥ 1.5x</b>) is building at key Call/Put walls before taking trades.
              </p>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
