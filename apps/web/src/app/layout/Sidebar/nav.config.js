import {
  FaBook,
  FaCompass,
  FaFlask,
  FaBriefcase,
  FaThLarge,
  FaCalendarAlt,
  FaClock,
  FaChartPie,
  FaChartLine,
  FaChartBar,
  FaWallet,
  FaBrain,
  FaCommentDots,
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
      { to: '/journal',          label: 'Dashboard',  icon: FaThLarge,       end: true },
      { to: '/journal/logs',     label: 'Trade Logs', icon: FaBook },
      { to: '/journal/analyse',  label: 'Analyse',    icon: FaChartPie },
      { to: '/journal/notebook', label: 'Notebook',   icon: FaClipboardList },
    ],
  },
  {
    id: 'markets',
    label: 'Markets',
    icon: FaCompass,
    items: [
      { to: '/utilities/chart',    label: 'Chart',             icon: FaChartBar,    pro: true },
      { to: '/utilities/sessions', label: 'Sessions',          icon: FaClock },
      { to: '/utilities/calendar', label: 'Economic Calendar', icon: FaCalendarAlt },
      { to: '/utilities/macro',    label: 'Currency & Macro',  icon: FaGlobe },
    ],
  },
  {
    id: 'quant',
    label: 'Quant & Tools',
    icon: FaFlask,
    items: [
      { to: '/backtester',            label: 'Backtester',  icon: FaChartLine,  pro: true },
      { to: '/journal/monte-carlo',   label: 'Monte Carlo', icon: FaDiceD20,    pro: true },
      { to: '/utilities/gex',         label: 'GEX Levels',  icon: FaLayerGroup, pro: true },
      { to: '/utilities/calculators', label: 'Calculators', icon: FaCalculator },
    ],
  },
  {
    id: 'workspace',
    label: 'Workspace',
    icon: FaBriefcase,
    items: [
      { to: '/manage/accounts',   label: 'Accounts',  icon: FaWallet },
      { to: '/manage/strategies', label: 'Playbooks', icon: FaBrain },
      { to: '/personal/chats',    label: 'Chats',     icon: FaCommentDots },
    ],
  },
];

export function isItemActive(pathname, item) {
  if (item.end) return pathname === item.to;
  return pathname === item.to || pathname.startsWith(item.to + '/');
}

export function groupHasActive(pathname, group) {
  return group.items.some((item) => isItemActive(pathname, item));
}