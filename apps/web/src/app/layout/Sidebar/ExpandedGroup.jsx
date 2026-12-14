import { NavLink } from 'react-router-dom';
import { Lock } from 'lucide-react';
import { groupHasActive } from './nav.config';
import { usePageAccess } from '@/app/providers/usePageAccess';

function tagColor(navTag) {
  if (navTag === 'Maint' || navTag === 'Off') return '#F45866';
  if (navTag === 'In Dev' || navTag === 'Beta') return '#F5B441';
  return '#949CAB';
}

export function ExpandedGroup({ group, onNavigate, pathname }) {
  const { getPageAccess } = usePageAccess();

  const visibleItems = group.items.filter(
    (item) => getPageAccess(item.pageKey).showInNav !== false
  );

  if (visibleItems.length === 0) return null;

  const hasActive = groupHasActive(pathname, { ...group, items: visibleItems });

  return (
    <div className={`sb-group${hasActive ? ' has-active' : ''}`}>
      <div className="sb-group-head">
        <span className="sb-group-label">{group.label}</span>
      </div>

      <div className="sb-group-items-wrap">
        <div className="sb-group-items">
          {visibleItems.map((item) => {
            const Icon = item.icon;
            const access = getPageAccess(item.pageKey);
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                onClick={onNavigate}
                className={({ isActive }) => `sb-item${isActive ? ' is-active' : ''}`}
              >
                <span className="sb-icon">
                  <Icon size={13} />
                </span>
                <span className="sb-label">{item.label}</span>
                {access.navTag ? (
                  <span
                    style={{
                      marginLeft: 'auto',
                      fontFamily: "'JetBrains Mono', monospace",
                      fontSize: 9.5,
                      fontWeight: 700,
                      letterSpacing: '0.04em',
                      color: tagColor(access.navTag),
                    }}
                  >
                    {access.navTag}
                  </span>
                ) : (
                  access.lockedPro && (
                    <span className="sb-pro-lock" title="PRO feature">
                      <Lock size={10} strokeWidth={2.5} />
                    </span>
                  )
                )}
              </NavLink>
            );
          })}
        </div>
      </div>
    </div>
  );
}