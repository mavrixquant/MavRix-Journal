import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { FaBars, FaTimes } from 'react-icons/fa';
import navLogo from '@/assets/navLOGO.png';

import { SIDEBAR_GROUPS } from './nav.config';
import { ExpandedGroup } from './ExpandedGroup';
import { CollapsedGroupTile } from './CollapsedGroupTile';
import PWAInstallButton from '@/shared/components/PWAInstallButton';

import './Sidebar.css';

export const SIDEBAR_WIDTH = 240;
export const SIDEBAR_COLLAPSED_WIDTH = 68;

export function SidebarContent({
  collapsed = false,
  showCollapseButton = true,
  onCollapseToggle,
  onNavigate,
}) {
  const { pathname } = useLocation();

  return (
    <div className={`sb-root ${collapsed ? 'is-collapsed' : 'is-open'}`}>
      <div className="sb-head">
        {!collapsed ? (
          <>
            <div className="sb-brand">
              <img src={navLogo} alt="Mavrix" className="sb-logo" />
            </div>
            {showCollapseButton && (
              <button
                type="button"
                onClick={onCollapseToggle}
                title="Collapse sidebar"
                aria-label="Collapse sidebar"
                className="sb-toggle"
              >
                <FaTimes size={14} />
              </button>
            )}
          </>
        ) : (
          <button
            type="button"
            onClick={onCollapseToggle}
            title="Expand sidebar"
            aria-label="Expand sidebar"
            className="sb-toggle is-expand"
          >
            <FaBars size={19} />
          </button>
        )}
      </div>

      <nav className="sb-nav" data-tour="sidebar-nav">
        {SIDEBAR_GROUPS.map((group) =>
          collapsed ? (
            <CollapsedGroupTile
              key={group.id}
              group={group}
              pathname={pathname}
              onNavigate={onNavigate}
            />
          ) : (
            <ExpandedGroup
              key={group.id}
              group={group}
              onNavigate={onNavigate}
              pathname={pathname}
            />
          )
        )}

        <div className="mt-auto w-full pt-2">
          <PWAInstallButton compact={collapsed} />
        </div>
      </nav>
    </div>
  );
}

export default function Sidebar({ collapsed, hasActiveBanner, onCollapseToggle, onClose }) {
  const asideRef = useRef(null);

  useEffect(() => {
    if (collapsed) return undefined;

    const handlePointerDown = (e) => {
      if (typeof window === 'undefined' || window.innerWidth < 1024) return;
      if (asideRef.current && asideRef.current.contains(e.target)) return;
      if (
        e.target.closest(
          '[data-radix-popper-content-wrapper], [role="dialog"], [role="alertdialog"], [data-portal-root]'
        )
      ) {
        return;
      }
      if (typeof onClose === 'function') onClose();
      else if (typeof onCollapseToggle === 'function') onCollapseToggle();
    };

    document.addEventListener('pointerdown', handlePointerDown, true);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown, true);
    };
  }, [collapsed, onClose, onCollapseToggle]);

  return (
    <aside
      ref={asideRef}
      className="fixed left-0 bottom-0 z-40 hidden lg:flex flex-col"
      style={{
        top: hasActiveBanner ? '39px' : '0',
        width: collapsed ? SIDEBAR_COLLAPSED_WIDTH : SIDEBAR_WIDTH,
        transition: 'width .4s cubic-bezier(.16, 1, .3, 1), top .2s ease',
        boxShadow: collapsed ? 'none' : '12px 0 40px -20px rgba(0,0,0,.75)',
      }}
    >
      <SidebarContent
        collapsed={collapsed}
        onCollapseToggle={onCollapseToggle}
      />
    </aside>
  );
}