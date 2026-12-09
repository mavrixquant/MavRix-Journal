export const chartTheme = {
  background: 'transparent',

  text: '#949CAB',
  textLight: '#EEF0F5',
  border: 'rgba(255,255,255,.09)',
  grid: 'rgba(255,255,255,.035)',
  crosshair: 'rgba(255,255,255,.30)',

  up: '#18D49E',
  down: '#F45866',
  upWick: '#14B88A',
  downWick: '#DF4454',

  volumeUp: 'rgba(24, 212, 158, 0.32)',
  volumeDown: 'rgba(244, 88, 102, 0.32)',

  get accent() {
    if (typeof window === 'undefined') return '#E4B45A';
    return (
      getComputedStyle(document.documentElement)
        .getPropertyValue('--accent')
        .trim() || '#E4B45A'
    );
  },
};

// '#RRGGBB' + alpha -> rgba(); other formats pass through untouched.
export function alpha(color, a) {
  const c = String(color || '');
  if (c.startsWith('#') && c.length === 7) {
    const r = parseInt(c.slice(1, 3), 16);
    const g = parseInt(c.slice(3, 5), 16);
    const b = parseInt(c.slice(5, 7), 16);
    return `rgba(${r},${g},${b},${a})`;
  }
  return c;
}

// Decimal places for the price scale, by instrument.
export function pricePrecision(symbolInfo, code) {
  const sym = String(code || symbolInfo?.code || '').toUpperCase();
  if (symbolInfo?.category === 'Forex') return sym.includes('JPY') ? 3 : 5;
  return 2;
}
