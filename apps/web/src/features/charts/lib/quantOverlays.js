import { computeVolumeProfileSummary, getNewYorkClockMinutes } from '@mavrix/shared';

function fmtPrice(n, prec = 2) {
  return Number(n).toLocaleString('en-US', {
    minimumFractionDigits: prec,
    maximumFractionDigits: Math.max(prec, 4),
  });
}

/**
 * Computes Anchored VWAP series starting from `anchorSec` (UTC or display time matching bar.time).
 */
export function computeAnchoredVwap(bars, anchorTime) {
  if (!Array.isArray(bars) || !bars.length || anchorTime == null) return [];
  const startIdx = bars.findIndex((b) => Number(b.time) >= Number(anchorTime));
  if (startIdx < 0) return [];
  const out = [];
  let pv = 0;
  let vol = 0;
  for (let i = startIdx; i < bars.length; i++) {
    const b = bars[i];
    const hlc3 = (Number(b.high) + Number(b.low) + Number(b.close)) / 3;
    const v = Math.max(1, Number(b.volume) || 1);
    pv += hlc3 * v;
    vol += v;
    out.push({ time: b.time, value: pv / vol });
  }
  return out;
}

/**
 * Computes 30-min Market Profile TPO distribution across bars.
 */
export function computeTpoProfile(bars, numBins = 28) {
  const list = Array.isArray(bars) ? bars : [];
  if (list.length < 4) return null;
  let minP = Infinity;
  let maxP = -Infinity;
  for (const b of list) {
    const lo = Number(b.low);
    const hi = Number(b.high);
    if (lo < minP) minP = lo;
    if (hi > maxP) maxP = hi;
  }
  if (!Number.isFinite(minP) || !Number.isFinite(maxP) || maxP <= minP) return null;

  const binsCount = Math.max(10, Math.min(48, numBins));
  const step = (maxP - minP) / binsCount;
  const bins = Array.from({ length: binsCount }, (_, i) => ({
    priceLow: minP + i * step,
    priceHigh: minP + (i + 1) * step,
    priceMid: minP + (i + 0.5) * step,
    periods: new Set(),
  }));

  for (const b of list) {
    const tSec = typeof b.time === 'number' ? b.time : Math.floor(Date.parse(`${b.time}T00:00:00Z`) / 1000);
    const periodKey = Math.floor(tSec / 1800); // 30-minute TPO letter slot
    const loIdx = Math.max(0, Math.min(binsCount - 1, Math.floor((Number(b.low) - minP) / step)));
    const hiIdx = Math.max(0, Math.min(binsCount - 1, Math.floor((Number(b.high) - minP) / step)));
    for (let i = loIdx; i <= hiIdx; i++) {
      bins[i].periods.add(periodKey);
    }
  }

  let pocIdx = 0;
  let totalTpo = 0;
  for (let i = 0; i < bins.length; i++) {
    const c = bins[i].periods.size;
    totalTpo += c;
    if (c > bins[pocIdx].periods.size) pocIdx = i;
  }
  if (totalTpo === 0) return null;

  const target = totalTpo * 0.7;
  let acc = bins[pocIdx].periods.size;
  let lo = pocIdx;
  let hi = pocIdx;
  while (acc < target && (lo > 0 || hi < bins.length - 1)) {
    const downC = lo > 0 ? bins[lo - 1].periods.size : -1;
    const upC = hi < bins.length - 1 ? bins[hi + 1].periods.size : -1;
    if (upC >= downC && hi < bins.length - 1) {
      hi += 1;
      acc += bins[hi].periods.size;
    } else if (lo > 0) {
      lo -= 1;
      acc += bins[lo].periods.size;
    } else {
      break;
    }
  }

  return {
    poc: bins[pocIdx].priceMid,
    vah: bins[hi].priceHigh,
    val: bins[lo].priceLow,
    maxCount: bins[pocIdx].periods.size,
    bins: bins.map((b, idx) => ({
      priceLow: b.priceLow,
      priceHigh: b.priceHigh,
      priceMid: b.priceMid,
      count: b.periods.size,
      inValueArea: idx >= lo && idx <= hi,
    })),
  };
}

