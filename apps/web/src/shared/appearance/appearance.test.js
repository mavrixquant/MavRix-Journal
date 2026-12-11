import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  normalizeDensity,
  normalizeFontSize,
  normalizeReduceMotion,
  resolveReduceMotion,
  getDensity,
  getFontSize,
  getMotion,
  isReducedMotion,
  getScrollBehavior,
  getEffectiveRowHeight,
} from './appearance';

function setOsReducedMotion(matches) {
  window.matchMedia = vi.fn().mockImplementation((query) => ({
    matches: query === '(prefers-reduced-motion: reduce)' ? matches : false,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }));
}

describe('appearance utilities', () => {
  beforeEach(() => {
    delete document.documentElement.dataset.density;
    delete document.documentElement.dataset.fontSize;
    delete document.documentElement.dataset.motion;
    delete document.documentElement.dataset.reduceMotion;
    delete document.body.dataset.density;
    delete document.body.dataset.fontSize;
    delete document.body.dataset.motion;
    delete document.body.dataset.reduceMotion;
    setOsReducedMotion(false);
  });

  it('normalizes density, fontSize, and reduceMotion values safely', () => {
    expect(normalizeDensity('compact')).toBe('compact');
    expect(normalizeDensity('comfortable')).toBe('comfortable');
    expect(normalizeDensity('unknown')).toBe('comfortable');

    expect(normalizeFontSize('small')).toBe('small');
    expect(normalizeFontSize('medium')).toBe('medium');
    expect(normalizeFontSize('large')).toBe('large');
    expect(normalizeFontSize('huge')).toBe('medium');

    expect(normalizeReduceMotion('auto')).toBe('auto');
    expect(normalizeReduceMotion('on')).toBe('on');
    expect(normalizeReduceMotion('off')).toBe('off');
    expect(normalizeReduceMotion('invalid')).toBe('auto');
  });

  it('resolves motion preference against OS setting', () => {
    expect(resolveReduceMotion('auto', false)).toBe('full');
    expect(resolveReduceMotion('auto', true)).toBe('reduced');
    expect(resolveReduceMotion('on', false)).toBe('reduced');
    expect(resolveReduceMotion('off', true)).toBe('full');
  });

  it('reads current dataset values and computes scroll behavior and row heights', () => {
    document.documentElement.dataset.density = 'compact';
    document.documentElement.dataset.fontSize = 'large';
    document.documentElement.dataset.motion = 'reduced';

    expect(getDensity()).toBe('compact');
    expect(getFontSize()).toBe('large');
    expect(getMotion()).toBe('reduced');
    expect(isReducedMotion()).toBe(true);
    expect(getScrollBehavior()).toBe('auto');
    expect(getEffectiveRowHeight(40, 'comfortable', 'medium')).toBe(40);
    expect(getEffectiveRowHeight(40, 'compact', 'medium')).toBeLessThan(40);
    expect(getEffectiveRowHeight(40, 'comfortable', 'large')).toBeGreaterThan(40);

    document.documentElement.dataset.motion = 'full';
    expect(getScrollBehavior()).toBe('smooth');
  });
});
