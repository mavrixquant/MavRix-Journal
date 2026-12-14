// Dashboard layout engine (v5 - Simplified).
// Since layouts were wiped, we removed the complex legacy migration blocks.
import {
  DENSITY_ROW_SCALE_MAP,
  getDensity,
  normalizeDensity,
} from '@/shared/appearance/appearance';

export const GRID_COLS = 48;
export const GRID_ROW_HEIGHT = 40;
export const GRID_BREAKPOINTS = { lg: 1180, md: 900, sm: 640, xs: 420, xxs: 0 };
export const GRID_COLS_BY_BP = { lg: 48, md: 32, sm: 16, xs: 8, xxs: 4 };
export const MAX_LAYOUTS = 3;

const P = (i, x, y, w, h, minW, minH) => ({ i, x, y, w, h, minW, minH, visible: true });

// 48-column desktop layout — two-column data desk.
// Left: 0..27 (y=12..30, 18 rows)  |  Right: 27..48 (y=12..30, 18 rows)
export const DEFAULT_LAYOUT = [
  P('kpiGrid',             0,  0, 48,  3, 16, 3),   // pulse ribbon
  P('hero',                0,  3, 20,  9, 20, 8),   // equity — primary anchor
  P('calendar',           20,  3, 28,  9, 12, 9),   // calendar — paired with hero
  P('timeChart',           0, 12, 27,  7, 14, 6),   // left: timing
  P('rollingExpectancy',   0, 19, 14,  5, 10, 4),
  P('distribution',       14, 19, 13,  5, 10, 4),
  P('monthly',             0, 24, 27,  6, 10, 4),
  P('durationWidget',     27, 12, 21,  5, 10, 4),   // right: habits & payoff
  P('categoryCharts',     27, 17, 21,  5, 10, 4),
  P('rrCompare',          27, 22, 21,  4, 10, 4),
  P('advancedKpiGrid',    27, 26, 21,  4, 10, 4),
  P('strategyBreakdown',   0, 30, 48,  6, 16, 4),   // full-width shelf
];

// Heights (in grid rows) used when the grid collapses to 1 column on phones.
const MOBILE_H = {
  kpiGrid: 9, hero: 9, calendar: 10, monthly: 6, rollingExpectancy: 6,
  distribution: 6, timeChart: 7, categoryCharts: 7, rrCompare: 6,
  advancedKpiGrid: 7, durationWidget: 7, strategyBreakdown: 7,
};

// Panels that always take the full row on small tablets (16 cols).
const FULL_ON_SM = new Set(['calendar', 'timeChart', 'categoryCharts', 'strategyBreakdown']);

export function getResponsiveGridMetrics(viewportWidth, density = getDensity()) {
  const w = viewportWidth ?? (typeof window !== 'undefined' ? window.innerWidth : 1280);
  const base =
    w >= 2560
      ? { rowHeight: 64, margin: 24 }
      : w >= 1920
        ? { rowHeight: 56, margin: 22 }
        : w >= 1440
          ? { rowHeight: 48, margin: 20 }
          : { rowHeight: 40, margin: 16 };
  if (normalizeDensity(density) === 'compact') {
    return {
      rowHeight: Math.round(base.rowHeight * DENSITY_ROW_SCALE_MAP.compact),
      margin: Math.max(8, Math.round(base.margin * 0.75)),
    };
  }
  return base;
}

const byPosition = (a, b) => a.y - b.y || a.x - b.x;

function proportional(items, targetCols) {
  const f = targetCols / GRID_COLS;
  return items.map((it) => {
    const w = Math.max(1, Math.min(targetCols, Math.round(it.w * f)));
    const x = Math.max(0, Math.min(targetCols - w, Math.round(it.x * f)));
    return { ...it, x, w, minW: Math.max(1, Math.round((it.minW ?? 1) * f)) };
  });
}

