import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { ChevronDown, ChevronUp, MousePointerClick, Shield, X } from 'lucide-react';
import { fmtMoney, fmtSigned, toneOf } from '../../lib/format';
import { unrealisedPnl, unrealisedPoints } from '../../lib/replayMath';
import {
  deriveOrderType, orderLabel, plannedRisk, positionFromDrawing,
} from '../../lib/orders';
import { netOf } from '../../lib/sessionStats';

const numOrNull = (v) => (v === '' || v == null || !Number.isFinite(Number(v)) ? null : Number(v));

function OpenPosition({ pos, price, currency, onClose, onScaleIn, onPartialClose, onMoveBe, onAutomation, busy, writable, precision, selected }) {
  const [addQty, setAddQty] = useState('1');
  const [beInput, setBeInput] = useState(pos.breakevenR != null ? String(pos.breakevenR) : '');
  const [trailInput, setTrailInput] = useState(pos.trailingStopPoints != null ? String(pos.trailingStopPoints) : '');
  const [showLegs, setShowLegs] = useState(false);

  const openUnrealised = unrealisedPnl(pos, price);
  const partialPnl = Number(pos.realizedPartialPnl) || 0;
  const netLive = openUnrealised + partialPnl - (Number(pos.commission) || 0);
  const pts = unrealisedPoints(pos, price);
  const long = pos.side !== 'short';
  const curQty = Number(pos.quantity) || 0;
  const legs = Array.isArray(pos.legs) ? pos.legs : [];

  const doPartial = (pct) => {
    const raw = curQty * pct;
    const closeQty = Number(Math.min(curQty, Math.max(0.01, Number(raw.toFixed(4)))));
    if (closeQty >= curQty) {
      onClose(pos);
      return;
    }
    onPartialClose(pos, closeQty);
  };

  return (
    <section className={`rp-card rp-pos${selected ? ' is-selected' : ''}`}>
      <header>
        <span className={`rp-side ${long ? 'is-long' : 'is-short'}`}>{long ? 'LONG' : 'SHORT'}</span>
        <b>{pos.symbol}</b>
        <em>× {curQty}</em>
        <strong className={toneOf(netLive)}>{fmtSigned(netLive, currency)}</strong>
      </header>
      <div className="rp-kv"><span>Avg Entry</span><b>{Number(pos.entryPrice).toFixed(precision)}</b></div>
      <div className="rp-kv"><span>Last</span><b>{price != null ? Number(price).toFixed(precision) : '—'}</b></div>
      <div className="rp-kv"><span>Open points</span><b className={toneOf(pts)}>{pts > 0 ? '+' : ''}{pts.toFixed(2)}</b></div>
      {partialPnl !== 0 && (
        <div className="rp-kv"><span>Realized partials</span><b className={toneOf(partialPnl)}>{fmtSigned(partialPnl, currency)}</b></div>
      )}
      <div className="rp-kv">
        <span>Stop / Target</span>
        <b>{pos.stopLoss ? Number(pos.stopLoss).toFixed(precision) : '—'} / {pos.takeProfit ? Number(pos.takeProfit).toFixed(precision) : '—'}</b>
      </div>

      {/* Partial Close & Scale-In Controls */}
      <div className="rp-field">
        <span>Partial close</span>
        <div className="rp-partials">
          <button type="button" onClick={() => doPartial(0.25)} disabled={busy || !writable || curQty <= 0.01}>25%</button>
          <button type="button" onClick={() => doPartial(0.5)} disabled={busy || !writable || curQty <= 0.01}>50%</button>
          <button type="button" onClick={() => doPartial(0.75)} disabled={busy || !writable || curQty <= 0.01}>75%</button>
          <button type="button" onClick={() => onMoveBe(pos)} disabled={busy || !writable || pos.breakevenTriggered} title="Move stop loss to entry price">
            <Shield size={11} style={{ display: 'inline', verticalAlign: 'middle', marginRight: 2 }} />BE
          </button>
        </div>
      </div>

      <div className="rp-field-row" style={{ marginBottom: 0, gridTemplateColumns: '1fr 68px auto' }}>
        <span>Scale in</span>
        <input
          className="rp-input"
          type="number"
          min="0.01"
          step="any"
          value={addQty}
          onChange={(e) => setAddQty(e.target.value)}
          disabled={busy || !writable}
          aria-label="Scale in quantity"
        />
        <button
          type="button"
          className="rp-btn"
          onClick={() => {
            const aq = numOrNull(addQty);
            if (!aq || aq <= 0) { toast.error('Enter scale-in quantity > 0'); return; }
            onScaleIn(pos, aq);
          }}
          disabled={busy || !writable}
        >
          + Add
        </button>
      </div>

      {/* Auto-BE & Trailing Stop */}
      <div className="rp-two" style={{ alignItems: 'end' }}>
        <label className="rp-field">
          <span>Auto-BE (R)</span>
          <input
            className="rp-input"
            type="number"
            min="0.1"
            step="0.25"
            placeholder="e.g. 1.0"
            value={beInput}
            onChange={(e) => setBeInput(e.target.value)}
            disabled={busy || !writable}
          />
        </label>
        <label className="rp-field">
          <span>Trail Stop (pts)</span>
          <input
            className="rp-input"
            type="number"
            min="0.01"
            step="any"
            placeholder="e.g. 12"
            value={trailInput}
            onChange={(e) => setTrailInput(e.target.value)}
            disabled={busy || !writable}
          />
        </label>
      </div>
      <button
        type="button"
        className="rp-btn rp-wide"
        onClick={() => onAutomation(pos, {
          breakevenR: numOrNull(beInput),
          trailingStopPoints: numOrNull(trailInput),
        })}
        disabled={busy || !writable}
      >
        Apply Auto-BE / Trail
      </button>

      {legs.length > 0 && (
        <div>
          <button
            type="button"
            className="rp-btn rp-wide"
            style={{ height: 26, fontSize: 10.5 }}
            onClick={() => setShowLegs((v) => !v)}
          >
            {showLegs ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
            Execution Legs ({legs.length})
          </button>
          {showLegs && (
            <div className="rp-legs" style={{ marginTop: 6 }}>
              {legs.map((l, idx) => (
                <div key={idx}>
                  <span>{String(l.type || 'fill').toUpperCase()} ×{l.quantity} @ {Number(l.price).toFixed(precision)}</span>
                  <span className={l.pnl != null ? toneOf(l.pnl) : ''}>{l.pnl != null ? fmtSigned(l.pnl, currency) : 'entry'}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <button type="button" className="rp-btn is-danger rp-wide" onClick={() => onClose(pos)} disabled={busy || !writable}>Close full position</button>
    </section>
  );
}

function PendingOrder({ ord, currency, onCancel, busy, writable, precision, selected }) {
  const long = ord.side !== 'short';
  return (
    <section className={`rp-card rp-pend${selected ? ' is-selected' : ''}`}>
      <header>
        <span className={`rp-side ${long ? 'is-long' : 'is-short'}`}>{orderLabel(ord.side, ord.orderType).toUpperCase()}</span>
        <b>{ord.symbol}</b>
        <em>× {ord.quantity}</em>
      </header>
      <div className="rp-kv"><span>Order price</span><b>{Number(ord.orderPrice ?? ord.entryPrice).toFixed(precision)}</b></div>
      <div className="rp-kv"><span>Stop / Target</span><b>{ord.stopLoss ? Number(ord.stopLoss).toFixed(precision) : '—'} / {ord.takeProfit ? Number(ord.takeProfit).toFixed(precision) : '—'}</b></div>
      <p className="rp-sub">Waiting for price to reach the order. {currency ? '' : ''}</p>
      <button type="button" className="rp-btn rp-wide" onClick={() => onCancel(ord)} disabled={busy || !writable}><X size={13} /> Cancel order</button>
    </section>
  );
}

/**
 * Order panel: limit/stop from chart drawings + direct market orders, plus
 * cost model preview, Auto-BE, Trailing Stop, Scale-In & Partial Close.
 */
export default function TradeTicket({
  session, symbol, currentBar, precision, trades, engine, drawing, onPlaced, onArm, selectedTradeId,
}) {
  const cfg = session.propFirmConfig;
  const sim = session.simulationConfig || {};
  const cur = session.currency;
  const writable = engine.writable;
  const price = currentBar?.close ?? null;
  const [qty, setQty] = useState('1');
  const [orderMode, setOrderMode] = useState('limit');
  const [marketSL, setMarketSL] = useState(null);
  const [marketTP, setMarketTP] = useState(null);
  const [useMarketSL, setUseMarketSL] = useState(false);
  const [useMarketTP, setUseMarketTP] = useState(false);
  const [autoBeR, setAutoBeR] = useState('');
  const [trailPts, setTrailPts] = useState('');
  const [error, setError] = useState('');

  const pos = useMemo(() => positionFromDrawing(drawing), [drawing]);
  const type = pos && price != null ? deriveOrderType({ side: pos.side, entry: pos.entry, last: price, precision }) : null;
  const q = numOrNull(qty);
  const plan = pos ? plannedRisk({ ...pos, quantity: q, symbol }) : null;

  const blocked =
    !writable ? 'This session is closed.'
      : engine.openPosition ? `You already have an open ${symbol} position (use Scale-In above).`
        : engine.pendingOrder ? `You already have a pending ${symbol} order. Cancel it first.`
          : price == null ? 'Waiting for price…'
            : null;

  const place = async () => {
    setError('');
    if (!pos) return;
    if (!q || q <= 0) { setError('Enter a quantity above zero.'); return; }
    if (session.type === 'prop' && cfg?.maxPositionSize && q > cfg.maxPositionSize) {
      setError(`Max position size for this account is ${cfg.maxPositionSize}.`); return;
    }
    try {
      const trade = await engine.placeOrder({
        ...pos,
        quantity: q,
        breakevenR: numOrNull(autoBeR),
        trailingStopPoints: numOrNull(trailPts),
      });
      toast.success(
        trade.orderType === 'market'
          ? `${pos.side === 'long' ? 'Bought' : 'Sold'} ${q} ${symbol} @ ${Number(trade.entryPrice).toFixed(precision)}`
          : `${orderLabel(pos.side, trade.orderType)} placed @ ${Number(pos.entry).toFixed(precision)}`,
      );
      onPlaced?.(drawing.id);
    } catch (ex) {
      setError(ex?.message || 'Could not place the order.');
    }
  };

  const placeMarket = async (side) => {
    if (!writable) { setError('This session is closed.'); return; }
    if (engine.openPosition) { setError(`You already have an open ${symbol} position (use Scale-In above).`); return; }
    if (engine.pendingOrder) { setError(`You already have a pending ${symbol} order. Cancel it first.`); return; }
    if (price == null) { setError('Waiting for price…'); return; }
    const qv = numOrNull(qty);
    if (!qv || qv <= 0) { setError('Enter a quantity above zero.'); return; }
    if (session.type === 'prop' && cfg?.maxPositionSize && qv > cfg.maxPositionSize) {
      setError(`Max position size for this account is ${cfg.maxPositionSize}.`); return;
    }
    setError('');
    try {
      const sl = useMarketSL && marketSL ? (side === 'long' ? price - marketSL : price + marketSL) : null;
      const tp = useMarketTP && marketTP ? (side === 'long' ? price + marketTP : price - marketTP) : null;
      await engine.placeOrder({
        side,
        entry: price,
        quantity: qv,
        stopLoss: sl,
        takeProfit: tp,
        breakevenR: numOrNull(autoBeR),
        trailingStopPoints: numOrNull(trailPts),
      });
      toast.success(`${side === 'long' ? 'Bought' : 'Sold'} ${qv} ${symbol} @ ${price}`);
    } catch (ex) {
      setError(ex?.message || 'Could not place the market order.');
    }
  };

  const recent = useMemo(() => [...trades].reverse().slice(0, 6), [trades]);
  const fmtP = (v) => (v == null ? '—' : Number(v).toFixed(precision));

  return (
    <div className="rp-ticket">
      {(sim.spreadTicks > 0 || sim.slippageTicks > 0 || sim.commissionPerUnit > 0) && (
        <div className="rp-cost-pill">
          <span>Sim Costs</span>
          <span>{sim.spreadTicks || 0}t sp · {sim.slippageTicks || 0}t sl · ${sim.commissionPerUnit || 0}/u</span>
        </div>
      )}

      {engine.openPosition && (
        <OpenPosition
          key={engine.openPosition.tradeId}
          pos={engine.openPosition} price={price} currency={cur} precision={precision}
          selected={selectedTradeId === engine.openPosition.tradeId}
          onClose={async (p) => { try { await engine.closeManual(p); toast.success('Position closed'); } catch (e) { toast.error(e?.message || 'Could not close.'); } }}
          onScaleIn={async (p, aq) => { try { await engine.scaleIn(p, { addQuantity: aq }); toast.success(`Scaled in +${aq}`); } catch (e) { toast.error(e?.message || 'Could not scale in.'); } }}
          onPartialClose={async (p, cq) => { try { await engine.partialClose(p, { closeQuantity: cq }); toast.success(`Partial closed ${cq}`); } catch (e) { toast.error(e?.message || 'Could not partial close.'); } }}
          onMoveBe={async (p) => { try { await engine.moveToBreakeven(p); toast.success('Stop loss moved to breakeven'); } catch (e) { toast.error(e?.message || 'Could not move to BE.'); } }}
          onAutomation={async (p, cfgAuto) => { try { await engine.setAutomation(p, cfgAuto); toast.success('Position automation updated'); } catch (e) { toast.error(e?.message || 'Could not update automation.'); } }}
          busy={engine.busy} writable={writable}
        />
      )}

      {engine.pendingOrders.map((o) => (
        <PendingOrder
          key={o.tradeId} ord={o} currency={cur} precision={precision} selected={selectedTradeId === o.tradeId}
          onCancel={async (x) => { try { await engine.cancelOrder(x); toast.success('Order cancelled'); } catch (e) { toast.error(e?.message || 'Could not cancel.'); } }}
          busy={engine.busy} writable={writable}
        />
      ))}

      <section className="rp-card">
        <header className="rp-card-head">
          <b>Place order</b>
          <div className="rp-modes">
            <button type="button" className={orderMode === 'limit' ? 'is-on' : ''} onClick={() => setOrderMode('limit')}>Limit/Stop</button>
            <button type="button" className={orderMode === 'market' ? 'is-on' : ''} onClick={() => setOrderMode('market')}>Market</button>
          </div>
        </header>

        {orderMode === 'market' ? (
          <div className="rp-guide">
            <p>Place a market order:</p>
            <label className="rp-field" style={{ width: '100%' }}>
              <span>Quantity</span>
              <input className="rp-input" type="number" min="0" step="any" value={qty} onChange={(e) => setQty(e.target.value)} disabled={!writable} />
            </label>
            <div className="rp-field-row" style={{ width: '100%' }}>
              <span>Stop Loss</span>
              <div className="rp-toggle">
                <button type="button" className={!useMarketSL ? 'is-on' : ''} onClick={() => setUseMarketSL(false)}>Off</button>
                <button type="button" className={useMarketSL ? 'is-on' : ''} onClick={() => setUseMarketSL(true)}>On</button>
              </div>
              <input
                className="rp-input"
                type="number"
                min="0"
                step="any"
                value={marketSL || ''}
                onChange={(e) => setMarketSL(numOrNull(e.target.value))}
                disabled={!useMarketSL || !writable}
                placeholder="pts"
              />
            </div>
            <div className="rp-field-row" style={{ width: '100%' }}>
              <span>Take Profit</span>
              <div className="rp-toggle">
                <button type="button" className={!useMarketTP ? 'is-on' : ''} onClick={() => setUseMarketTP(false)}>Off</button>
                <button type="button" className={useMarketTP ? 'is-on' : ''} onClick={() => setUseMarketTP(true)}>On</button>
              </div>
              <input
                className="rp-input"
                type="number"
                min="0"
                step="any"
                value={marketTP || ''}
                onChange={(e) => setMarketTP(numOrNull(e.target.value))}
                disabled={!useMarketTP || !writable}
                placeholder="pts"
              />
            </div>
            <div className="rp-two" style={{ width: '100%' }}>
              <label className="rp-field">
                <span>Auto-BE (R)</span>
                <input className="rp-input" type="number" min="0.1" step="0.25" placeholder="Opt" value={autoBeR} onChange={(e) => setAutoBeR(e.target.value)} disabled={!writable} />
              </label>
              <label className="rp-field">
                <span>Trail (pts)</span>
                <input className="rp-input" type="number" min="0.01" step="any" placeholder="Opt" value={trailPts} onChange={(e) => setTrailPts(e.target.value)} disabled={!writable} />
              </label>
            </div>
            <div className="rp-two">
              <button type="button" className={`rp-buy ${orderMode === 'market' ? 'is-on' : ''}`} onClick={() => placeMarket('long')} disabled={!writable}>Buy Market</button>
              <button type="button" className={`rp-sell ${orderMode === 'market' ? 'is-on' : ''}`} onClick={() => placeMarket('short')} disabled={!writable}>Sell Market</button>
            </div>
            {error && <div className="rp-error" role="alert">{error}</div>}
          </div>
        ) : !pos ? (
          <div className="rp-guide">
            <p><MousePointerClick size={16} style={{ display: 'inline', verticalAlign: 'middle', marginRight: '6px' }} /> Mark your trade on the chart: pick <b>Long</b> or <b>Short</b>, click the entry price, then drag the stop and target. Select the position to place it.</p>
            <div className="rp-two">
              <button type="button" className="rp-buy is-on" onClick={() => onArm('rrLong')} disabled={!writable}>Long</button>
              <button type="button" className="rp-sell is-on" onClick={() => onArm('rrShort')} disabled={!writable}>Short</button>
            </div>
          </div>
        ) : (
          <>
            <div className="rp-planhead">
              <span className={`rp-side ${pos.side === 'long' ? 'is-long' : 'is-short'}`}>{pos.side === 'long' ? 'LONG' : 'SHORT'}</span>
              <b>{orderLabel(pos.side, type)}</b>
              <em>{type === 'market' ? 'fills at the last price' : 'rests until price reaches it'}</em>
            </div>
            <div className="rp-kv"><span>Entry</span><b>{fmtP(pos.entry)}</b></div>
            <div className="rp-kv"><span>Stop loss</span><b className="neg">{fmtP(pos.stopLoss)} <i>{plan.riskPts != null ? `(${plan.riskPts.toFixed(2)} pts)` : ''}</i></b></div>
            <div className="rp-kv"><span>Take profit</span><b className="pos">{fmtP(pos.takeProfit)} <i>{plan.rewardPts != null ? `(${plan.rewardPts.toFixed(2)} pts)` : ''}</i></b></div>

            <label className="rp-field">
              <span>Quantity {session.type === 'prop' && cfg?.maxPositionSize ? <i>max {cfg.maxPositionSize}</i> : null}</span>
              <input className="rp-input" type="number" min="0" step="any" value={qty} onChange={(e) => setQty(e.target.value)} disabled={!!blocked} />
            </label>

            <div className="rp-two">
              <label className="rp-field">
                <span>Auto-BE (R)</span>
                <input className="rp-input" type="number" min="0.1" step="0.25" placeholder="Opt" value={autoBeR} onChange={(e) => setAutoBeR(e.target.value)} disabled={!!blocked} />
              </label>
              <label className="rp-field">
                <span>Trail (pts)</span>
                <input className="rp-input" type="number" min="0.01" step="any" placeholder="Opt" value={trailPts} onChange={(e) => setTrailPts(e.target.value)} disabled={!!blocked} />
              </label>
            </div>

            <div className="rp-rr">
              <span>Risk <b className="neg">{plan.risk != null ? fmtMoney(plan.risk, cur, { digits: 0 }) : '—'}</b></span>
              <span>Reward <b className="pos">{plan.reward != null ? fmtMoney(plan.reward, cur, { digits: 0 }) : '—'}</b></span>
              <span>R:R <b>{plan.rr != null ? plan.rr.toFixed(2) : '—'}</b></span>
            </div>

            {error && <div className="rp-error" role="alert">{error}</div>}
            {blocked && <div className="rp-hint">{blocked}</div>}

            <button type="button" className={`rp-submit ${pos.side === 'long' ? 'is-buy' : 'is-sell'}`} onClick={place} disabled={!!blocked || engine.busy}>
              {engine.busy ? 'Working…' : `Place ${orderLabel(pos.side, type)}`}
            </button>
          </>
        )}
      </section>

      <section className="rp-card">
        <header className="rp-card-head"><b>Recent trades</b><em>{trades.length} total</em></header>
        {recent.length === 0 ? (
          <div className="rp-empty">No trades yet.</div>
        ) : (
          <ul className="rp-recent">
            {recent.map((t) => {
              const done = !!t.exitTime;
              const pend = !done && t.orderType !== 'market' && !t.filledAt;
              const n = done ? netOf(t) : null;
              return (
                <li key={t.tradeId}>
                  <span className={`rp-side ${t.side === 'short' ? 'is-short' : 'is-long'}`}>{t.side === 'short' ? 'S' : 'L'}</span>
                  <b>{t.symbol}</b>
                  <em>× {t.quantity}</em>
                  <strong className={n == null ? '' : toneOf(n)}>{done ? fmtSigned(n, cur) : pend ? 'pending' : 'open'}</strong>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
