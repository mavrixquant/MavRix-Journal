import { NavLink } from 'react-router-dom';
import { Lock } from 'lucide-react';
import { HoverCard as HoverCardPrimitive } from 'radix-ui';
import { usePageAccess } from '@/app/providers/usePageAccess';
import { groupHasActive } from './nav.config';

function tagColor(navTag) {
  if (navTag === 'Maint' || navTag === 'Off') return '#F45866';
  if (navTag === 'In Dev' || navTag === 'Beta') return '#F5B441';
  return '#949CAB';
}

export function CollapsedGroupTile({ group, onNavigate, pathname }) {
  const { getPageAccess } = usePageAccess();

  const visibleItems = group.items.filter(
    (item) => getPageAccess(item.pageKey).showInNav !== false
  );

  if (visibleItems.length === 0) return null;

  const hasActive = groupHasActive(pathname, { ...group, items: visibleItems });
  const Icon = group.icon;
  const defaultItem = visibleItems[0];

  return (
    <HoverCardPrimitive.Root openDelay={80} closeDelay={80}>
      <HoverCardPrimitive.Trigger asChild>
        <NavLink
          to={defaultItem.to}
          end={defaultItem.end}
          onClick={onNavigate}
          className={`sb-item sb-group-tile${hasActive ? ' is-active' : ''}`}
          aria-label={group.label}
        >
          <span className="sb-icon">
            <Icon size={19} />
          </span>
        </NavLink>
      </HoverCardPrimitive.Trigger>

      <HoverCardPrimitive.Portal>
        <HoverCardPrimitive.Content
          side="right"
          align="start"
          sideOffset={10}
          className="sb-flyout"
        >
          <div className="sb-flyout-label">{group.label}</div>
          <div className="sb-flyout-items">
            {visibleItems.map((item) => {
              const ItemIcon = item.icon;
              const access = getPageAccess(item.pageKey);
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  onClick={onNavigate}
                  className={({ isActive }) =>
                    `sb-flyout-item${isActive ? ' is-active' : ''}`
                  }
                >
                  <span className="sb-icon">
                    <ItemIcon size={12} />
                  </span>
                  {item.label}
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
        </HoverCardPrimitive.Content>
      </HoverCardPrimitive.Portal>
    </HoverCardPrimitive.Root>
  );
}