const KZ_BANDS = [
  { id: 'london', label: 'LDN KZ', startMin: 2 * 60, endMin: 5 * 60, fill: 'rgba(77,166,255,0.045)', text: 'rgba(77,166,255,0.65)' },
  { id: 'ny_am', label: 'NY AM KZ', startMin: 8 * 60 + 30, endMin: 11 * 60, fill: 'rgba(24,212,158,0.05)', text: 'rgba(24,212,158,0.7)' },
  { id: 'ny_lunch', label: 'LUNCH AVOID', startMin: 12 * 60, endMin: 13 * 60 + 30, fill: 'rgba(244,88,102,0.045)', text: 'rgba(244,88,102,0.65)' },
  { id: 'ny_pm', label: 'NY PM KZ', startMin: 13 * 60 + 30, endMin: 16 * 60, fill: 'rgba(228,180,90,0.045)', text: 'rgba(228,180,90,0.7)' },
];

/**
 * Lightweight-Charts v5 primitive rendering:
 * - Visible Range Volume Profile (VPVR)
 * - Market Profile TPO histogram
 * - ICT Killzone vertical background shading
 */
export class QuantOverlaysPrimitive {
  constructor(getState) {
    this._get = getState;
    this._chart = null;
    this._series = null;
    this._req = null;
    this._view = { zOrder: () => 'bottom', renderer: () => ({ draw: (t) => this._draw(t) }) };
  }

  attached({ chart, series, requestUpdate }) {
    this._chart = chart;
    this._series = series;
    this._req = requestUpdate;
  }

  detached() {
    this._chart = null;
    this._series = null;
    this._req = null;
  }

  updateAllViews() {}
  paneViews() { return [this._view]; }
  redraw() { if (this._chart && this._series) this._req?.(); }

