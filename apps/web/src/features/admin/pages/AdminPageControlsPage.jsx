import { useState, useEffect, useMemo, useRef } from 'react';
import {
  Save,
  RotateCcw,
  Search,
  Lock,
  ShieldAlert,
  Eye,
  X,
  Plus,
  UserCheck,
  UserX,
  CheckCircle2,
  SlidersHorizontal,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  APP_PAGE_REGISTRY,
  DEFAULT_SITE_MAINTENANCE,
  defaultPageRule,
  normalizePageControls,
  normalizeSiteMaintenance,
  resolveEffectivePageAccess,
} from '@mavrix/shared';

import { useAuth } from '@/app/providers/AuthProvider';
import {
  useAdminPageControls,
  useAdminUpdatePageControls,
  useAdminUsers,
} from '../api';
import { useAdminPageHeader } from '../AdminPageHeader';

const CSS = `
  .apc-root { display: flex; flex-direction: column; gap: 18px; }

  .apc-card {
    border-radius: 14px;
    background: linear-gradient(180deg, rgba(16,18,23,.86), rgba(11,13,18,.78));
    border: 1px solid rgba(255,255,255,.07);
    box-shadow: 0 20px 50px -30px rgba(0,0,0,.9), inset 0 1px 0 rgba(255,255,255,.06);
  }
  .apc-card-head {
    padding: 13px 18px;
    border-bottom: 1px solid rgba(255,255,255,.05);
    display: flex; align-items: center; gap: 10px; flex-wrap: wrap;
  }
  .apc-card-title {
    font-size: calc(13px * var(--font-scale, 1)); font-weight: 700; color: #EEF0F5;
  }
  .apc-card-sub {
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(10.5px * var(--font-scale, 1)); color: #949CAB;
  }
  .apc-card-note {
    margin-left: auto;
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(10px * var(--font-scale, 1)); letter-spacing: .06em;
    text-transform: uppercase; color: var(--accent);
    display: inline-flex; align-items: center; gap: 5px;
  }

  .apc-emerg-grid {
    padding: 16px 18px;
    display: grid;
    grid-template-columns: 1.25fr 1fr;
    gap: 16px;
  }
  @media (max-width: 1024px) {
    .apc-emerg-grid { grid-template-columns: 1fr; }
  }

  .apc-emerg-toggle-row {
    display: flex; align-items: center; justify-content: space-between; gap: 16px;
    padding: 12px 14px;
    border-radius: 10px;
    background: rgba(255,255,255,.02);
    border: 1px solid rgba(255,255,255,.06);
  }
  .apc-emerg-toggle-row.is-active {
    background: rgba(244,88,102,.06);
    border-color: rgba(244,88,102,.28);
  }

  .apc-switch {
    position: relative;
    width: 42px; height: 24px;
    border-radius: 99px;
    background: rgba(255,255,255,.08);
    border: 1px solid rgba(255,255,255,.12);
    cursor: pointer;
    flex-shrink: 0;
    transition: background .16s ease, border-color .16s ease;
  }
  .apc-switch.on {
    background: linear-gradient(135deg, var(--accent), var(--accent-2));
    border-color: color-mix(in srgb, var(--accent) 60%, transparent);
  }
  .apc-switch.on.danger {
    background: #F45866;
    border-color: #F45866;
  }
  .apc-switch:disabled { opacity: .4; cursor: not-allowed; }
  .apc-switch-dot {
    position: absolute; top: 2px; left: 2px;
    width: 18px; height: 18px; border-radius: 50%;
    background: #EEF0F5;
    transition: transform .16s ease;
  }
  .apc-switch.on .apc-switch-dot { background: #060709; transform: translateX(18px); }

  .apc-label {
    display: block;
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(10px * var(--font-scale, 1)); font-weight: 700;
    letter-spacing: .09em; text-transform: uppercase;
    color: #949CAB; margin-bottom: 6px;
  }
  .apc-input, .apc-select, .apc-textarea {
    width: 100%;
    padding: 8px 11px;
    background: rgba(6,7,9,.7);
    border: 1px solid rgba(255,255,255,.1);
    border-radius: 9px;
    color: #EEF0F5;
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(12px * var(--font-scale, 1));
    outline: none;
    box-sizing: border-box;
    transition: border-color .16s ease;
  }
  .apc-textarea {
    min-height: 68px; resize: vertical;
    font-family: var(--font-sans, 'Plus Jakarta Sans', system-ui, sans-serif);
    font-size: calc(12.5px * var(--font-scale, 1));
  }
  .apc-input:focus, .apc-select:focus, .apc-textarea:focus {
    border-color: var(--accent);
  }
  .apc-input:disabled, .apc-select:disabled, .apc-textarea:disabled {
    opacity: .5; cursor: not-allowed;
  }

  .apc-toolbar {
    display: flex; align-items: center; justify-content: space-between;
    gap: 12px; flex-wrap: wrap;
    padding: 12px 14px;
    border-radius: 12px;
    background: rgba(16,18,23,.72);
    border: 1px solid rgba(255,255,255,.07);
  }
  .apc-tabs {
    display: flex; align-items: center; gap: 4px; flex-wrap: wrap;
  }
  .apc-tab {
    padding: 6px 10px; border-radius: 8px;
    border: 1px solid transparent;
    background: transparent; color: #949CAB;
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(11px * var(--font-scale, 1)); font-weight: 600;
    cursor: pointer; white-space: nowrap;
    transition: all .14s ease;
  }
  .apc-tab:hover { color: #EEF0F5; background: rgba(255,255,255,.04); }
  .apc-tab.active {
    color: #EEF0F5; background: rgba(255,255,255,.08);
    border-color: rgba(255,255,255,.12);
  }
  .apc-tab-count {
    margin-left: 5px; opacity: .6; font-variant-numeric: tabular-nums;
  }

  .apc-toolbar-right {
    display: flex; align-items: center; gap: 8px; flex-wrap: wrap;
  }
  .apc-search-wrap {
    position: relative; width: 220px;
  }
  .apc-search-wrap svg {
    position: absolute; left: 10px; top: 50%; transform: translateY(-50%);
    color: #5B6474; pointer-events: none;
  }
  .apc-search-input {
    padding-left: 31px;
  }

  .apc-sim-box {
    display: flex; align-items: center; gap: 8px; flex-wrap: wrap;
    padding: 5px 9px; border-radius: 9px;
    background: rgba(6,7,9,.55); border: 1px solid rgba(255,255,255,.08);
  }
  .apc-sim-label {
    display: inline-flex; align-items: center; gap: 5px;
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(10px * var(--font-scale, 1)); text-transform: uppercase;
    letter-spacing: .07em; color: #949CAB;
  }

  .apc-split {
    display: grid;
    grid-template-columns: minmax(0, 1.5fr) minmax(320px, 1fr);
    gap: 16px;
    align-items: start;
  }
  @media (max-width: 1120px) {
    .apc-split { grid-template-columns: 1fr; }
  }

  .apc-group {
    border-radius: 14px;
    background: linear-gradient(180deg, rgba(16,18,23,.86), rgba(11,13,18,.78));
    border: 1px solid rgba(255,255,255,.07);
    overflow: hidden;
    margin-bottom: 14px;
  }
  .apc-group-head {
    padding: 10px 14px;
    background: rgba(255,255,255,.02);
    border-bottom: 1px solid rgba(255,255,255,.05);
    display: flex; align-items: center; justify-content: space-between; gap: 10px;
  }
  .apc-group-title {
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(10.5px * var(--font-scale, 1)); font-weight: 700;
    text-transform: uppercase; letter-spacing: .12em; color: #949CAB;
  }
  .apc-group-actions {
    display: flex; align-items: center; gap: 6px;
  }
  .apc-mini-btn {
    padding: 4px 8px; border-radius: 6px;
    border: 1px solid rgba(255,255,255,.08);
    background: rgba(255,255,255,.03); color: #949CAB;
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(10px * var(--font-scale, 1)); font-weight: 600;
    cursor: pointer; white-space: nowrap;
  }
  .apc-mini-btn:hover:not(:disabled) {
    color: #EEF0F5; border-color: rgba(255,255,255,.18); background: rgba(255,255,255,.06);
  }
  .apc-mini-btn:disabled { opacity: .4; cursor: not-allowed; }

  .apc-row {
    display: grid;
    grid-template-columns: minmax(150px, 1.3fr) auto 108px 66px 88px;
    align-items: center;
    gap: 10px;
    padding: 10px 14px;
    border-bottom: 1px solid rgba(255,255,255,.04);
    cursor: pointer;
    transition: background .12s ease;
  }
  .apc-row:last-child { border-bottom: none; }
  .apc-row:hover { background: rgba(255,255,255,.025); }
  .apc-row.selected {
    background: color-mix(in srgb, var(--accent) 8%, rgba(255,255,255,.02));
  }
  @media (max-width: 820px) {
    .apc-row {
      grid-template-columns: 1fr;
      gap: 8px;
    }
  }

  .apc-page-name {
    font-size: calc(13px * var(--font-scale, 1)); font-weight: 600; color: #EEF0F5;
    display: flex; align-items: center; gap: 6px;
  }
  .apc-dirty-dot {
    width: 6px; height: 6px; border-radius: 50%; background: var(--accent); flex-shrink: 0;
  }
  .apc-page-path {
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(10.5px * var(--font-scale, 1)); color: #5B6474;
    margin-top: 2px;
  }

  .apc-seg {
    display: inline-flex;
    padding: 2px;
    border-radius: 8px;
    background: rgba(6,7,9,.75);
    border: 1px solid rgba(255,255,255,.08);
  }
  .apc-seg-btn {
    padding: 4px 8px;
    border: none;
    border-radius: 6px;
    background: transparent;
    color: #949CAB;
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(10px * var(--font-scale, 1)); font-weight: 600;
    cursor: pointer;
    white-space: nowrap;
  }
  .apc-seg-btn:hover:not(:disabled) { color: #EEF0F5; }
  .apc-seg-btn:disabled { cursor: not-allowed; opacity: .55; }
  .apc-seg-btn.active.live { background: rgba(24,212,158,.18); color: #18D49E; }
  .apc-seg-btn.active.in_development { background: rgba(245,180,65,.18); color: #F5B441; }
  .apc-seg-btn.active.maintenance { background: rgba(244,88,102,.18); color: #F45866; }
  .apc-seg-btn.active.disabled { background: rgba(148,156,171,.18); color: #D1D6E0; }

  .apc-overrides-cell {
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(11px * var(--font-scale, 1));
    font-variant-numeric: tabular-nums;
    text-align: right;
    color: #5B6474;
  }
  .apc-overrides-cell .allow { color: #18D49E; }
  .apc-overrides-cell .block { color: #F45866; }

  .apc-preview-cell {
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(10.5px * var(--font-scale, 1)); font-weight: 700;
    text-align: right; white-space: nowrap;
  }
  .apc-preview-cell.ok { color: #18D49E; }
  .apc-preview-cell.beta { color: #F5B441; }
  .apc-preview-cell.maint { color: #F45866; }
  .apc-preview-cell.indev { color: #F5B441; }
  .apc-preview-cell.pro { color: var(--accent); }
  .apc-preview-cell.hidden { color: #5B6474; }

  .apc-inspector {
    position: sticky; top: 18px;
    border-radius: 14px;
    background: linear-gradient(180deg, rgba(16,18,23,.92), rgba(11,13,18,.86));
    border: 1px solid rgba(255,255,255,.08);
    box-shadow: 0 24px 60px -30px rgba(0,0,0,.95);
    overflow: hidden;
  }
  .apc-inspector-body {
    padding: 16px 18px;
    display: flex; flex-direction: column; gap: 16px;
  }
  .apc-status-grid {
    display: grid; grid-template-columns: 1fr 1fr; gap: 8px;
  }
  .apc-status-opt {
    text-align: left; padding: 9px 11px; border-radius: 9px;
    background: rgba(255,255,255,.02);
    border: 1px solid rgba(255,255,255,.07);
    cursor: pointer; color: #949CAB;
    transition: all .14s ease;
  }
  .apc-status-opt:hover:not(:disabled) {
    border-color: rgba(255,255,255,.18); color: #EEF0F5;
  }
  .apc-status-opt.active {
    background: color-mix(in srgb, var(--accent) 10%, transparent);
    border-color: color-mix(in srgb, var(--accent) 45%, transparent);
    color: #EEF0F5;
  }
  .apc-status-opt:disabled { opacity: .5; cursor: not-allowed; }
  .apc-status-opt-title {
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(11px * var(--font-scale, 1)); font-weight: 700;
    color: #EEF0F5;
  }
  .apc-status-opt-desc {
    font-size: calc(11px * var(--font-scale, 1)); color: #949CAB; margin-top: 2px;
  }

  .apc-user-picker {
    position: relative;
  }
  .apc-user-chips {
    display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px;
  }
  .apc-user-chip {
    display: inline-flex; align-items: center; gap: 6px;
    padding: 4px 8px; border-radius: 7px;
    background: rgba(255,255,255,.04);
    border: 1px solid rgba(255,255,255,.09);
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(10.5px * var(--font-scale, 1)); color: #EEF0F5;
  }
  .apc-user-chip.allow { border-color: rgba(24,212,158,.3); }
  .apc-user-chip.block { border-color: rgba(244,88,102,.3); }
  .apc-user-chip-x {
    background: none; border: none; color: #949CAB; cursor: pointer;
    padding: 0; display: inline-flex; align-items: center;
  }
  .apc-user-chip-x:hover:not(:disabled) { color: #F45866; }

  .apc-dropdown {
    position: absolute; left: 0; right: 0; top: calc(100% + 4px);
    z-index: 40;
    border-radius: 10px;
    background: #13161E;
    border: 1px solid rgba(255,255,255,.12);
    box-shadow: 0 18px 40px rgba(0,0,0,.75);
    max-height: 220px; overflow-y: auto;
  }
  .apc-drop-item {
    width: 100%; text-align: left;
    padding: 8px 11px; border: none; background: transparent;
    border-bottom: 1px solid rgba(255,255,255,.05);
    color: #EEF0F5; cursor: pointer;
    display: flex; align-items: center; justify-content: space-between; gap: 8px;
  }
  .apc-drop-item:last-child { border-bottom: none; }
  .apc-drop-item:hover { background: rgba(255,255,255,.05); }

  .apc-save-bar {
    position: sticky; bottom: 12px; z-index: 20;
    display: flex; align-items: center; justify-content: space-between;
    gap: 12px; flex-wrap: wrap;
    padding: 12px 16px;
    border-radius: 12px;
    background: rgba(13,16,22,.94);
    border: 1px solid rgba(255,255,255,.12);
    box-shadow: 0 20px 50px rgba(0,0,0,.85);
    backdrop-filter: blur(12px);
  }
  .apc-btn {
    display: inline-flex; align-items: center; gap: 7px;
    padding: 8px 15px; border-radius: 9px;
    border: 1px solid rgba(255,255,255,.1);
    background: rgba(255,255,255,.03); color: #949CAB;
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(11.5px * var(--font-scale, 1)); font-weight: 600;
    cursor: pointer; white-space: nowrap;
  }
  .apc-btn:hover:not(:disabled) {
    color: #EEF0F5; border-color: rgba(255,255,255,.22); background: rgba(255,255,255,.06);
  }
  .apc-btn:disabled { opacity: .4; cursor: not-allowed; }
  .apc-btn-primary {
    background: linear-gradient(135deg, var(--accent), var(--accent-2));
    color: #060709; border: none; font-weight: 700;
  }
  .apc-btn-primary:hover:not(:disabled) { color: #060709; filter: brightness(1.06); }
  .apc-loading {
    padding: 60px 24px; text-align: center;
    color: #949CAB; font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(12.5px * var(--font-scale, 1));
  }
`;

