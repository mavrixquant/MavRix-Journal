import { useEffect, useRef } from 'react';

// ============================================================================
// Mave Page Bridge & Universal Safe UI Automation Engine
//  - React Page Controller Registry (useMavePageController)
//  - Live Screen Inspector (inspectCurrentScreen)
//  - Safe UI Interactor (performUiAction: click, fill, select, toggle, scroll)
// Strictly excludes [data-mave-ui="true"] and password/secret inputs.
// ============================================================================

const controllers = new Map();
const listeners = new Set();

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

/**
 * Hook for any workspace page to expose its live state and imperative actions
 * to Mave without causing re-renders or stale closures.
 */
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

export async function executePageAction(actionName, params = {}, preferredPageId = null) {
  const list = Array.from(controllers.entries()).reverse();
  for (const [pageId, getter] of list) {
    if (preferredPageId && pageId !== preferredPageId) continue;
    try {
      const desc = getter() || {};
      const fn = desc.actions?.[actionName];
      if (typeof fn === 'function') {
        const res = await fn(params);
        if (res && typeof res === 'object') {
          return { ok: res.ok !== false, pageId, ...res };
        }
        return { ok: true, pageId, summary: `${actionName} completed` };
      }
    } catch (err) {
      return { ok: false, pageId, error: err?.message || `Page action ${actionName} failed.` };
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

// ---------------------------------------------------------------------------
// Safe DOM Inspection & UI Interaction
// ---------------------------------------------------------------------------

const INTERACTIVE_SELECTOR = [
  'button',
  'a[href]',
  'input',
  'textarea',
  'select',
  '[role="tab"]',
  '[role="button"]',
  '[role="menuitem"]',
  '[role="option"]',
  '[role="switch"]',
  '[role="checkbox"]',
  '[role="radio"]',
  '[role="combobox"]',
  '[role="slider"]',
].join(', ');

const SENSITIVE_ATTR_RE = /(password|passcode|secret|api[-_\s]?key|token|pin\b|cvv|ssn)/i;

function isInsideMaveUi(el) {
  return Boolean(el?.closest?.('[data-mave-ui="true"]'));
}

function isSensitiveControl(el) {
  if (!el) return false;
  const type = String(el.getAttribute('type') || '').toLowerCase();
  if (type === 'password') return true;
  const ac = String(el.getAttribute('autocomplete') || '').toLowerCase();
  if (ac.includes('password')) return true;
  const sig = [
    el.getAttribute('name'),
    el.getAttribute('id'),
    el.getAttribute('aria-label'),
    el.getAttribute('placeholder'),
  ]
    .filter(Boolean)
    .join(' ');
  return SENSITIVE_ATTR_RE.test(sig);
}

function isElementVisible(el) {
  if (!el || !el.isConnected) return false;
  if (el.closest('[hidden], [aria-hidden="true"]')) return false;
  const style = window.getComputedStyle(el);
  if (
    style.display === 'none' ||
    style.visibility === 'hidden' ||
    style.pointerEvents === 'none' ||
    Number(style.opacity) === 0
  ) {
    return false;
  }
  const rect = el.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
}

function isElementDisabled(el) {
  return Boolean(el.disabled || el.getAttribute('aria-disabled') === 'true');
}

function getControlLabel(el) {
  if (!el) return '';
  const aria = el.getAttribute('aria-label');
  if (aria) return aria.trim();

  const labelledBy = el.getAttribute('aria-labelledby');
  if (labelledBy) {
    const refText = labelledBy
      .split(/\s+/)
      .map((id) => document.getElementById(id)?.innerText || '')
      .join(' ')
      .trim();
    if (refText) return refText;
  }

  if (el.id) {
    try {
      const labelEl = document.querySelector(`label[for="${CSS.escape(el.id)}"]`);
      if (labelEl?.innerText?.trim()) return labelEl.innerText.trim();
    } catch {
      // ignore invalid selector
    }
  }

  const wrapLabel = el.closest('label');
  if (wrapLabel) {
    const cloneText = String(wrapLabel.innerText || '').trim();
    if (cloneText && cloneText.length <= 80) return cloneText;
  }

  const placeholder = el.getAttribute('placeholder');
  if (placeholder) return placeholder.trim();

  const title = el.getAttribute('title');
  if (title) return title.trim();

  const text = String(el.innerText || el.textContent || '')
    .replace(/\s+/g, ' ')
    .trim();
  if (text) return text.slice(0, 90);

  return el.getAttribute('name') || '';
}

function getControlKind(el) {
  const role = el.getAttribute('role');
  if (role) return role;
  const tag = el.tagName.toLowerCase();
  if (tag === 'input') return `input:${el.getAttribute('type') || 'text'}`;
  return tag;
}

function getScanRoot() {
  const dialogs = Array.from(document.querySelectorAll('[role="dialog"], [role="alertdialog"]'))
    .filter((d) => !isInsideMaveUi(d) && isElementVisible(d));
  if (dialogs.length > 0) {
    return { root: dialogs[dialogs.length - 1], isModal: true };
  }
  const main =
    document.querySelector('.app-shell-content') ||
    document.querySelector('main') ||
    document.body;
  return { root: main, isModal: false };
}

function collectVisibleControls() {
  const { root, isModal } = getScanRoot();
  if (!root) return { root: null, isModal: false, elements: [] };

  const raw = Array.from(root.querySelectorAll(INTERACTIVE_SELECTOR));
  // Include open dropdown/listbox portals outside root (Radix Select/Popover/Menu)
  const portalOptions = Array.from(
    document.querySelectorAll(
      '[role="listbox"] [role="option"], [role="menu"] [role="menuitem"], [data-radix-popper-content-wrapper] button, [data-radix-popper-content-wrapper] [role="option"]'
    )
  );

  const seen = new Set();
  const elements = [];
  for (const el of [...portalOptions, ...raw]) {
    if (seen.has(el)) continue;
    seen.add(el);
    if (isInsideMaveUi(el)) continue;
    if (isSensitiveControl(el)) continue;
    if (!isElementVisible(el)) continue;
    if (isElementDisabled(el)) continue;
    const label = getControlLabel(el);
    if (!label && el.tagName.toLowerCase() !== 'input' && el.tagName.toLowerCase() !== 'select') {
      continue;
    }
    elements.push(el);
  }
  return { root, isModal, elements };
}

function flashMaveElement(el) {
  if (!el || typeof window === 'undefined') return;
  try {
    el.setAttribute('data-mave-flash', '1');
    setTimeout(() => {
      try {
        el.removeAttribute('data-mave-flash');
      } catch {
        // ignore
      }
    }, 220);
  } catch {
    // ignore
  }
}

function resolveTargetElement(target, elements, filterFn = null) {
  const pool = filterFn ? elements.filter(filterFn) : elements;
  const raw = String(target || '').trim();
  if (!raw) return null;

  // 1. Index handle like "#3" or "3"
  const idxMatch = raw.match(/^#?(\d+)$/);
  if (idxMatch) {
    const idx = Number(idxMatch[1]);
    if (elements[idx] && (!filterFn || filterFn(elements[idx]))) {
      return elements[idx];
    }
  }

  const q = raw.toLowerCase();
  // 2. Exact match on label, placeholder, name, or id
  const exact = pool.find((el) => {
    const label = getControlLabel(el).toLowerCase();
    const name = String(el.getAttribute('name') || '').toLowerCase();
    const ph = String(el.getAttribute('placeholder') || '').toLowerCase();
    return label === q || name === q || ph === q;
  });
  if (exact) return exact;

  // 3. Partial match
  const partial = pool.find((el) => {
    const label = getControlLabel(el).toLowerCase();
    const name = String(el.getAttribute('name') || '').toLowerCase();
    const ph = String(el.getAttribute('placeholder') || '').toLowerCase();
    return label.includes(q) || name.includes(q) || ph.includes(q);
  });
  return partial || null;
}

export function inspectCurrentScreen({ maxControls = 65 } = {}) {
  if (typeof document === 'undefined') {
    return { ok: false, error: 'DOM unavailable.' };
  }

  const { root, isModal, elements } = collectVisibleControls();
  const activeController = getActivePageControllerState();

  const headingEl =
    (isModal && root?.querySelector('h1, h2, h3, [role="heading"]')) ||
    document.querySelector('.hb-page-title') ||
    root?.querySelector('h1, h2');
  const heading = headingEl ? String(headingEl.innerText || '').trim().slice(0, 100) : '';

  const controls = elements.slice(0, maxControls).map((el, idx) => {
    const kind = getControlKind(el);
    const label = getControlLabel(el);
    const item = {
      handle: `#${idx}`,
      kind,
      label: label || `(${kind})`,
    };
    if (kind === 'tab' || el.hasAttribute('aria-selected')) {
      item.selected = el.getAttribute('aria-selected') === 'true';
    }
    if (kind === 'switch' || kind === 'checkbox' || el.type === 'checkbox') {
      item.checked =
        el.tagName.toLowerCase() === 'input'
          ? Boolean(el.checked)
          : el.getAttribute('aria-checked') === 'true';
    }
    if (
      (el.tagName.toLowerCase() === 'input' && el.type !== 'checkbox' && el.type !== 'radio') ||
      el.tagName.toLowerCase() === 'textarea' ||
      el.tagName.toLowerCase() === 'select'
    ) {
      item.value = String(el.value ?? '').slice(0, 80);
    }
    return item;
  });

  // Summarize visible tables (headers + first 4 rows)
  const tables = Array.from((root || document).querySelectorAll('table'))
    .filter((t) => !isInsideMaveUi(t) && isElementVisible(t))
    .slice(0, 3)
    .map((table) => {
      const headers = Array.from(table.querySelectorAll('thead th'))
        .map((th) => String(th.innerText || '').trim())
        .filter(Boolean)
        .slice(0, 10);
      const rows = Array.from(table.querySelectorAll('tbody tr')).slice(0, 4).map((tr) =>
        Array.from(tr.querySelectorAll('td'))
          .map((td) => String(td.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 40))
          .slice(0, 10)
      );
      return {
        headers,
        rowCount: table.querySelectorAll('tbody tr').length,
        sampleRows: rows,
      };
    });

  // Visible alerts / status notes
  const alerts = Array.from(document.querySelectorAll('[role="alert"], [data-sonner-toast]'))
    .filter((a) => !isInsideMaveUi(a) && isElementVisible(a))
    .slice(0, 5)
    .map((a) => String(a.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 160))
    .filter(Boolean);

  return {
    ok: true,
    summary: `Inspected ${isModal ? `modal "${heading || 'Dialog'}"` : heading || 'screen'} (${controls.length} controls)`,
    screen: {
      path: window.location.pathname + window.location.search,
      heading,
      isModalOpen: isModal,
      totalControlsFound: elements.length,
      activePageController: activeController,
      controls,
      ...(tables.length ? { tables } : {}),
      ...(alerts.length ? { alerts } : {}),
    },
  };
}

function setReactInputValue(el, value) {
  const str = String(value ?? '');
  const tag = el.tagName.toLowerCase();
  const proto =
    tag === 'textarea'
      ? window.HTMLTextAreaElement?.prototype
      : tag === 'select'
        ? window.HTMLSelectElement?.prototype
        : window.HTMLInputElement?.prototype;
  const descriptor = proto ? Object.getOwnPropertyDescriptor(proto, 'value') : null;
  if (descriptor && typeof descriptor.set === 'function') {
    descriptor.set.call(el, str);
  } else {
    el.value = str;
  }
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
}

export async function performUiAction({ action, target, value, direction, amount } = {}) {
  if (typeof document === 'undefined') {
    return { ok: false, error: 'DOM unavailable.' };
  }

  const act = String(action || 'click').toLowerCase();
  const { root, elements } = collectVisibleControls();

  if (act === 'scroll') {
    if (target) {
      const el = resolveTargetElement(target, elements);
      if (!el) return { ok: false, error: `Could not find control "${target}" to scroll into view.` };
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      flashMaveElement(el);
      return { ok: true, summary: `Scrolled "${getControlLabel(el)}" into view` };
    }
    const container =
      root && root !== document.body && root.scrollHeight > root.clientHeight + 20
        ? root
        : document.scrollingElement || document.documentElement;
    const step = Number(amount) > 0 ? Number(amount) : Math.round(window.innerHeight * 0.65);
    const dir = String(direction || 'down').toLowerCase();
    if (dir === 'top') {
      container.scrollTo({ top: 0, behavior: 'smooth' });
    } else if (dir === 'bottom') {
      container.scrollTo({ top: container.scrollHeight, behavior: 'smooth' });
    } else {
      container.scrollBy({ top: dir === 'up' ? -step : step, behavior: 'smooth' });
    }
    return { ok: true, summary: `Scrolled page ${dir}` };
  }

  if (act === 'click') {
    const el = resolveTargetElement(target, elements);
    if (!el) {
      return {
        ok: false,
        error: `Could not find "${target}" on screen. Run inspect_current_screen to see available controls.`,
      };
    }
    el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    flashMaveElement(el);
    el.focus?.();
    el.click();
    return { ok: true, summary: `Clicked "${getControlLabel(el) || target}"` };
  }

  if (act === 'toggle') {
    const el = resolveTargetElement(target, elements);
    if (!el) {
      return { ok: false, error: `Could not find toggle/checkbox "${target}".` };
    }
    const currentChecked =
      el.tagName.toLowerCase() === 'input'
        ? Boolean(el.checked)
        : el.getAttribute('aria-checked') === 'true';
    const want = typeof value === 'boolean' ? value : null;
    if (want !== null && currentChecked === want) {
      flashMaveElement(el);
      return { ok: true, summary: `"${getControlLabel(el)}" is already ${want ? 'enabled' : 'disabled'}` };
    }
    el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    flashMaveElement(el);
    el.click();
    return {
      ok: true,
      summary: `Toggled "${getControlLabel(el)}" ${want !== null ? (want ? 'on' : 'off') : ''}`.trim(),
    };
  }

  if (act === 'fill') {
    const el = resolveTargetElement(
      target,
      elements,
      (node) =>
        node.tagName.toLowerCase() === 'input' ||
        node.tagName.toLowerCase() === 'textarea' ||
        node.isContentEditable
    );
    if (!el) {
      return { ok: false, error: `Could not find text/number field "${target}".` };
    }
    if (isSensitiveControl(el)) {
      return { ok: false, error: 'Refused to write into a password or secret field.' };
    }
    el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    flashMaveElement(el);
    el.focus?.();
    if (el.isContentEditable) {
      el.textContent = String(value ?? '');
      el.dispatchEvent(new Event('input', { bubbles: true }));
    } else {
      setReactInputValue(el, value);
    }
    return {
      ok: true,
      summary: `Set "${getControlLabel(el) || target}" to "${String(value ?? '').slice(0, 40)}"`,
    };
  }

  if (act === 'select') {
    const el = resolveTargetElement(
      target,
      elements,
      (node) =>
        node.tagName.toLowerCase() === 'select' ||
        node.getAttribute('role') === 'combobox' ||
        node.getAttribute('aria-haspopup') === 'listbox'
    ) || resolveTargetElement(target, elements);

    if (!el) {
      return { ok: false, error: `Could not find dropdown/select "${target}".` };
    }

    const desired = String(value ?? '').trim();
    const desiredLower = desired.toLowerCase();

    if (el.tagName.toLowerCase() === 'select') {
      const opts = Array.from(el.options || []);
      const match =
        opts.find((o) => o.value.toLowerCase() === desiredLower) ||
        opts.find((o) => o.text.trim().toLowerCase() === desiredLower) ||
        opts.find((o) => o.text.trim().toLowerCase().includes(desiredLower));
      if (!match) {
        return {
          ok: false,
          error: `Option "${desired}" not found. Available: ${opts.map((o) => o.text.trim()).slice(0, 12).join(', ')}`,
        };
      }
      flashMaveElement(el);
      setReactInputValue(el, match.value);
      return { ok: true, summary: `Selected "${match.text.trim()}" in ${getControlLabel(el) || target}` };
    }

    // Radix / ARIA combobox or custom dropdown trigger
    el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    flashMaveElement(el);
    el.click();
    await new Promise((r) => setTimeout(r, 80));

    const options = Array.from(
      document.querySelectorAll('[role="option"], [role="menuitem"], [role="menuitemradio"]')
    ).filter((opt) => !isInsideMaveUi(opt) && isElementVisible(opt));

    const picked =
      options.find((o) => String(o.innerText || '').trim().toLowerCase() === desiredLower) ||
      options.find((o) => String(o.innerText || '').trim().toLowerCase().includes(desiredLower));

    if (!picked) {
      return {
        ok: false,
        error: options.length
          ? `Option "${desired}" not in dropdown. Options: ${options.map((o) => o.innerText.trim()).slice(0, 10).join(', ')}`
          : `Opened "${getControlLabel(el)}", but no dropdown options appeared.`,
      };
    }
    flashMaveElement(picked);
    picked.click();
    return {
      ok: true,
      summary: `Selected "${String(picked.innerText || '').trim()}"`,
    };
  }

  return { ok: false, error: `Unsupported UI action: ${action}` };
}
