import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import { apiJson } from '@/shared/api/client';
import {
  getSystemPrefersReducedMotion,
  normalizeDensity,
  normalizeFontSize,
  normalizeReduceMotion,
  resolveReduceMotion,
} from '@/shared/appearance/appearance';

const STORAGE_PREFIX = 'mavrix:settings';
const LEGACY_STORAGE_KEY = 'mavrix:settings';
const WRITE_DEBOUNCE_MS = 600;


export const DEFAULT_SETTINGS = Object.freeze({
  appearance: {
    accentColor: '#E4B45A',
    density: 'comfortable',
    fontSize: 'medium',
    reduceMotion: 'auto',
  },
  preferences: {
    defaultLanding: 'journal',
    timezone: 'auto',
    timeFormat: '24h',
    dateFormat: 'iso',
    confirmDestructive: true,
    dailyTradingTime: null,
    lastAcknowledgedChangelogVersion: null,
    lastAcknowledgedChangelogAt: null,
    onboardingCompletedAt: null,
    onboardingVersion: 0,
    completedPageTours: {},
  },
  notifications: {
    broadcastBanner: true,
    chatNotifications: 'all',
    chatSound: true,
    showTypingInList: true,
  },
  chats: {
    enterToSend: true,
    sendReadReceipts: true,
    showTypingInThread: true,
  },
});


function storageKey(userId) {
  return userId ? `${STORAGE_PREFIX}:${userId}` : `${STORAGE_PREFIX}:anon`;
}

function migrateLegacyKey(userId) {
  if (typeof window === 'undefined' || !userId) return;
  try {
    const legacy = window.localStorage.getItem(LEGACY_STORAGE_KEY);
    if (!legacy) return;
    const nextKey = storageKey(userId);
    if (!window.localStorage.getItem(nextKey)) {
      window.localStorage.setItem(nextKey, legacy);
    }
    window.localStorage.removeItem(LEGACY_STORAGE_KEY);
  } catch {
  }
}

function loadFromStorage(userId) {
  if (typeof window === 'undefined') return DEFAULT_SETTINGS;
  try {
    const raw = window.localStorage.getItem(storageKey(userId));
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw);
    return mergeWithDefaults(parsed);
  } catch {
    return DEFAULT_SETTINGS;
  }
}

function saveToStorage(userId, settings) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(storageKey(userId), JSON.stringify(settings));
  } catch {
  }
}

function mergeWithDefaults(raw) {
  if (!raw || typeof raw !== 'object') return DEFAULT_SETTINGS;
  const merged = {};
  for (const sectionKey of Object.keys(DEFAULT_SETTINGS)) {
    merged[sectionKey] = {
      ...DEFAULT_SETTINGS[sectionKey],
      ...(raw[sectionKey] || {}),
    };
  }
  merged.appearance = {
    ...merged.appearance,
    accentColor:
      typeof merged.appearance.accentColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(merged.appearance.accentColor)
        ? merged.appearance.accentColor
        : DEFAULT_SETTINGS.appearance.accentColor,
    density: normalizeDensity(merged.appearance.density),
    fontSize: normalizeFontSize(merged.appearance.fontSize),
    reduceMotion: normalizeReduceMotion(merged.appearance.reduceMotion),
  };
  return merged;
}


function hexToRgb(hex) {
  const h = String(hex || '').replace('#', '');
  if (h.length !== 6) return null;
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  if ([r, g, b].some((v) => Number.isNaN(v))) return null;
  return { r, g, b };
}

function hexA(hex, alpha) {
  const rgb = hexToRgb(hex);
  if (!rgb) return `rgba(228,180,90,${alpha})`;
  return `rgba(${rgb.r},${rgb.g},${rgb.b},${alpha})`;
}

function lighten(hex, amount = 60) {
  const rgb = hexToRgb(hex);
  if (!rgb) return '#F6DA98';
  const clamp = (v) => Math.max(0, Math.min(255, v));
  const r = clamp(rgb.r + amount);
  const g = clamp(rgb.g + amount);
  const b = clamp(rgb.b + amount);
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
}


const SettingsContext = createContext(null);

