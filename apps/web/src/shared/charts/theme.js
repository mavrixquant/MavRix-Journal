// Chart.js theme — refined tooltips, softer grid, consistent typography.
// Same exports as before (chartColors, chartFonts, getChartColors, baseTooltip,
// baseAxis, baseCategoryAxis, baseLegend, decimationConfig, baseAnimation),
// so every chart that imports from here keeps working.

export const chartColors = {
  win: '#18D49E',
  winHover: '#3EE5B4',
  loss: '#F45866',
  lossHover: '#F87480',
  be: '#7A8294',

  amber: '#E4B45A',
  amberHover: '#F6DA98',
  amberSoft: 'rgba(228,180,90,.18)',
  amberSoft2: 'rgba(228,180,90,.08)',
  amberFill: 'rgba(228,180,90,.28)',

  blue: '#4DA6FF',
  blueHover: '#70B8FF',

  text: '#9098A9',
  textLight: '#F2F4F8',
  textDim: '#596173',

  grid: 'rgba(255,255,255,.045)',
  zeroLine: 'rgba(255,255,255,.16)',
  threshold: 'rgba(244,88,102,.60)',

  tooltipBg: 'rgba(10,11,14,.96)',
  tooltipBorder: 'rgba(255,255,255,.12)',
};

export const chartFonts = {
  mono: "'JetBrains Mono', ui-monospace, monospace",
  display: "'Outfit', sans-serif",
  body: "'Plus Jakarta Sans', sans-serif",
};

function hexToRgba(hex, alpha) {
  const h = String(hex || '').replace('#', '');
  if (h.length !== 6) return hex;
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  if ([r, g, b].some((n) => Number.isNaN(n))) return hex;
  return `rgba(${r},${g},${b},${alpha})`;
}

function lightenHex(hex, amount = 60) {
  const h = String(hex || '').replace('#', '');
  if (h.length !== 6) return hex;
  const clamp = (v) => Math.max(0, Math.min(255, v));
  const r = clamp(parseInt(h.slice(0, 2), 16) + amount);
  const g = clamp(parseInt(h.slice(2, 4), 16) + amount);
  const b = clamp(parseInt(h.slice(4, 6), 16) + amount);
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
}

export function getChartColors(accentHex) {
  const accent = accentHex || chartColors.amber;
  return {
    ...chartColors,
    amber: accent,
    amberHover: lightenHex(accent, 60),
    amberSoft: hexToRgba(accent, 0.18),
    amberSoft2: hexToRgba(accent, 0.08),
    amberFill: hexToRgba(accent, 0.28),
  };
}

export function baseTooltip(overrides = {}) {
  return {
    enabled: true,
    backgroundColor: chartColors.tooltipBg,
    borderColor: chartColors.tooltipBorder,
    borderWidth: 1,
    padding: { top: 10, right: 12, bottom: 10, left: 12 },
    cornerRadius: 10,
    caretSize: 0,
    caretPadding: 8,
    bodySpacing: 5,
    titleMarginBottom: 8,
    displayColors: false,
    titleColor: chartColors.textLight,
    titleFont: { family: chartFonts.body, size: 12, weight: '600' },
    bodyColor: chartColors.text,
    bodyFont: { family: chartFonts.mono, size: 11 },
    ...overrides,
  };
}

export function baseAxis(overrides = {}) {
  return {
    grid: { color: chartColors.grid, drawBorder: false, drawTicks: false },
    border: { display: false },
    ticks: {
      color: chartColors.text,
      font: { family: chartFonts.mono, size: 10 },
      padding: 8,
    },
    ...overrides,
  };
}

export function baseCategoryAxis(overrides = {}) {
  return {
    grid: { display: false },
    border: { display: false },
    ticks: {
      color: chartColors.text,
      font: { family: chartFonts.body, size: 11, weight: 500 },
      padding: 6,
    },
    ...overrides,
  };
}

export function baseLegend(overrides = {}) {
  return {
    display: true,
    position: 'top',
    align: 'end',
    labels: {
      color: chartColors.text,
      boxWidth: 8,
      boxHeight: 8,
      usePointStyle: true,
      pointStyle: 'circle',
      font: { family: chartFonts.body, size: 11, weight: 500 },
      padding: 16,
    },
    ...overrides,
  };
}

export const decimationConfig = {
  enabled: true,
  algorithm: 'lttb',
  samples: 500,
};

export const baseAnimation = { duration: 380, easing: 'easeOutQuart' };
