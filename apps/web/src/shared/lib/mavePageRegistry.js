import { useEffect, useRef } from 'react';

// ============================================================================
// Shared Page Controller Registry
// Allows any page or shared view (such as TradeLogsView) to expose its live
// state and imperative actions to Mave without creating shared -> features cycles.
// ============================================================================

const controllers = new Map();
const listeners = new Set();
let lastNavigationTs = 0;

export function markMaveNavigation() {
  lastNavigationTs = Date.now();
}

function notifyListeners() {
  for (const fn of listeners) {
    try {
      fn();
    } catch {
      // ignore subscriber errors
    }
  }
}

export function registerMavePageController(pageId, getter) {
  if (!pageId || typeof getter !== 'function') return () => {};
  controllers.set(pageId, getter);
  notifyListeners();
  return () => {
    if (controllers.get(pageId) === getter) {
      controllers.delete(pageId);
      notifyListeners();
    }
  };
}

export function subscribeMavePageBridge(fn) {
  if (typeof fn !== 'function') return () => {};
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function useMavePageController(pageId, descriptor) {
  const ref = useRef(descriptor);
  ref.current = descriptor;

  useEffect(() => {
    if (!pageId) return undefined;
    return registerMavePageController(pageId, () => ref.current || {});
  }, [pageId]);
}

export function getActivePageControllerState() {
  const entries = [];
  for (const [pageId, getter] of controllers.entries()) {
    try {
      const desc = getter() || {};
      const state = typeof desc.getState === 'function' ? desc.getState() : desc.state || {};
      const actionNames = desc.actions ? Object.keys(desc.actions) : [];
      entries.push({ pageId, label: desc.label || pageId, state, availableActions: actionNames });
    } catch {
      // ignore
    }
  }
  return entries.length ? entries[entries.length - 1] : null;
}

function toSnakeCase(str) {
  return String(str || '')
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .replace(/[-\s]+/g, '_')
    .toLowerCase();
}

function findActionHandler(actionName, preferredPageId = null) {
  const target = String(actionName || '').trim();
  if (!target) return null;
  const targetSnake = toSnakeCase(target);
  const list = Array.from(controllers.entries()).reverse();
  for (const [pageId, getter] of list) {
    if (preferredPageId && pageId !== preferredPageId) continue;
    try {
      const desc = getter() || {};
      const actionsMap = desc.actions || {};
      if (typeof actionsMap[target] === 'function') {
        return { pageId, fn: actionsMap[target] };
      }
      const matchedKey = Object.keys(actionsMap).find(
        (k) => toSnakeCase(k) === targetSnake && typeof actionsMap[k] === 'function'
      );
      if (matchedKey) {
        return { pageId, fn: actionsMap[matchedKey] };
      }
    } catch {
      // ignore getter error
    }
  }
  return null;
}

export function waitForPageControllerAction(actionName, preferredPageId = null, timeoutMs = 1800) {
  const immediate = findActionHandler(actionName, preferredPageId);
  if (immediate) return Promise.resolve(immediate);

  return new Promise((resolve) => {
    let settled = false;
    let timer = null;
    const unsub = subscribeMavePageBridge(() => {
      if (settled) return;
      const hit = findActionHandler(actionName, preferredPageId);
      if (hit) {
        settled = true;
        if (timer) clearTimeout(timer);
        unsub();
        resolve(hit);
      }
    });
    timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      unsub();
      resolve(findActionHandler(actionName, preferredPageId));
    }, timeoutMs);
  });
}

export async function executePageAction(actionName, params = {}, preferredPageId = null, options = {}) {
  let handler = findActionHandler(actionName, preferredPageId);
  const justNavigated = Date.now() - lastNavigationTs < 3000;

  if (!handler && (justNavigated || options.waitMs || controllers.size === 0)) {
    handler = await waitForPageControllerAction(
      actionName,
      preferredPageId,
      options.waitMs ?? 1800
    );
  }

  if (handler) {
    try {
      const res = await handler.fn(params);
      if (res && typeof res === 'object') {
        return { ok: res.ok !== false, pageId: handler.pageId, ...res };
      }
      return { ok: true, pageId: handler.pageId, summary: `${actionName} completed` };
    } catch (err) {
      return {
        ok: false,
        pageId: handler.pageId,
        error: err?.message || `Page action ${actionName} failed.`,
      };
    }
  }

  const active = getActivePageControllerState();
  return {
    ok: false,
    error: active
      ? `Action "${actionName}" is not available on "${active.pageId}". Available: ${active.availableActions.join(', ') || 'none'}.`
      : `No page controller mounted for action "${actionName}". Try inspect_current_screen and interact_with_page_ui instead.`,
  };
}