const CATEGORY_ORDER = [
  'All',
  'Journal',
  'Markets',
  'Quant & Tools',
  'Workspace',
  'Public & Entry',
];

const STATUS_OPTIONS = [
  { key: 'live', short: 'Live', label: 'Live', desc: 'Normal operation per audience' },
  { key: 'in_development', short: 'In Dev', label: 'In Development', desc: 'Preview for QA & admins only' },
  { key: 'maintenance', short: 'Maint', label: 'Maintenance', desc: 'Temporarily paused with notice' },
  { key: 'disabled', short: 'Off', label: 'Disabled', desc: 'Completely hidden for users' },
];

const VISIBILITY_OPTIONS = [
  { key: 'all', label: 'All Users' },
  { key: 'pro', label: 'PRO Plan' },
  { key: 'admin', label: 'Admins Only' },
  { key: 'allowlist', label: 'Invite-Only' },
];

function toLocalInputValue(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function fromLocalInputValue(val) {
  if (!val || !String(val).trim()) return null;
  const d = new Date(val);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function formatUserLabel(user, fallbackId) {
  if (!user) return fallbackId.slice(0, 10);
  const fullName = [user.firstName, user.lastName].filter(Boolean).join(' ').trim();
  if (fullName && user.username) return `${fullName} (@${user.username})`;
  if (fullName) return `${fullName} (${user.email})`;
  return user.username ? `@${user.username}` : user.email || fallbackId;
}

function previewOutcomeLabel(access) {
  if (!access) return { text: 'Live', cls: 'ok' };
  if (access.state === 'accessible') {
    if (access.previewMode) return { text: 'Beta View', cls: 'beta' };
    if (access.adminBypass) return { text: 'Bypass', cls: 'beta' };
    return { text: 'Live', cls: 'ok' };
  }
  if (access.state === 'maintenance') return { text: 'Maint', cls: 'maint' };
  if (access.state === 'in_development') return { text: 'In Dev', cls: 'indev' };
  if (access.state === 'plan_required') return { text: 'PRO Lock', cls: 'pro' };
  return { text: 'Hidden', cls: 'hidden' };
}

function UserPicker({
  placeholder = 'Search user by email, name, or @username…',
  selectedIds = [],
  onAdd,
  onRemove,
  userDirectory,
  onRememberUsers,
  disabled,
  chipTone = 'allow',
  emptyText = 'No users assigned.',
  singleSelect = false,
}) {
  const [query, setQuery] = useState('');
  const [debounced, setDebounced] = useState('');
  const [open, setOpen] = useState(false);
  const wrapRef = useRef(null);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(query.trim()), 220);
    return () => clearTimeout(t);
  }, [query]);

  useEffect(() => {
    const onDoc = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, []);

  const searchEnabled = open && !disabled;
  const usersQuery = useAdminUsers(
    searchEnabled ? { search: debounced, limit: 8 } : { limit: 1 }
  );

  const candidates = useMemo(() => {
    const rows = usersQuery.data?.users || [];
    if (rows.length > 0 && onRememberUsers) {
      onRememberUsers(rows);
    }
    const chosen = new Set(selectedIds);
    return rows.filter((u) => !chosen.has(u.id));
  }, [usersQuery.data, selectedIds, onRememberUsers]);

  return (
    <div className="apc-user-picker" ref={wrapRef}>
      <div style={{ position: 'relative' }}>
        <Search
          size={13}
          style={{
            position: 'absolute',
            left: 10,
            top: '50%',
            transform: 'translateY(-50%)',
            color: '#5B6474',
            pointerEvents: 'none',
          }}
        />
        <input
          type="text"
          className="apc-input apc-search-input"
          value={query}
          disabled={disabled}
          placeholder={placeholder}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
        />
      </div>

      {open && !disabled && (
        <div className="apc-dropdown">
          {usersQuery.isFetching && candidates.length === 0 ? (
            <div style={{ padding: '10px 12px', fontSize: 11, color: '#949CAB' }}>
              Searching users…
            </div>
          ) : candidates.length === 0 ? (
            <div style={{ padding: '10px 12px', fontSize: 11, color: '#5B6474' }}>
              No matching users
            </div>
          ) : (
            candidates.map((u) => (
              <button
                key={u.id}
                type="button"
                className="apc-drop-item"
                onClick={() => {
                  onAdd(u);
                  setQuery('');
                  if (singleSelect) setOpen(false);
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 12, fontWeight: 600, color: '#EEF0F5' }}>
                    {[u.firstName, u.lastName].filter(Boolean).join(' ') || u.email}
                  </div>
                  <div
                    style={{
                      fontFamily: "'JetBrains Mono', monospace",
                      fontSize: 10.5,
                      color: '#949CAB',
                    }}
                  >
                    {u.email}
                    {u.username ? ` · @${u.username}` : ''}
                    {` · ${u.plan || 'free'}`}
                  </div>
                </div>
                <Plus size={13} style={{ color: 'var(--accent)', flexShrink: 0 }} />
              </button>
            ))
          )}
        </div>
      )}

      {!singleSelect && (
        <div className="apc-user-chips">
          {selectedIds.length === 0 ? (
            <span style={{ fontSize: 11, color: '#5B6474' }}>{emptyText}</span>
          ) : (
            selectedIds.map((uid) => (
              <span key={uid} className={`apc-user-chip ${chipTone}`}>
                <span>{formatUserLabel(userDirectory[uid], uid)}</span>
                <button
                  type="button"
                  className="apc-user-chip-x"
                  disabled={disabled}
                  onClick={() => onRemove(uid)}
                  aria-label="Remove user"
                >
                  <X size={12} />
                </button>
              </span>
            ))
          )}
        </div>
      )}
    </div>
  );
}

