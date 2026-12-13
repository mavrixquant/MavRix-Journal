import { useCallback, useRef, useState } from 'react';
import {
  GRID_COLS,
  MAX_LAYOUTS,
  DEFAULT_LAYOUT,
  buildFreshLayout,
  makeLayoutId,
  makeLayoutName,
  upscaleToLg,
} from '@/features/dashboard/layout/dashboardLayout';
import { saveUserLayouts } from '@/features/dashboard/api/layouts';
import { createHistoryStack } from '@/shared/lib/undo';

export const MAX_NAME_LEN = 24;
const DEFAULT_NAME_PATTERN = /^Layout \d+$/;

function cloneLayouts(layouts) {
  return (layouts || []).map((l) => ({
    ...l,
    layout: (l.layout || []).map((it) => ({ ...it })),
  }));
}

/**
 * Edit-mode state machine shared by the Journal and Backtester dashboards.
 * Call editor.bind({ layouts, activeId, setLayouts, setActiveId }) on every render
 * so the hook always edits the latest committed layouts.
 */
export function useDashboardEditor({ userId }) {
  const [editMode, setEditMode] = useState(false);
  const [draftLayouts, setDraftLayouts] = useState(null);
  const [draftActiveId, setDraftActiveId] = useState(null);
  const [renamingId, setRenamingId] = useState(null);
  const [renameValue, setRenameValue] = useState('');
  const [canUndoDraft, setCanUndoDraft] = useState(false);

  const source = useRef({ layouts: [], activeId: null, setLayouts: () => {}, setActiveId: () => {} });
  const editModeRef = useRef(false);
  editModeRef.current = editMode;
  const draftLayoutsRef = useRef(null);
  draftLayoutsRef.current = draftLayouts;
  const draftActiveIdRef = useRef(null);
  draftActiveIdRef.current = draftActiveId;
  const historyRef = useRef(createHistoryStack(40));

  const bind = useCallback((next) => {
    source.current = next;
  }, []);

  const resetRename = () => {
    setRenamingId(null);
    setRenameValue('');
  };

  const pushHistorySnapshot = (layoutsSnapshot, activeIdSnapshot) => {
    if (!layoutsSnapshot) return;
    historyRef.current.push({
      layouts: cloneLayouts(layoutsSnapshot),
      activeId: activeIdSnapshot,
    });
    setCanUndoDraft(true);
  };

  const enterEdit = () => {
    const { layouts, activeId } = source.current;
    if (!layouts.length) return;
    const clone = cloneLayouts(layouts);
    const nextActiveId = activeId || clone[0].id;
    historyRef.current.clear();
    setCanUndoDraft(false);
    draftLayoutsRef.current = clone;
    draftActiveIdRef.current = nextActiveId;
    setDraftLayouts(clone);
    setDraftActiveId(nextActiveId);
    setEditMode(true);
  };

  const cancelEdit = () => {
    historyRef.current.clear();
    setCanUndoDraft(false);
    draftLayoutsRef.current = null;
    draftActiveIdRef.current = null;
    setDraftLayouts(null);
    setDraftActiveId(null);
    resetRename();
    setEditMode(false);
  };

  const saveEdit = () => {
    if (!draftLayouts || !draftActiveId) return;
    const { setLayouts, setActiveId } = source.current;
    setLayouts(draftLayouts);
    setActiveId(draftActiveId);
    if (userId) {
      saveUserLayouts(userId, draftLayouts, draftActiveId).catch((err) =>
        console.error('[layouts] save failed:', err)
      );
    }
    cancelEdit();
  };

  const commitRename = () => {
    if (!renamingId) return;
    const trimmed = renameValue.trim().slice(0, MAX_NAME_LEN);
    const curLayouts = draftLayoutsRef.current;
    const target = (curLayouts || []).find((l) => l.id === renamingId);
    if (trimmed && target && target.name !== trimmed) {
      pushHistorySnapshot(curLayouts, draftActiveIdRef.current);
      const next = curLayouts.map((l) => (l.id === renamingId ? { ...l, name: trimmed } : l));
      draftLayoutsRef.current = next;
      setDraftLayouts(next);
    }
    resetRename();
  };

  const switchDraftLayout = (id) => {
    if (renamingId) commitRename();
    if (id !== draftActiveId) {
      draftActiveIdRef.current = id;
      setDraftActiveId(id);
    }
  };

  const addDraftLayout = () => {
    const curLayouts = draftLayoutsRef.current;
    if (!curLayouts || curLayouts.length >= MAX_LAYOUTS) return;
    pushHistorySnapshot(curLayouts, draftActiveIdRef.current);
    const created = { id: makeLayoutId(), name: makeLayoutName(curLayouts.length), layout: buildFreshLayout() };
    const next = [...curLayouts, created];
    draftLayoutsRef.current = next;
    draftActiveIdRef.current = created.id;
    setDraftLayouts(next);
    setDraftActiveId(created.id);
  };

  const deleteDraftLayout = (id) => {
    const curLayouts = draftLayoutsRef.current;
    if (!curLayouts || curLayouts.length <= 1) return;
    pushHistorySnapshot(curLayouts, draftActiveIdRef.current);
    const remaining = curLayouts.filter((l) => l.id !== id);
    const renumbered = remaining.map((l, idx) =>
      DEFAULT_NAME_PATTERN.test(l.name) ? { ...l, name: makeLayoutName(idx) } : l
    );
    draftLayoutsRef.current = renumbered;
    setDraftLayouts(renumbered);
    if (draftActiveIdRef.current === id) {
      draftActiveIdRef.current = renumbered[0].id;
      setDraftActiveId(renumbered[0].id);
    }
  };

  const startRename = (id, name) => {
    setRenamingId(id);
    setRenameValue(name);
  };

  // Merge x/y/w/h from the grid (in `sourceCols` space) back into the 48-col draft.
  const applyGeometry = (currentLayout, sourceCols) => {
    const curLayouts = draftLayoutsRef.current;
    const curActiveId = draftActiveIdRef.current;
    if (!editModeRef.current || !curActiveId || !curLayouts) return;

    const active = curLayouts.find((l) => l.id === curActiveId);
    if (!active) return;

    const upscaled = upscaleToLg(currentLayout, sourceCols || GRID_COLS);
    const byId = new Map(upscaled.map((it) => [it.i, it]));

    let changed = false;
    const nextItems = active.layout.map((item) => {
      const u = byId.get(item.i);
      if (!u || (item.x === u.x && item.y === u.y && item.w === u.w && item.h === u.h)) return item;
      changed = true;
      return { ...item, x: u.x, y: u.y, w: u.w, h: u.h };
    });
    if (!changed) return;

    pushHistorySnapshot(curLayouts, curActiveId);
    const nextLayouts = curLayouts.map((l) => (l.id === curActiveId ? { ...l, layout: nextItems } : l));
    draftLayoutsRef.current = nextLayouts;
    setDraftLayouts(nextLayouts);
  };

  const toggleVisible = (id) => {
    const curLayouts = draftLayoutsRef.current;
    const curActiveId = draftActiveIdRef.current;
    if (!curLayouts || !curActiveId) return;
    pushHistorySnapshot(curLayouts, curActiveId);
    const nextLayouts = curLayouts.map((l) =>
      l.id !== curActiveId
        ? l
        : { ...l, layout: l.layout.map((it) => (it.i === id ? { ...it, visible: !it.visible } : it)) }
    );
    draftLayoutsRef.current = nextLayouts;
    setDraftLayouts(nextLayouts);
  };

  const handleReset = () => {
    const curLayouts = draftLayoutsRef.current;
    const curActiveId = draftActiveIdRef.current;
    if (!curLayouts || !curActiveId) return;
    pushHistorySnapshot(curLayouts, curActiveId);
    const nextLayouts = curLayouts.map((l) =>
      l.id !== curActiveId ? l : { ...l, layout: DEFAULT_LAYOUT.map((it) => ({ ...it })) }
    );
    draftLayoutsRef.current = nextLayouts;
    setDraftLayouts(nextLayouts);
  };

  const undoDraft = useCallback(() => {
    if (!editModeRef.current) return;
    const prev = historyRef.current.pop();
    if (!prev) return;
    setCanUndoDraft(historyRef.current.canUndo());
    draftLayoutsRef.current = prev.layouts;
    draftActiveIdRef.current = prev.activeId;
    setDraftLayouts(prev.layouts);
    setDraftActiveId(prev.activeId);
    resetRename();
  }, []);

  return {
    bind,
    editMode,
    editModeRef,
    draftLayouts,
    draftActiveId,
    renamingId,
    renameValue,
    setRenameValue,
    canUndoDraft,
    enterEdit,
    cancelEdit,
    saveEdit,
    undoDraft,
    switchDraftLayout,
    addDraftLayout,
    deleteDraftLayout,
    startRename,
    commitRename,
    cancelRename: resetRename,
    applyGeometry,
    toggleVisible,
    handleReset,
  };
}
