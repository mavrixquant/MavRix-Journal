import {
  LayoutDashboard, Users, Wallet, TrendingUp,
  Calendar, Radio, MessageSquare, Layers, Brain,
  MessagesSquare, ScrollText, Settings, Activity,
  Stethoscope, Bug, Database, Rocket, SlidersHorizontal, KeyRound,
} from 'lucide-react';

export const ADMIN_NAV = [
  {
    section: 'Overview',
    items: [
      { to: '/admin', label: 'Dashboard', icon: LayoutDashboard, end: true },
    ],
  },
  {
    section: 'Manage',
    items: [
      { to: '/admin/users',      label: 'Users',            icon: Users },
      { to: '/admin/promos',     label: 'Promos & Billing', icon: KeyRound },
      { to: '/admin/accounts',   label: 'Accounts',         icon: Wallet },
      { to: '/admin/trades',     label: 'Trades',           icon: TrendingUp },
      { to: '/admin/strategies', label: 'Strategies',       icon: Brain },
      { to: '/admin/groups',     label: 'Channels',         icon: MessagesSquare },
    ],
  },
  {
    section: 'Operations',
    items: [
      { to: '/admin/calendar',  label: 'Calendar',   icon: Calendar },
      { to: '/admin/gex',       label: 'GEX Levels', icon: Layers },
      { to: '/admin/market-data', label: 'Market Data', icon: Database },
      { to: '/admin/sessions',  label: 'Sessions',   icon: Radio },
      { to: '/admin/broadcast', label: 'Broadcast',  icon: MessageSquare },
      { to: '/admin/releases',  label: 'Version & Changelog', icon: Rocket },
    ],
  },
  {
    section: 'System',
    items: [
      { to: '/admin/audit',        label: 'Audit log',      icon: ScrollText },
      { to: '/admin/bug-reports',   label: 'Bug Reports',    icon: Bug },
      { to: '/admin/health-check',  label: 'Health Checkup', icon: Stethoscope, superadminOnly: true },
      { to: '/admin/page-controls', label: 'Page Controls',  icon: SlidersHorizontal },
      { to: '/admin/settings',      label: 'Settings',       icon: Settings },
      { to: '/admin/system',        label: 'System',         icon: Activity },
    ],
  },
];

export function isAdminItemActive(pathname, item) {
  if (item.end) return pathname === item.to;
  return pathname === item.to || pathname.startsWith(item.to + '/');
}
