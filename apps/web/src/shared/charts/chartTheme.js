export const chartTheme = {
  background: 'transparent',

  text: '#9098A9',
  textLight: '#F2F4F8',
  border: 'rgba(255,255,255,.09)',
  grid: 'rgba(255,255,255,.035)',
  crosshair: 'rgba(255,255,255,.30)',

  up: '#18D49E',
  down: '#F45866',
  upWick: '#14BA8A',
  downWick: '#E04453',

  volumeUp: 'rgba(24, 212, 158, 0.30)',
  volumeDown: 'rgba(244, 88, 102, 0.30)',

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