  _draw(target) {
    if (!this._chart || !this._series) return;
    const st = this._get();
    const bars = Array.isArray(st?.bars) ? st.bars : [];
    if (!bars.length) return;
    if (!st.showVpvr && !st.showTpo && !st.showKillzones) return;

    const ts = this._chart.timeScale();
    const s = this._series;
    const range = ts.getVisibleLogicalRange();
    if (!range) return;

    const fromIdx = Math.max(0, Math.floor(range.from));
    const toIdx = Math.min(bars.length - 1, Math.ceil(range.to));
    if (toIdx < fromIdx) return;

    const visibleBars = bars.slice(fromIdx, toIdx + 1);
    const prec = st.precision ?? 2;

    target.useMediaCoordinateSpace(({ context: ctx, mediaSize }) => {
      const W = mediaSize.width;
      const H = mediaSize.height;

      // 1. ICT Killzones Vertical Shading (intraday only)
      if (st.showKillzones && st.interval !== '1d' && visibleBars.length <= 450) {
        const offset = Number(st.displayOffset) || 0;
        let curBand = null;
        let bandStartX = null;

        const flushBand = (endX) => {
          if (!curBand || bandStartX == null) return;
          const bw = Math.max(2, endX - bandStartX);
          ctx.fillStyle = curBand.fill;
          ctx.fillRect(bandStartX, 0, bw, H);
          if (bw >= 28) {
            ctx.font = "700 9px 'JetBrains Mono', monospace";
            ctx.fillStyle = curBand.text;
            ctx.textAlign = 'left';
            ctx.textBaseline = 'top';
            ctx.fillText(curBand.label, bandStartX + 4, 8);
          }
        };

        for (let i = 0; i < visibleBars.length; i++) {
          const b = visibleBars[i];
          const utcMs = (Number(b.time) - offset) * 1000;
          const ny = getNewYorkClockMinutes(utcMs);
          const match = KZ_BANDS.find((band) => ny.minutes >= band.startMin && ny.minutes < band.endMin) || null;
          const x = ts.logicalToCoordinate(fromIdx + i);
          if (x == null) continue;

          if (match?.id !== curBand?.id) {
            flushBand(x);
            curBand = match;
            bandStartX = match ? x : null;
          }
        }
        if (curBand && bandStartX != null) {
          const lastX = ts.logicalToCoordinate(toIdx) ?? W;
          flushBand(lastX + 6);
        }
      }

      // 2. Visible Range Volume Profile (VPVR)
      if (st.showVpvr && visibleBars.length >= 4) {
        const vp = computeVolumeProfileSummary(visibleBars, 36);
        if (vp && vp.bins?.length) {
          const maxVol = Math.max(1e-9, ...vp.bins.map((b) => b.volume));
          const maxBarW = Math.min(130, W * 0.17);
          const anchorRight = st.showTpo ? W - Math.min(95, W * 0.13) - 8 : W - 4;

          for (const b of vp.bins) {
            const yTop = s.priceToCoordinate(b.priceHigh);
            const yBot = s.priceToCoordinate(b.priceLow);
            if (yTop == null || yBot == null) continue;
            const h = Math.max(1.5, Math.abs(yBot - yTop) - 1);
            const y = Math.min(yTop, yBot);
            const bw = (b.volume / maxVol) * maxBarW;
            ctx.fillStyle = b.inValueArea ? 'rgba(77, 166, 255, 0.28)' : 'rgba(148, 156, 171, 0.14)';
            ctx.fillRect(anchorRight - bw, y, bw, h);
          }

          // POC, VAH, VAL lines
          const lines = [
            { price: vp.poc, color: '#E4B45A', label: `POC ${fmtPrice(vp.poc, prec)}`, dash: [] },
            { price: vp.vah, color: 'rgba(24,212,158,0.65)', label: `VAH ${fmtPrice(vp.vah, prec)}`, dash: [4, 4] },
            { price: vp.val, color: 'rgba(244,88,102,0.65)', label: `VAL ${fmtPrice(vp.val, prec)}`, dash: [4, 4] },
          ];
          for (const ln of lines) {
            const y = s.priceToCoordinate(ln.price);
            if (y == null) continue;
            ctx.save();
            ctx.strokeStyle = ln.color;
            ctx.lineWidth = 1;
            ctx.setLineDash(ln.dash);
            ctx.beginPath();
            ctx.moveTo(anchorRight - maxBarW, y);
            ctx.lineTo(W, y);
            ctx.stroke();
            ctx.font = "600 9.5px 'JetBrains Mono', monospace";
            ctx.fillStyle = ln.color;
            ctx.textAlign = 'right';
            ctx.textBaseline = 'bottom';
            ctx.fillText(ln.label, anchorRight - maxBarW - 4, y - 2);
            ctx.restore();
          }
        }
      }

      // 3. Market Profile (TPO)
      if (st.showTpo && visibleBars.length >= 6) {
        const tpo = computeTpoProfile(visibleBars, 26);
        if (tpo && tpo.bins?.length && tpo.maxCount > 0) {
          const maxBarW = Math.min(90, W * 0.13);
          const rightX = W - 4;

          for (const b of tpo.bins) {
            if (b.count === 0) continue;
            const yTop = s.priceToCoordinate(b.priceHigh);
            const yBot = s.priceToCoordinate(b.priceLow);
            if (yTop == null || yBot == null) continue;
            const h = Math.max(2, Math.abs(yBot - yTop) - 1);
            const y = Math.min(yTop, yBot);
            const bw = (b.count / tpo.maxCount) * maxBarW;
            const isPoc = Math.abs(b.priceMid - tpo.poc) < 1e-6;
            ctx.fillStyle = isPoc
              ? 'rgba(228, 180, 90, 0.52)'
              : b.inValueArea
                ? 'rgba(179, 136, 255, 0.30)'
                : 'rgba(179, 136, 255, 0.13)';
            ctx.fillRect(rightX - bw, y, bw, h);
          }

          const yPoc = s.priceToCoordinate(tpo.poc);
          if (yPoc != null) {
            ctx.save();
            ctx.font = "700 9.5px 'JetBrains Mono', monospace";
            ctx.fillStyle = '#B388FF';
            ctx.textAlign = 'right';
            ctx.textBaseline = 'bottom';
            ctx.fillText(`TPO POC ${fmtPrice(tpo.poc, prec)}`, rightX - 2, yPoc - 2);
            ctx.restore();
          }
        }
      }
    });
  }
}
