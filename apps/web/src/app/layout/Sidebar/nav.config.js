import {
  FaBook,
  FaProjectDiagram,
  FaUsers,
  FaComments,
  FaThLarge,
  FaCalendarAlt,
  FaClock,
  FaChartPie,
  FaChartLine,
  FaChartBar,
  FaWallet,
  FaBrain,
  FaCommentDots,
  FaTools,
  FaLayerGroup,
  FaCalculator,
  FaClipboardList,
  FaDiceD20,
  FaGlobe,
} from 'react-icons/fa';

export const SIDEBAR_GROUPS = [
  {
    id: 'journal',
    label: 'Journal',
    icon: FaBook,
    items: [
      { to: '/journal',            label: 'Dashboard',         icon: FaThLarge,     end: true },
      { to: '/journal/analyse',    label: 'Analyse',           icon: FaChartPie },
      { to: '/journal/logs',       label: 'Trade logs',        icon: FaBook },
      { to: '/journal/notebook',   label: 'Notebook',          icon: FaClipboardList },
      { to: '/journal/monte-carlo', label: 'Monte Carlo',      icon: FaDiceD20,     pro: true },
    ],
  },
  {
    id: 'utilities',
    label: 'Utilities',
    icon: FaTools,
    items: [
      { to: '/utilities/sessions',    label: 'Sessions',          icon: FaClock                   },
      { to: '/utilities/calendar',    label: 'Economic Calendar', icon: FaCalendarAlt             },
      { to: '/utilities/macro',       label: 'Currency & Macro',  icon: FaGlobe                   },
      { to: '/utilities/gex',         label: 'GEX Levels',        icon: FaLayerGroup,    pro: true},
      { to: '/utilities/calculators', label: 'Calculators',       icon: FaCalculator              },
      { to: '/utilities/chart',       label: 'Chart',             icon: FaChartBar,      pro: true},
    ],
  },
  {
    id: 'manage',
    label: 'Manage',
    icon: FaUsers,
    items: [
      { to: '/manage/accounts',   label: 'Accounts',   icon: FaWallet },
      { to: '/manage/strategies', label: 'Playbooks',  icon: FaBrain },
    ],
  },
  {
    id: 'backtester',
    label: 'Backtest',
    icon: FaProjectDiagram,
    items: [
      { to: '/backtester', label: 'Backtester', icon: FaChartLine, pro: true },
    ],
  },
  {
    id: 'personal',
    label: 'Personal Space',
    icon: FaComments,
    items: [
      { to: '/personal/chats', label: 'Chats', icon: FaCommentDots },
    ],
  }
];

export function isItemActive(pathname, item) {
  if (item.end) return pathname === item.to;
  return pathname === item.to || pathname.startsWith(item.to + '/');
}

export function groupHasActive(pathname, group) {
  return group.items.some((item) => isItemActive(pathname, item));
}