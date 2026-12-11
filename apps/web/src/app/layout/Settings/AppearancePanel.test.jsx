import React from 'react';
globalThis.React = React;
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, act, cleanup, waitFor } from '@testing-library/react';
import {
  useDensity,
  useFontSize,
  useMotion,
  useReducedMotion,
} from '@/shared/appearance/appearance';
import { SettingsProvider } from './SettingsProvider';
import AppearancePanel from './panels/AppearancePanel';
import { getResponsiveGridMetrics } from '@/features/dashboard/layout/dashboardLayout';
import { useResponsiveGridMetrics } from '@/features/dashboard/hooks/useResponsiveGridMetrics';

function setOsReducedMotion(matches) {
  const listeners = new Set();
  const mq = {
    matches,
    media: '(prefers-reduced-motion: reduce)',
    onchange: null,
    addListener: vi.fn((cb) => listeners.add(cb)),
    removeListener: vi.fn((cb) => listeners.delete(cb)),
    addEventListener: vi.fn((event, cb) => {
      if (event === 'change') listeners.add(cb);
    }),
    removeEventListener: vi.fn((event, cb) => {
      if (event === 'change') listeners.delete(cb);
    }),
    dispatchEvent: vi.fn(),
  };

  window.matchMedia = vi.fn().mockImplementation((query) => {
    if (query === '(prefers-reduced-motion: reduce)') return mq;
    return {
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    };
  });

  return {
    setMatches(next) {
      mq.matches = next;
      for (const cb of listeners) {
        cb({ matches: next, media: mq.media });
      }
    },
  };
}

function AppearanceObserverProbe() {
  const density = useDensity();
  const fontSize = useFontSize();
  const motion = useMotion();
  const reduced = useReducedMotion();
  const metrics = useResponsiveGridMetrics();
  return (
    <div
      data-testid="probe"
      data-density={density}
      data-font-size={fontSize}
      data-motion={motion}
      data-reduced={String(reduced)}
      data-row-height={String(metrics.rowHeight)}
      data-margin={String(metrics.margin)}
    />
  );
}

describe('SettingsProvider & AppearancePanel integration', () => {
  beforeEach(() => {
    localStorage.clear();
    delete document.documentElement.dataset.density;
    delete document.documentElement.dataset.fontSize;
    delete document.documentElement.dataset.motion;
    delete document.documentElement.dataset.reduceMotion;
    delete document.body.dataset.density;
    delete document.body.dataset.fontSize;
    delete document.body.dataset.motion;
    delete document.body.dataset.reduceMotion;
    const styleEl = document.getElementById('mavrix-reduce-motion');
    if (styleEl) styleEl.remove();
  });

  afterEach(() => {
    cleanup();
  });

  it('returns tighter dashboard grid metrics in compact density', () => {
    for (const width of [1280, 1440, 1920, 2560]) {
      const comfortable = getResponsiveGridMetrics(width, 'comfortable');
      const compact = getResponsiveGridMetrics(width, 'compact');
      expect(compact.rowHeight).toBeLessThan(comfortable.rowHeight);
      expect(compact.margin).toBeLessThan(comfortable.margin);
    }
  });

  it('updates DOM attributes, hooks, and reduce-motion styles when Appearance settings change', async () => {
    setOsReducedMotion(false);

    render(
      <SettingsProvider>
        <AppearancePanel />
        <AppearanceObserverProbe />
      </SettingsProvider>
    );

    const probe = screen.getByTestId('probe');
    expect(document.documentElement.dataset.density).toBe('comfortable');
    expect(document.documentElement.dataset.fontSize).toBe('medium');
    expect(document.documentElement.dataset.reduceMotion).toBe('auto');
    expect(document.documentElement.dataset.motion).toBe('full');
    expect(probe).toHaveAttribute('data-density', 'comfortable');
    expect(probe).toHaveAttribute('data-font-size', 'medium');
    expect(probe).toHaveAttribute('data-motion', 'full');

    const comfortableRowHeight = Number(probe.getAttribute('data-row-height'));

    fireEvent.click(screen.getByRole('button', { name: 'Compact' }));
    expect(document.documentElement.dataset.density).toBe('compact');
    expect(document.body.dataset.density).toBe('compact');
    await waitFor(() => {
      expect(probe).toHaveAttribute('data-density', 'compact');
      expect(Number(probe.getAttribute('data-row-height'))).toBeLessThan(comfortableRowHeight);
    });

    fireEvent.click(screen.getByRole('button', { name: 'Large' }));
    expect(document.documentElement.dataset.fontSize).toBe('large');
    await waitFor(() => {
      expect(probe).toHaveAttribute('data-font-size', 'large');
    });

    fireEvent.click(screen.getByRole('button', { name: 'Small' }));
    expect(document.documentElement.dataset.fontSize).toBe('small');
    await waitFor(() => {
      expect(probe).toHaveAttribute('data-font-size', 'small');
    });

    fireEvent.click(screen.getByRole('button', { name: 'On' }));
    expect(document.documentElement.dataset.reduceMotion).toBe('on');
    expect(document.documentElement.dataset.motion).toBe('reduced');
    expect(document.getElementById('mavrix-reduce-motion')?.textContent).toContain('animation-duration');
    await waitFor(() => {
      expect(probe).toHaveAttribute('data-motion', 'reduced');
      expect(probe).toHaveAttribute('data-reduced', 'true');
    });

    fireEvent.click(screen.getByRole('button', { name: 'Off' }));
    expect(document.documentElement.dataset.reduceMotion).toBe('off');
    expect(document.documentElement.dataset.motion).toBe('full');
    expect(document.getElementById('mavrix-reduce-motion')?.textContent).toBe('');
    await waitFor(() => {
      expect(probe).toHaveAttribute('data-motion', 'full');
    });
  });

  it('respects OS reduced-motion in auto mode and lets Off override it', async () => {
    const osMock = setOsReducedMotion(true);

    render(
      <SettingsProvider>
        <AppearancePanel />
        <AppearanceObserverProbe />
      </SettingsProvider>
    );

    const probe = screen.getByTestId('probe');
    expect(document.documentElement.dataset.reduceMotion).toBe('auto');
    expect(document.documentElement.dataset.motion).toBe('reduced');
    expect(probe).toHaveAttribute('data-reduced', 'true');
    expect(document.getElementById('mavrix-reduce-motion')?.textContent).toContain('scroll-behavior: auto');

    fireEvent.click(screen.getByRole('button', { name: 'Off' }));
    expect(document.documentElement.dataset.reduceMotion).toBe('off');
    expect(document.documentElement.dataset.motion).toBe('full');
    expect(document.getElementById('mavrix-reduce-motion')?.textContent).toBe('');
    await waitFor(() => {
      expect(probe).toHaveAttribute('data-reduced', 'false');
    });

    fireEvent.click(screen.getByRole('button', { name: 'Auto' }));
    expect(document.documentElement.dataset.motion).toBe('reduced');
    await waitFor(() => {
      expect(probe).toHaveAttribute('data-reduced', 'true');
    });

    act(() => {
      osMock.setMatches(false);
    });
    expect(document.documentElement.dataset.motion).toBe('full');
    await waitFor(() => {
      expect(probe).toHaveAttribute('data-reduced', 'false');
    });
  });
});