export function SettingsProvider({ children, userId = null }) {
  const [settings, setSettings] = useState(() => {
    migrateLegacyKey(userId);
    return loadFromStorage(userId);
  });

  const userIdRef = useRef(userId);
  useEffect(() => { userIdRef.current = userId; }, [userId]);

  const hydratedRef = useRef(false);
  const dirtyBeforeHydrationRef = useRef(false);

  // True once server preferences have been fetched for the current user
  // (or the caller is anonymous). ChangelogModal gates on this so a cleared
  // localStorage can't cause the modal to re-show for an already-seen version.
  const [hydrated, setHydrated] = useState(() => !userId);
  const [osPrefersReduced, setOsPrefersReduced] = useState(() => getSystemPrefersReducedMotion());

  const writeTimerRef = useRef(null);
  const pendingWriteRef = useRef(null);


  useEffect(() => {
    saveToStorage(userId, settings);
  }, [settings, userId]);


  useEffect(() => {
    if (!userId) {
      hydratedRef.current = true;
      setHydrated(true);
      return undefined;
    }

    setHydrated(false);
    let cancelled = false;

    (async () => {
      try {
        const { preferences } = await apiJson('/api/users/preferences');
        if (cancelled) return;

        if (!dirtyBeforeHydrationRef.current) {
          const merged = mergeWithDefaults(preferences);
          setSettings(merged);
        }
      } catch {
      } finally {
        if (!cancelled) {
          hydratedRef.current = true;
          setHydrated(true);
        }
      }
    })();

    return () => { cancelled = true; };
  }, [userId]);


  const scheduleServerWrite = useCallback((next) => {
    pendingWriteRef.current = next;

    if (writeTimerRef.current) clearTimeout(writeTimerRef.current);

    writeTimerRef.current = setTimeout(async () => {
      writeTimerRef.current = null;

      const payload = pendingWriteRef.current;
      pendingWriteRef.current = null;

      const uid = userIdRef.current;
      if (!uid || !hydratedRef.current) return;

      try {
        await apiJson('/api/users/preferences', {
          method: 'PUT',
          body: JSON.stringify({ preferences: payload }),
        });
      } catch {
      }
    }, WRITE_DEBOUNCE_MS);
  }, []);


  useEffect(() => {
    return () => {
      if (writeTimerRef.current) {
        clearTimeout(writeTimerRef.current);
        writeTimerRef.current = null;
      }
      const payload = pendingWriteRef.current;
      pendingWriteRef.current = null;
      const uid = userIdRef.current;
      if (!payload || !uid) return;
      apiJson('/api/users/preferences', {
        method: 'PUT',
        body: JSON.stringify({ preferences: payload }),
      }).catch(() => {});
    };
  }, []);


  const update = useCallback((section, patch) => {
    setSettings((prev) => {
      if (!prev[section]) return prev;
      let nextSection = { ...prev[section], ...patch };
      if (section === 'appearance') {
        nextSection = {
          ...nextSection,
          density: normalizeDensity(nextSection.density),
          fontSize: normalizeFontSize(nextSection.fontSize),
          reduceMotion: normalizeReduceMotion(nextSection.reduceMotion),
        };
      }
      const next = { ...prev, [section]: nextSection };
      if (!hydratedRef.current) dirtyBeforeHydrationRef.current = true;
      scheduleServerWrite(next);
      return next;
    });
  }, [scheduleServerWrite]);

  const reset = useCallback(() => {
    if (!hydratedRef.current) dirtyBeforeHydrationRef.current = true;
    setSettings(DEFAULT_SETTINGS);
    scheduleServerWrite(DEFAULT_SETTINGS);
  }, [scheduleServerWrite]);


  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return undefined;
    }
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (event) => setOsPrefersReduced(Boolean(event.matches));
    setOsPrefersReduced(Boolean(mq.matches));
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', onChange);
      return () => mq.removeEventListener('change', onChange);
    }
    if (typeof mq.addListener === 'function') {
      mq.addListener(onChange);
      return () => mq.removeListener(onChange);
    }
    return undefined;
  }, []);

  const resolvedReduceMotion = resolveReduceMotion(
    settings.appearance.reduceMotion,
    osPrefersReduced
  );
  const isReducedMotion = resolvedReduceMotion === 'reduced';


  useLayoutEffect(() => {
    const root = document.documentElement;
    const accent = settings.appearance.accentColor;

    root.style.setProperty('--accent', accent);
    root.style.setProperty('--accent-2', lighten(accent, 60));
    root.style.setProperty('--accent-soft', hexA(accent, 0.10));
    root.style.setProperty('--accent-soft2', hexA(accent, 0.28));
  }, [settings.appearance.accentColor]);


  useLayoutEffect(() => {
    const STYLE_ID = 'mavrix-reduce-motion';
    let styleEl = document.getElementById(STYLE_ID);
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = STYLE_ID;
      document.head.appendChild(styleEl);
    }

    if (resolvedReduceMotion === 'reduced') {
      styleEl.textContent = `
        *, *::before, *::after {
          animation-duration: .001ms !important;
          animation-delay: 0ms !important;
          animation-iteration-count: 1 !important;
          transition-duration: .001ms !important;
          transition-delay: 0ms !important;
          scroll-behavior: auto !important;
        }
      `;
    } else {
      styleEl.textContent = '';
    }
  }, [resolvedReduceMotion]);


  useLayoutEffect(() => {
    const density = normalizeDensity(settings.appearance.density);
    const fontSize = normalizeFontSize(settings.appearance.fontSize);
    const reduceMotion = normalizeReduceMotion(settings.appearance.reduceMotion);

    const targets = [document.documentElement, document.body].filter(Boolean);
    for (const el of targets) {
      el.dataset.density = density;
      el.dataset.fontSize = fontSize;
      el.dataset.reduceMotion = reduceMotion;
      el.dataset.motion = resolvedReduceMotion;
    }
  }, [
    settings.appearance.density,
    settings.appearance.fontSize,
    settings.appearance.reduceMotion,
    resolvedReduceMotion,
  ]);

  const value = useMemo(
    () => ({
      settings,
      update,
      reset,
      hydrated,
      resolvedReduceMotion,
      isReducedMotion,
      osPrefersReduced,
    }),
    [settings, update, reset, hydrated, resolvedReduceMotion, isReducedMotion, osPrefersReduced]
  );

  return (
    <SettingsContext.Provider value={value}>
      {children}
    </SettingsContext.Provider>
  );
}


export function useSettings() {
  const ctx = useContext(SettingsContext);
  if (!ctx) {
    throw new Error('useSettings must be used inside <SettingsProvider>');
  }
  return ctx;
}