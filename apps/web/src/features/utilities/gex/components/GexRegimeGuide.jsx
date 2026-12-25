import { useState } from 'react';
import { BookOpen, ChevronDown, ChevronUp } from 'lucide-react';

const fmt = (n) =>
  Number.isFinite(n)
    ? n.toLocaleString('en-US', { maximumFractionDigits: 2 })
    : '—';

export default function GexRegimeGuide({ symbol = 'NQ', summary = null }) {
  const [open, setOpen] = useState(false);

  const spot = Number(summary?.scaledSpot ?? summary?.spot);
  const hasFlip =
    summary?.hasGammaFlip !== false && Number.isFinite(Number(summary?.zeroGamma));
  const flip = hasFlip ? Number(summary.zeroGamma) : null;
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
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <BookOpen size={14} className="gxp-icon-accent" />
          <span className="gxp-title">How to read {symbol} dealer gamma</span>
          {summary && (
            <>
              <span className="gxp-dot-sep">·</span>
              <span style={{ fontSize: 12.5, fontWeight: 600, color: isPositive ? '#18D49E' : '#F45866' }}>
                {isPositive ? 'Positive gamma' : 'Negative gamma'}
              </span>
            </>
          )}
        </span>
        {open ? <ChevronUp size={15} className="gxp-muted" /> : <ChevronDown size={15} className="gxp-muted" />}
      </button>

      {open && (
        <div className="gxp-guide-body">
          <div className="gxp-guide-grid">
            <div className="gxp-guide-item">
              <h4>
                Regime:{' '}
                <span style={{ color: isPositive ? '#18D49E' : '#F45866' }}>
                  {hasFlip
                    ? isPositive
                      ? 'Above Zero-Gamma Flip'
                      : 'Below Zero-Gamma Flip'
                    : isPositive
                      ? 'Net Long Gamma'
                      : 'Net Short Gamma'}
                </span>
              </h4>
              <p>
                {hasFlip && Number.isFinite(spot) && flip != null ? (
                  isPositive ? (
                    <>
                      <b className="gxp-mono">{symbol} ({fmt(spot)})</b> sits above the aggregate{' '}
                      <b className="gxp-mono" style={{ color: '#E4B45A' }}>Zero-Gamma Flip ({fmt(flip)})</b>.
                      Dealers tend to buy dips and sell rallies to stay delta-neutral, favoring mean-reversion and pinning.
                    </>
                  ) : (
                    <>
                      <b className="gxp-mono">{symbol} ({fmt(spot)})</b> sits below the aggregate{' '}
                      <b className="gxp-mono" style={{ color: '#E4B45A' }}>Zero-Gamma Flip ({fmt(flip)})</b>.
                      Dealers hedge with the trend, amplifying breakouts and intraday volatility.
                    </>
                  )
                ) : (
                  <>
                    No aggregate zero-gamma crossing was found within ±12% of spot, so regime reflects the overall net dealer gamma sign ({isPositive ? 'dampening volatility' : 'amplifying volatility'}).
                  </>
                )}
              </p>
            </div>

            <div className="gxp-guide-item">
              <h4>Call Wall ({fmt(callWall)}) &amp; Put Wall ({fmt(putWall)})</h4>
              <p>
                Call Wall marks the strike with peak call gamma (overhead resistance / pin magnet). Put Wall marks peak put gamma. When Call Wall and Put Wall share a strike, check the major <b>+GEX</b> and <b>−GEX</b> net nodes for directional boundaries.
              </p>
            </div>

            <div className="gxp-guide-item">
              <h4>
                1D Expected Move ({Number.isFinite(em) && em > 0 ? `±${fmt(em)}` : 'ATM straddle'}) &amp; Methodology
              </h4>
              <p>
                Calculated using full-precision Black-Scholes gamma per 1% spot move (Calls = +GEX, Puts = −GEX) from standard OCC options contracts (~15m delayed CBOE feed). Confirm positioning with fresh <b>Vol/OI ≥ 1.5x</b> activity in the Flow tab.
              </p>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