function reflow(items, cols) {
  const out = [];
  let cx = 0;
  let cy = 0;
  let rowH = 0;

  for (const it of [...items].sort(byPosition)) {
    const frac = it.w / GRID_COLS;
    let w;
    if (cols <= 8) w = cols;
    else w = frac >= 0.5 || FULL_ON_SM.has(it.i) ? cols : Math.floor(cols / 2);

    let h = it.h;
    if (cols <= 8) h = MOBILE_H[it.i] ?? it.h;
    else if (it.i === 'kpiGrid') h = 5;

    if (cx + w > cols) {
      cy += rowH;
      cx = 0;
      rowH = 0;
    }
    out.push({ ...it, x: cx, y: cy, w, h, minW: 1, minH: Math.min(it.minH ?? 1, h) });
    cx += w;
    rowH = Math.max(rowH, h);
    if (cx >= cols) {
      cy += rowH;
      cx = 0;
      rowH = 0;
    }
  }
  return out;
}

export function scaleLayoutToBreakpoint(items, targetCols) {
  if (!items?.length) return [];
  if (targetCols >= GRID_COLS) return items.map((it) => ({ ...it }));
  if (targetCols >= 32) return proportional(items, targetCols);
  return reflow(items, targetCols);
}

export function upscaleToLg(items, sourceCols) {
  if (!items?.length || sourceCols === GRID_COLS) return items || [];
  const f = GRID_COLS / sourceCols;
  return items.map((it) => ({
    ...it,
    x: Math.round(it.x * f),
    w: Math.max(1, Math.round(it.w * f)),
  }));
}

export function buildMobileLayout() {
  return reflow(DEFAULT_LAYOUT, 4);
}

export function buildFreshLayout() {
  return DEFAULT_LAYOUT.map((it) => ({ ...it }));
}

export function makeLayoutId() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  return `layout_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

export function makeLayoutName(index) {
  return `Layout ${index + 1}`;
}

export function buildDefaultLayouts() {
  return [{ id: makeLayoutId(), name: makeLayoutName(0), layout: buildFreshLayout() }];
}

// ---- Simplified Migration (Panel set check + untouched v5 gap fix) ----
const DEFAULT_KEY = DEFAULT_LAYOUT.map((i) => i.i).sort().join('|');
const MIN_H_BY_ID = Object.fromEntries(DEFAULT_LAYOUT.map((it) => [it.i, it.minH]));

function isOldDefaultWithRightGap(items) {
  const byId = Object.fromEntries(items.map((it) => [it.i, it]));
  return (
    byId.durationWidget?.x === 27 && byId.durationWidget?.y === 12 && byId.durationWidget?.h === 4 &&
    byId.categoryCharts?.x === 27 && byId.categoryCharts?.y === 16 && byId.categoryCharts?.h === 4 &&
    byId.rrCompare?.x === 27 && byId.rrCompare?.y === 20 && byId.rrCompare?.h === 4 &&
    byId.advancedKpiGrid?.x === 27 && byId.advancedKpiGrid?.y === 24 && byId.advancedKpiGrid?.h === 4 &&
    byId.strategyBreakdown?.y === 30
  );
}

export function isCurrentLayout(items) {
  if (!Array.isArray(items)) return false;
  return items.map((i) => i.i).sort().join('|') === DEFAULT_KEY;
}

export function reconcileLayouts(layouts) {
  if (!Array.isArray(layouts)) return [];
  let changed = false;
  const next = layouts.map((l) => {
    if (!isCurrentLayout(l.layout)) {
      changed = true;
      return { ...l, layout: buildFreshLayout() };
    }
    if (isOldDefaultWithRightGap(l.layout)) {
      changed = true;
      const freshById = Object.fromEntries(DEFAULT_LAYOUT.map((it) => [it.i, it]));
      return {
        ...l,
        layout: l.layout.map((it) => {
          const target = freshById[it.i];
          return target ? { ...target, visible: it.visible !== false } : it;
        }),
      };
    }
    let itemChanged = false;
    const upgraded = l.layout.map((it) => {
      const targetMinH = MIN_H_BY_ID[it.i];
      if (targetMinH && (it.minH == null || it.minH < targetMinH) && it.h >= targetMinH) {
        itemChanged = true;
        return { ...it, minH: targetMinH };
      }
      return it;
    });
    if (itemChanged) {
      changed = true;
      return { ...l, layout: upgraded };
    }
    return l;
  });
  return changed ? next : layouts;
}