export default function AdminPageControlsPage() {
  const { user: me } = useAuth();
  const isSuper = me?.role === 'superadmin';

  useAdminPageHeader({
    eyebrow: 'System',
    title: 'Page Controls',
    subtitle: isSuper
      ? 'Per-page lifecycle, maintenance windows, and user visibility governance'
      : 'Per-page lifecycle and visibility overview · read-only (superadmin required to save)',
  });

  const { data: server, isLoading } = useAdminPageControls();
  const updateMutation = useAdminUpdatePageControls();

  const [draftSiteMaint, setDraftSiteMaint] = useState(DEFAULT_SITE_MAINTENANCE);
  const [draftControls, setDraftControls] = useState(() => normalizePageControls({}));
  const [userDirectory, setUserDirectory] = useState({});
  const [selectedKey, setSelectedKey] = useState(APP_PAGE_REGISTRY[0].key);

  const [categoryTab, setCategoryTab] = useState('All');
  const [searchText, setSearchText] = useState('');
  const [stateFilter, setStateFilter] = useState('all'); // 'all' | 'restricted' | 'overrides'

  const [simMode, setSimMode] = useState('actual'); // 'actual' | 'free' | 'pro' | 'user'
  const [simSpecificUser, setSimSpecificUser] = useState(null);

  useEffect(() => {
    if (!server) return;
    setDraftSiteMaint(normalizeSiteMaintenance(server.siteMaintenance));
    setDraftControls(normalizePageControls(server.pageControls));
    if (server.userMap) {
      setUserDirectory((prev) => ({ ...prev, ...server.userMap }));
    }
  }, [server]);

  const rememberUsers = useMemo(
    () => (users) => {
      setUserDirectory((prev) => {
        let changed = false;
        const next = { ...prev };
        for (const u of users) {
          if (u?.id && !next[u.id]) {
            next[u.id] = u;
            changed = true;
          }
        }
        return changed ? next : prev;
      });
    },
    []
  );

  const dirtySummary = useMemo(() => {
    if (!server) return { siteChanged: false, changedKeys: [], totalChanges: 0 };
    const baseMaint = normalizeSiteMaintenance(server.siteMaintenance);
    const baseControls = normalizePageControls(server.pageControls);
    const siteChanged =
      JSON.stringify(baseMaint) !== JSON.stringify(draftSiteMaint);
    const changedKeys = APP_PAGE_REGISTRY.filter(
      (def) =>
        JSON.stringify(baseControls[def.key]) !==
        JSON.stringify(draftControls[def.key])
    ).map((def) => def.key);
    return {
      siteChanged,
      changedKeys,
      totalChanges: (siteChanged ? 1 : 0) + changedKeys.length,
    };
  }, [server, draftSiteMaint, draftControls]);

  const dirtyKeySet = useMemo(
    () => new Set(dirtySummary.changedKeys),
    [dirtySummary.changedKeys]
  );

  const simulatedUser = useMemo(() => {
    if (simMode === 'free') return { id: 'sim-free', role: 'user', plan: 'free' };
    if (simMode === 'pro') return { id: 'sim-pro', role: 'user', plan: 'pro' };
    if (simMode === 'user') return simSpecificUser || null;
    return me || null;
  }, [simMode, simSpecificUser, me]);

  const ignoreAdminBypass = simMode !== 'actual';

  const categoryCounts = useMemo(() => {
    const counts = { All: APP_PAGE_REGISTRY.length };
    for (const def of APP_PAGE_REGISTRY) {
      counts[def.category] = (counts[def.category] || 0) + 1;
    }
    return counts;
  }, []);

  const filteredPages = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return APP_PAGE_REGISTRY.filter((def) => {
      if (categoryTab !== 'All' && def.category !== categoryTab) return false;
      const rule = draftControls[def.key];
      if (stateFilter === 'restricted') {
        const defaultRule = defaultPageRule(def);
        if (
          rule.status === 'live' &&
          rule.visibility === defaultRule.visibility &&
          rule.allowUserIds.length === 0 &&
          rule.blockUserIds.length === 0
        ) {
          return false;
        }
      } else if (stateFilter === 'overrides') {
        if (rule.allowUserIds.length === 0 && rule.blockUserIds.length === 0) {
          return false;
        }
      }
      if (q) {
        const hay = `${def.label} ${def.path} ${def.category} ${def.key}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [categoryTab, searchText, stateFilter, draftControls]);

  const groupedPages = useMemo(() => {
    const groups = new Map();
    for (const def of filteredPages) {
      if (!groups.has(def.category)) groups.set(def.category, []);
      groups.get(def.category).push(def);
    }
    return [...groups.entries()];
  }, [filteredPages]);

  const selectedDef = useMemo(
    () =>
      APP_PAGE_REGISTRY.find((d) => d.key === selectedKey) || APP_PAGE_REGISTRY[0],
    [selectedKey]
  );
  const selectedRule = draftControls[selectedDef.key] || defaultPageRule(selectedDef);

  const readOnly = !isSuper || updateMutation.isPending;

  const updateRule = (key, updater) => {
    setDraftControls((prev) => {
      const current = prev[key] || defaultPageRule(key);
      const patch = typeof updater === 'function' ? updater(current) : updater;
      return {
        ...prev,
        [key]: { ...current, ...patch },
      };
    });
  };

  const setGroupStatus = (category, status) => {
    setDraftControls((prev) => {
      const next = { ...prev };
      for (const def of APP_PAGE_REGISTRY) {
        if (def.category === category) {
          next[def.key] = { ...next[def.key], status };
        }
      }
      return next;
    });
  };

  const handleDiscard = () => {
    if (!server) return;
    setDraftSiteMaint(normalizeSiteMaintenance(server.siteMaintenance));
    setDraftControls(normalizePageControls(server.pageControls));
    toast.info('Reverted unsaved changes');
  };

  const handleRestoreAllLive = () => {
    setDraftSiteMaint((prev) => ({ ...prev, enabled: false, eta: null }));
    setDraftControls((prev) => {
      const next = { ...prev };
      for (const def of APP_PAGE_REGISTRY) {
        next[def.key] = { ...next[def.key], status: 'live', eta: null };
      }
      return next;
    });
    toast.info('All pages staged to Live — click Save changes to apply');
  };

  const handleSave = async () => {
    if (dirtySummary.totalChanges === 0) return;
    try {
      await updateMutation.mutateAsync({
        siteMaintenance: draftSiteMaint,
        pageControls: draftControls,
      });
      toast.success('Page controls & visibility saved');
    } catch (err) {
      toast.error(err?.message || 'Failed to save page controls');
    }
  };

  if (isLoading && !server) {
    return <div className="apc-loading">Loading page controls…</div>;
  }

  return (
    <>
      <style>{CSS}</style>
      <div className="apc-root">
        {/* Top Emergency Site-Wide Maintenance Control */}
        <div className="apc-card">
          <div className="apc-card-head">
            <ShieldAlert
              size={15}
              style={{ color: draftSiteMaint.enabled ? '#F45866' : 'var(--accent)' }}
            />
            <span className="apc-card-title">Emergency Site-Wide Maintenance</span>
            <span className="apc-card-sub">
              Locks all non-admin routes cleanly while keeping Shared Reports &amp; Auth endpoints safe
            </span>
            {!isSuper && (
              <span className="apc-card-note">
                <Lock size={10} /> superadmin only
              </span>
            )}
          </div>

          <div className="apc-emerg-grid">
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div
                className={`apc-emerg-toggle-row${draftSiteMaint.enabled ? ' is-active' : ''}`}
              >
                <div>
                  <div
                    style={{
                      fontSize: 13,
                      fontWeight: 700,
                      color: draftSiteMaint.enabled ? '#F45866' : '#EEF0F5',
                    }}
                  >
                    {draftSiteMaint.enabled
                      ? 'Site Maintenance ACTIVE'
                      : 'Site-Wide Normal Operation'}
                  </div>
                  <div
                    style={{
                      fontFamily: "'JetBrains Mono', monospace",
                      fontSize: 11,
                      color: '#949CAB',
                      marginTop: 2,
                    }}
                  >
                    {draftSiteMaint.enabled
                      ? 'Regular users see /maintenance immediately via live SSE push'
                      : 'Individual per-page rules below still apply'}
                  </div>
                </div>
                <button
                  type="button"
                  className={`apc-switch${draftSiteMaint.enabled ? ' on danger' : ''}`}
                  disabled={readOnly}
                  aria-pressed={draftSiteMaint.enabled}
                  onClick={() =>
                    setDraftSiteMaint((prev) => ({ ...prev, enabled: !prev.enabled }))
                  }
                >
                  <span className="apc-switch-dot" />
                </button>
              </div>

              <div>
                <label className="apc-label">Global Maintenance Notice</label>
                <input
                  type="text"
                  className="apc-input"
                  disabled={readOnly}
                  value={draftSiteMaint.message}
                  placeholder="We are performing scheduled maintenance. Back shortly."
                  onChange={(e) =>
                    setDraftSiteMaint((prev) => ({ ...prev, message: e.target.value }))
                  }
                />
              </div>

              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <label className="apc-label">Estimated Recovery Time (Optional)</label>
                  {draftSiteMaint.eta && !readOnly && (
                    <button
                      type="button"
                      className="apc-mini-btn"
                      style={{ marginBottom: 4 }}
                      onClick={() => setDraftSiteMaint((prev) => ({ ...prev, eta: null }))}
                    >
                      Clear ETA
                    </button>
                  )}
                </div>
                <input
                  type="datetime-local"
                  className="apc-input"
                  disabled={readOnly}
                  value={toLocalInputValue(draftSiteMaint.eta)}
                  onChange={(e) =>
                    setDraftSiteMaint((prev) => ({
                      ...prev,
                      eta: fromLocalInputValue(e.target.value),
                    }))
                  }
                />
              </div>
            </div>

            <div>
              <label className="apc-label">
                Emergency QA Bypass Allowlist ({draftSiteMaint.allowUserIds.length})
              </label>
              <p
                style={{
                  margin: '0 0 8px',
                  fontSize: 11.5,
                  color: '#949CAB',
                  lineHeight: 1.45,
                }}
              >
                Allow specific non-admin users to keep full app access during site-wide maintenance
                (admins always retain access).
              </p>
              <UserPicker
                placeholder="Add QA tester by email, name, or @username…"
                selectedIds={draftSiteMaint.allowUserIds}
                disabled={readOnly}
                userDirectory={userDirectory}
                onRememberUsers={rememberUsers}
                chipTone="allow"
                emptyText="No emergency QA allowlist users."
                onAdd={(u) =>
                  setDraftSiteMaint((prev) => ({
                    ...prev,
                    allowUserIds: prev.allowUserIds.includes(u.id)
                      ? prev.allowUserIds
                      : [...prev.allowUserIds, u.id],
                  }))
                }
                onRemove={(uid) =>
                  setDraftSiteMaint((prev) => ({
                    ...prev,
                    allowUserIds: prev.allowUserIds.filter((id) => id !== uid),
                  }))
                }
              />
            </div>
          </div>
        </div>

        {/* Filter & Simulate-As Toolbar */}
        <div className="apc-toolbar">
          <div className="apc-tabs" role="tablist">
            {CATEGORY_ORDER.map((cat) => (
              <button
                key={cat}
                type="button"
                role="tab"
                aria-selected={categoryTab === cat}
                className={`apc-tab${categoryTab === cat ? ' active' : ''}`}
                onClick={() => setCategoryTab(cat)}
              >
                {cat}
                <span className="apc-tab-count">{categoryCounts[cat] || 0}</span>
              </button>
            ))}
          </div>

          <div className="apc-toolbar-right">
            <div className="apc-search-wrap">
              <Search size={13} />
              <input
                type="text"
                className="apc-input apc-search-input"
                placeholder="Search pages or routes…"
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
              />
            </div>

            <select
              className="apc-select"
              style={{ width: 138 }}
              value={stateFilter}
              onChange={(e) => setStateFilter(e.target.value)}
              aria-label="Filter page states"
            >
              <option value="all">All pages</option>
              <option value="restricted">Modified / Locked</option>
              <option value="overrides">With Overrides</option>
            </select>

            <div className="apc-sim-box">
              <span className="apc-sim-label">
                <Eye size={12} /> Preview as
              </span>
              <select
                className="apc-select"
                style={{ width: 132, padding: '5px 8px' }}
                value={simMode}
                onChange={(e) => setSimMode(e.target.value)}
                aria-label="Simulate access as role"
              >
                <option value="actual">Actual Admin</option>
                <option value="free">Free User</option>
                <option value="pro">PRO User</option>
                <option value="user">Specific User…</option>
              </select>
              {simMode === 'user' && (
                <div style={{ width: 220 }}>
                  <UserPicker
                    singleSelect
                    placeholder={
                      simSpecificUser
                        ? formatUserLabel(simSpecificUser, simSpecificUser.id)
                        : 'Pick user to simulate…'
                    }
                    selectedIds={simSpecificUser ? [simSpecificUser.id] : []}
                    userDirectory={userDirectory}
                    onRememberUsers={rememberUsers}
                    onAdd={(u) => setSimSpecificUser(u)}
                    onRemove={() => setSimSpecificUser(null)}
                  />
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Master-Detail Split */}
        <div className="apc-split">
          <div>
            {groupedPages.length === 0 ? (
              <div className="apc-card">
                <div className="apc-loading">No pages match your filter.</div>
              </div>
            ) : (
              groupedPages.map(([category, defs]) => {
                const anyNonLive = defs.some(
                  (d) => draftControls[d.key]?.status !== 'live'
                );
                return (
                  <div key={category} className="apc-group">
                    <div className="apc-group-head">
                      <span className="apc-group-title">
                        {category} · {defs.length}
                      </span>
                      {isSuper && (
                        <div className="apc-group-actions">
                          {anyNonLive ? (
                            <button
                              type="button"
                              className="apc-mini-btn"
                              disabled={readOnly}
                              onClick={() => setGroupStatus(category, 'live')}
                            >
                              Restore group Live
                            </button>
                          ) : (
                            <button
                              type="button"
                              className="apc-mini-btn"
                              disabled={readOnly}
                              onClick={() => setGroupStatus(category, 'maintenance')}
                            >
                              Set group Maint
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    {defs.map((def) => {
                      const rule = draftControls[def.key] || defaultPageRule(def);
                      const isSelected = def.key === selectedDef.key;
                      const isDirty = dirtyKeySet.has(def.key);
                      const simAccess = resolveEffectivePageAccess({
                        pageKey: def.key,
                        pageControls: draftControls,
                        siteMaintenance: draftSiteMaint,
                        user: simulatedUser,
                        ignoreAdminBypass,
                      });
                      const outcome = previewOutcomeLabel(simAccess);

                      return (
                        <div
                          key={def.key}
                          className={`apc-row${isSelected ? ' selected' : ''}`}
                          onClick={() => setSelectedKey(def.key)}
                        >
                          <div style={{ minWidth: 0 }}>
                            <div className="apc-page-name">
                              {isDirty && <span className="apc-dirty-dot" title="Unsaved changes" />}
                              <span>{def.label}</span>
                            </div>
                            <div className="apc-page-path">{def.path}</div>
                          </div>

                          <div
                            className="apc-seg"
                            onClick={(e) => e.stopPropagation()}
                          >
                            {STATUS_OPTIONS.map((opt) => (
                              <button
                                key={opt.key}
                                type="button"
                                disabled={readOnly}
                                className={`apc-seg-btn${
                                  rule.status === opt.key ? ` active ${opt.key}` : ''
                                }`}
                                onClick={() => updateRule(def.key, { status: opt.key })}
                              >
                                {opt.short}
                              </button>
                            ))}
                          </div>

                          <div onClick={(e) => e.stopPropagation()}>
                            <select
                              className="apc-select"
                              style={{ padding: '5px 8px', fontSize: 11 }}
                              disabled={readOnly}
                              value={rule.visibility}
                              onChange={(e) =>
                                updateRule(def.key, { visibility: e.target.value })
                              }
                            >
                              {VISIBILITY_OPTIONS.map((v) => (
                                <option key={v.key} value={v.key}>
                                  {v.label}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div className="apc-overrides-cell" title="Allowlist / Blocklist counts">
                            {rule.allowUserIds.length > 0 && (
                              <span className="allow">+{rule.allowUserIds.length}</span>
                            )}
                            {rule.allowUserIds.length > 0 && rule.blockUserIds.length > 0 && ' '}
                            {rule.blockUserIds.length > 0 && (
                              <span className="block">-{rule.blockUserIds.length}</span>
                            )}
                            {rule.allowUserIds.length === 0 &&
                              rule.blockUserIds.length === 0 &&
                              '—'}
                          </div>

                          <div className={`apc-preview-cell ${outcome.cls}`}>
                            {outcome.text}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                );
              })
            )}
          </div>

          {/* Right Sticky Page Inspector */}
          <aside className="apc-inspector">
            <div className="apc-card-head">
              <SlidersHorizontal size={14} style={{ color: 'var(--accent)' }} />
              <div style={{ minWidth: 0 }}>
                <div className="apc-card-title">{selectedDef.label}</div>
                <div className="apc-card-sub">{selectedDef.path}</div>
              </div>
              <button
                type="button"
                className="apc-mini-btn"
                style={{ marginLeft: 'auto' }}
                disabled={readOnly}
                onClick={() => updateRule(selectedDef.key, defaultPageRule(selectedDef))}
              >
                <RotateCcw size={10} style={{ marginRight: 4, verticalAlign: -1 }} />
                Reset rule
              </button>
            </div>

            <div className="apc-inspector-body">
              <p style={{ margin: 0, fontSize: 12, color: '#949CAB', lineHeight: 1.5 }}>
                {selectedDef.description}
              </p>

              <div>
                <label className="apc-label">Page Lifecycle Status</label>
                <div className="apc-status-grid">
                  {STATUS_OPTIONS.map((opt) => (
                    <button
                      key={opt.key}
                      type="button"
                      disabled={readOnly}
                      className={`apc-status-opt${
                        selectedRule.status === opt.key ? ' active' : ''
                      }`}
                      onClick={() => updateRule(selectedDef.key, { status: opt.key })}
                    >
                      <div className="apc-status-opt-title">{opt.label}</div>
                      <div className="apc-status-opt-desc">{opt.desc}</div>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="apc-label">Baseline Audience Visibility</label>
                <select
                  className="apc-select"
                  disabled={readOnly}
                  value={selectedRule.visibility}
                  onChange={(e) =>
                    updateRule(selectedDef.key, { visibility: e.target.value })
                  }
                >
                  {VISIBILITY_OPTIONS.map((v) => (
                    <option key={v.key} value={v.key}>
                      {v.label}
                    </option>
                  ))}
                </select>
              </div>

              {(selectedRule.status === 'in_development' ||
                selectedRule.status === 'maintenance') &&
                !selectedDef.unlistedInNav && (
                  <div className="apc-emerg-toggle-row">
                    <div>
                      <div style={{ fontSize: 12.5, fontWeight: 600, color: '#EEF0F5' }}>
                        Show status teaser in navigation
                      </div>
                      <div style={{ fontSize: 11, color: '#949CAB', marginTop: 2 }}>
                        Displays &ldquo;{selectedRule.status === 'in_development' ? 'In Dev' : 'Maint'}&rdquo; tag in sidebar instead of hiding link completely
                      </div>
                    </div>
                    <button
                      type="button"
                      className={`apc-switch${selectedRule.showTeaserInNav ? ' on' : ''}`}
                      disabled={readOnly}
                      aria-pressed={selectedRule.showTeaserInNav}
                      onClick={() =>
                        updateRule(selectedDef.key, {
                          showTeaserInNav: !selectedRule.showTeaserInNav,
                        })
                      }
                    >
                      <span className="apc-switch-dot" />
                    </button>
                  </div>
                )}

              <div>
                <label className="apc-label">Custom User Message</label>
                <textarea
                  className="apc-textarea"
                  disabled={readOnly}
                  value={selectedRule.message}
                  placeholder={`Default notice for ${selectedDef.label} when locked…`}
                  onChange={(e) =>
                    updateRule(selectedDef.key, { message: e.target.value })
                  }
                />
              </div>

              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <label className="apc-label">Target Launch / Return ETA</label>
                  {selectedRule.eta && !readOnly && (
                    <button
                      type="button"
                      className="apc-mini-btn"
                      style={{ marginBottom: 4 }}
                      onClick={() => updateRule(selectedDef.key, { eta: null })}
                    >
                      Clear ETA
                    </button>
                  )}
                </div>
                <input
                  type="datetime-local"
                  className="apc-input"
                  disabled={readOnly}
                  value={toLocalInputValue(selectedRule.eta)}
                  onChange={(e) =>
                    updateRule(selectedDef.key, {
                      eta: fromLocalInputValue(e.target.value),
                    })
                  }
                />
              </div>

              <div>
                <label className="apc-label" style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                  <UserCheck size={11} style={{ color: '#18D49E' }} />
                  Allowlist Beta / Bypass Users ({selectedRule.allowUserIds.length})
                </label>
                <UserPicker
                  placeholder="Grant beta / bypass access to user…"
                  selectedIds={selectedRule.allowUserIds}
                  disabled={readOnly}
                  userDirectory={userDirectory}
                  onRememberUsers={rememberUsers}
                  chipTone="allow"
                  emptyText="No allowlisted users."
                  onAdd={(u) =>
                    updateRule(selectedDef.key, (curr) => ({
                      allowUserIds: curr.allowUserIds.includes(u.id)
                        ? curr.allowUserIds
                        : [...curr.allowUserIds, u.id],
                      blockUserIds: curr.blockUserIds.filter((id) => id !== u.id),
                    }))
                  }
                  onRemove={(uid) =>
                    updateRule(selectedDef.key, (curr) => ({
                      allowUserIds: curr.allowUserIds.filter((id) => id !== uid),
                    }))
                  }
                />
              </div>

              <div>
                <label className="apc-label" style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                  <UserX size={11} style={{ color: '#F45866' }} />
                  Blocked Users ({selectedRule.blockUserIds.length})
                </label>
                <UserPicker
                  placeholder="Hide this page from specific user…"
                  selectedIds={selectedRule.blockUserIds}
                  disabled={readOnly}
                  userDirectory={userDirectory}
                  onRememberUsers={rememberUsers}
                  chipTone="block"
                  emptyText="No user-level blocks."
                  onAdd={(u) =>
                    updateRule(selectedDef.key, (curr) => ({
                      blockUserIds: curr.blockUserIds.includes(u.id)
                        ? curr.blockUserIds
                        : [...curr.blockUserIds, u.id],
                      allowUserIds: curr.allowUserIds.filter((id) => id !== u.id),
                    }))
                  }
                  onRemove={(uid) =>
                    updateRule(selectedDef.key, (curr) => ({
                      blockUserIds: curr.blockUserIds.filter((id) => id !== uid),
                    }))
                  }
                />
              </div>
            </div>
          </aside>
        </div>

        {/* Sticky Save Bar */}
        <div className="apc-save-bar">
          <div
            style={{
              fontFamily: "'JetBrains Mono', monospace",
              fontSize: 11.5,
              color: dirtySummary.totalChanges > 0 ? '#EEF0F5' : '#949CAB',
              display: 'flex',
              alignItems: 'center',
              gap: 8,
            }}
          >
            <CheckCircle2
              size={14}
              style={{
                color:
                  dirtySummary.totalChanges > 0 ? 'var(--accent)' : '#18D49E',
              }}
            />
            {dirtySummary.totalChanges > 0 ? (
              <span>
                <strong style={{ fontVariantNumeric: 'tabular-nums' }}>
                  {dirtySummary.totalChanges}
                </strong>{' '}
                unsaved governance{' '}
                {dirtySummary.totalChanges === 1 ? 'change' : 'changes'}
              </span>
            ) : (
              <span>All page controls synced with live runtime</span>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            {isSuper && (
              <button
                type="button"
                className="apc-btn"
                disabled={updateMutation.isPending}
                onClick={handleRestoreAllLive}
              >
                Restore All Live
              </button>
            )}
            <button
              type="button"
              className="apc-btn"
              disabled={dirtySummary.totalChanges === 0 || updateMutation.isPending}
              onClick={handleDiscard}
            >
              Discard
            </button>
            <button
              type="button"
              className="apc-btn apc-btn-primary"
              disabled={
                !isSuper ||
                dirtySummary.totalChanges === 0 ||
                updateMutation.isPending
              }
              onClick={handleSave}
            >
              <Save size={12} />
              {updateMutation.isPending ? 'Saving…' : 'Save changes'}
            </button>
          </div>
        </div>
      </div>
    </>
  );
}
