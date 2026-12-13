const STORAGE_KEY = 'mavrix:monte-carlo-presets:v1';

export function loadSavedPresets() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item) =>
        item &&
        typeof item === 'object' &&
        typeof item.id === 'string' &&
        typeof item.name === 'string' &&
        item.config &&
        typeof item.config === 'object'
    );
  } catch {
    return [];
  }
}

export function savePresetToStorage({ name, config }) {
  const trimmed = String(name || '').trim();
  if (!trimmed) throw new Error('Preset name is required');

  const existing = loadSavedPresets();
  const now = new Date().toISOString();
  const matchIdx = existing.findIndex(
    (p) => p.name.toLowerCase() === trimmed.toLowerCase()
  );

  const entry = {
    id: matchIdx >= 0 ? existing[matchIdx].id : `mc-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name: trimmed,
    config,
    updatedAt: now,
  };

  let next;
  if (matchIdx >= 0) {
    next = existing.map((p, idx) => (idx === matchIdx ? entry : p));
  } else {
    next = [entry, ...existing].slice(0, 20);
  }

  localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  return { presets: next, saved: entry };
}

export function deletePresetFromStorage(id) {
  const existing = loadSavedPresets();
  const next = existing.filter((p) => p.id !== id);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  return next;
}

export function restorePresetToStorage(preset) {
  if (!preset || typeof preset !== 'object' || typeof preset.id !== 'string') {
    return loadSavedPresets();
  }
  const existing = loadSavedPresets();
  if (existing.some((p) => p.id === preset.id)) return existing;
  const next = [preset, ...existing].slice(0, 20);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  return next;
}
