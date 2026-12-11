import { useSyncExternalStore } from 'react';

export const DENSITIES = Object.freeze(['comfortable', 'compact']);
export const FONT_SIZES = Object.freeze(['small', 'medium', 'large']);
export const REDUCE_MOTION_OPTIONS = Object.freeze(['auto', 'on', 'off']);

export const FONT_SCALE_MAP = Object.freeze({
  small: 0.875,
  medium: 1,
  large: 1.125,
});

export const HEADER_HEIGHT_MAP = Object.freeze({
  comfortable: 68,
  compact: 54,
});

export const DENSITY_ROW_SCALE_MAP = Object.freeze({
  comfortable: 1,
  compact: 0.78,
});

export const FONT_ROW_SCALE_MAP = Object.freeze({
  small: 0.94,
  medium: 1,
  large: 1.12,
});

export function normalizeDensity(value) {
  return DENSITIES.includes(value) ? value : 'comfortable';
}

export function normalizeFontSize(value) {
  return FONT_SIZES.includes(value) ? value : 'medium';
}

export function normalizeReduceMotion(value) {
  return REDUCE_MOTION_OPTIONS.includes(value) ? value : 'auto';
}

export function getSystemPrefersReducedMotion() {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return Boolean(window.matchMedia('(prefers-reduced-motion: reduce)').matches);
}

export function resolveReduceMotion(setting = 'auto', osPrefersReduced = getSystemPrefersReducedMotion()) {
  const normalized = normalizeReduceMotion(setting);
  if (normalized === 'on') return 'reduced';
  if (normalized === 'off') return 'full';
  return osPrefersReduced ? 'reduced' : 'full';
}

export function getDensity() {
  if (typeof document === 'undefined') return 'comfortable';
  const raw = document.documentElement?.dataset?.density ?? document.body?.dataset?.density;
  return normalizeDensity(raw);
}

export function getFontSize() {
  if (typeof document === 'undefined') return 'medium';
  const raw = document.documentElement?.dataset?.fontSize ?? document.body?.dataset?.fontSize;
  return normalizeFontSize(raw);
}

export function getMotion() {
  if (typeof document === 'undefined') return 'full';
  const explicit = document.documentElement?.dataset?.motion ?? document.body?.dataset?.motion;
  if (explicit === 'reduced' || explicit === 'full') return explicit;
  const setting = document.documentElement?.dataset?.reduceMotion ?? document.body?.dataset?.reduceMotion ?? 'auto';
  return resolveReduceMotion(setting);
}

export function isReducedMotion() {
  return getMotion() === 'reduced';
}

export function getScrollBehavior() {
  return isReducedMotion() ? 'auto' : 'smooth';
}

export function getEffectiveRowHeight(baseHeight, density = getDensity(), fontSize = getFontSize()) {
  const dScale = DENSITY_ROW_SCALE_MAP[normalizeDensity(density)] ?? 1;
  const fScale = FONT_ROW_SCALE_MAP[normalizeFontSize(fontSize)] ?? 1;
  return Math.max(26, Math.round(Number(baseHeight || 38) * dScale * fScale));
}

const listeners = new Set();
let observer = null;
let mediaQuery = null;

function notify() {
  for (const listener of listeners) {
    listener();
  }
}

function handleMediaChange() {
  notify();
}

function subscribeAppearance(listener) {
  listeners.add(listener);

  if (typeof document !== 'undefined' && !observer && typeof MutationObserver !== 'undefined') {
    observer = new MutationObserver(notify);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-density', 'data-font-size', 'data-motion', 'data-reduce-motion'],
    });
  }

  if (typeof window !== 'undefined' && !mediaQuery && typeof window.matchMedia === 'function') {
    mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (typeof mediaQuery.addEventListener === 'function') {
      mediaQuery.addEventListener('change', handleMediaChange);
    } else if (typeof mediaQuery.addListener === 'function') {
      mediaQuery.addListener(handleMediaChange);
    }
  }

  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      if (observer) {
        observer.disconnect();
        observer = null;
      }
      if (mediaQuery) {
        if (typeof mediaQuery.removeEventListener === 'function') {
          mediaQuery.removeEventListener('change', handleMediaChange);
        } else if (typeof mediaQuery.removeListener === 'function') {
          mediaQuery.removeListener(handleMediaChange);
        }
        mediaQuery = null;
      }
    }
  };
}

export function useDensity() {
  return useSyncExternalStore(subscribeAppearance, getDensity, () => 'comfortable');
}

export function useFontSize() {
  return useSyncExternalStore(subscribeAppearance, getFontSize, () => 'medium');
}

export function useMotion() {
  return useSyncExternalStore(subscribeAppearance, getMotion, () => 'full');
}

export function useReducedMotion() {
  return useMotion() === 'reduced';
}
