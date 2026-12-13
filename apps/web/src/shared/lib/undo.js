import { useMemo, useSyncExternalStore } from 'react';
import { toast } from 'sonner';
import { keepaliveFetch } from '@/shared/api/client';

const EMPTY_KEYS = [];

export function isEditableTarget(target) {
  if (!target || typeof target !== 'object') return false;
  const tag = target.tagName;
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    Boolean(target.isContentEditable)
  );
}

/**
 * Bounded LIFO history stack for multi-step Undo (charts, layout editor, etc.).
 */
export function createHistoryStack(limit = 40) {
  const max = Math.max(1, Number(limit) || 40);
  let items = [];

  return {
    push(snapshot) {
      items = [...items.slice(-(max - 1)), snapshot];
      return items.length;
    },
    pop() {
      if (items.length === 0) return undefined;
      const next = items.slice(0, -1);
      const top = items[items.length - 1];
      items = next;
      return top;
    },
    peek() {
      return items.length > 0 ? items[items.length - 1] : undefined;
    },
    canUndo() {
      return items.length > 0;
    },
    size() {
      return items.length;
    },
    clear() {
      items = [];
    },
  };
}

/**
 * Delayed-commit deletion queue.
 * Keeps single-item deletions optimistic for `defaultDelayMs` (default 8s),
 * lets the user cancel losslessly via toast Undo, and flushes pending deletes
 * with `fetch(..., { keepalive: true })` if the tab closes or reloads mid-window.
 */
export function createPendingDeleteQueue({
  defaultDelayMs = 8000,
  bindUnloadEvents = typeof window !== 'undefined',
} = {}) {
  const entries = new Map();
  const listeners = new Set();
  let cachedKeys = EMPTY_KEYS;
  let unloadBound = false;

  const notify = () => {
    cachedKeys = entries.size === 0 ? EMPTY_KEYS : [...entries.keys()];
    for (const listener of listeners) {
      listener();
    }
  };

  const handleUnload = () => {
    flushAll({ useKeepalive: true });
  };

  const ensureUnloadListeners = () => {
    if (!bindUnloadEvents || unloadBound || typeof window === 'undefined') return;
    window.addEventListener('pagehide', handleUnload);
    window.addEventListener('beforeunload', handleUnload);
    unloadBound = true;
  };

  const detachUnloadListeners = () => {
    if (!unloadBound || typeof window === 'undefined') return;
    window.removeEventListener('pagehide', handleUnload);
    window.removeEventListener('beforeunload', handleUnload);
    unloadBound = false;
  };

  const flush = (key, { useKeepalive = false } = {}) => {
    const entry = entries.get(key);
    if (!entry) return false;
    clearTimeout(entry.timer);
    entries.delete(key);
    notify();

    if (useKeepalive && entry.keepaliveRequest) {
      keepaliveFetch(entry.keepaliveRequest.path, entry.keepaliveRequest.options);
      return true;
    }

    if (typeof entry.commit === 'function') {
      Promise.resolve()
        .then(() => entry.commit())
        .catch((err) => {
          entry.onError?.(err);
        });
    }
    return true;
  };

  const flushAll = ({ useKeepalive = false } = {}) => {
    const keys = [...entries.keys()];
    for (const key of keys) {
      flush(key, { useKeepalive });
    }
  };

  const schedule = ({
    key,
    commit,
    delayMs = defaultDelayMs,
    keepaliveRequest = null,
    onError = null,
  }) => {
    if (!key) throw new Error('Pending delete key is required');
    ensureUnloadListeners();

    const prev = entries.get(key);
    if (prev) clearTimeout(prev.timer);

    const timer = setTimeout(() => {
      flush(key, { useKeepalive: false });
    }, delayMs);

    entries.set(key, { key, timer, commit, keepaliveRequest, onError });
    notify();
  };

  const cancel = (key) => {
    const entry = entries.get(key);
    if (!entry) return false;
    clearTimeout(entry.timer);
    entries.delete(key);
    notify();
    return true;
  };

  const subscribe = (listener) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  };

  const getKeys = () => cachedKeys;

  const has = (key) => entries.has(key);

  const size = () => entries.size;

  const destroy = () => {
    for (const entry of entries.values()) {
      clearTimeout(entry.timer);
    }
    entries.clear();
    notify();
    detachUnloadListeners();
  };

  return {
    schedule,
    cancel,
    flush,
    flushAll,
    has,
    size,
    getKeys,
    subscribe,
    destroy,
  };
}

export const pendingDeletes = createPendingDeleteQueue({ defaultDelayMs: 8000 });

/**
 * Subscribe to active pending-delete keys matching `prefix`, returning a Set of suffixes.
 */
export function usePendingDeleteIds(prefix = '') {
  const keys = useSyncExternalStore(
    pendingDeletes.subscribe,
    pendingDeletes.getKeys,
    () => EMPTY_KEYS
  );

  return useMemo(() => {
    if (!keys.length) return new Set();
    const out = new Set();
    for (const key of keys) {
      if (!prefix) {
        out.add(key);
      } else if (key.startsWith(prefix)) {
        out.add(key.slice(prefix.length));
      }
    }
    return out;
  }, [keys, prefix]);
}

/**
 * Show an actionable Undo toast guarded against duplicate clicks.
 */
export function showUndoToast({
  message,
  description,
  onUndo,
  label = 'Undo',
  duration = 8000,
  onErrorMessage = 'Could not undo change',
}) {
  let undone = false;
  return toast(message, {
    description,
    duration,
    action: {
      label,
      onClick: () => {
        if (undone) return;
        undone = true;
        Promise.resolve()
          .then(() => onUndo?.())
          .catch((err) => {
            toast.error(err?.message || onErrorMessage);
          });
      },
    },
  });
}
