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
  FaNewspaper,
  FaFileInvoiceDollar,
  FaPlayCircle,
  FaUsers,
} from 'react-icons/fa';

export const SIDEBAR_GROUPS = [
  {
    id: 'journal',
    label: 'Journal',
    icon: FaBook,
    items: [
      { to: '/journal',          pageKey: 'journal.dashboard', label: 'Dashboard',    icon: FaThLarge,       end: true },
      { to: '/journal/logs',     pageKey: 'journal.logs',      label: 'Trade Logs',   icon: FaBook },
      { to: '/journal/analyse',  pageKey: 'journal.analyse',   label: 'Analyse',      icon: FaChartPie },
      { to: '/journal/notebook', pageKey: 'journal.notebook',  label: 'Notebook',     icon: FaClipboardList },
      { to: '/journal/tax',      pageKey: 'journal.tax',       label: 'Tax & Splits', icon: FaFileInvoiceDollar },
    ],
  },
  {
    id: 'markets',
    label: 'Markets',
    icon: FaCompass,
    items: [
      { to: '/utilities/chart',    pageKey: 'markets.chart',    label: 'Chart',             icon: FaChartBar,    pro: true },
      { to: '/utilities/paper',    pageKey: 'markets.paper',    label: 'Paper Desk',        icon: FaPlayCircle },
      { to: '/utilities/sessions', pageKey: 'markets.sessions', label: 'Sessions',          icon: FaClock },
      { to: '/utilities/calendar', pageKey: 'markets.calendar', label: 'Economic Calendar', icon: FaCalendarAlt },
      { to: '/utilities/macro',    pageKey: 'markets.macro',    label: 'Currency & Macro',  icon: FaGlobe },
      { to: '/utilities/news',     pageKey: 'markets.news',     label: 'Market News',       icon: FaNewspaper },
    ],
  },
  {
    id: 'quant',
    label: 'Quant & Tools',
    icon: FaFlask,
    items: [
      { to: '/backtester',            pageKey: 'quant.backtester',  label: 'Backtester',  icon: FaChartLine,  pro: true },
      { to: '/journal/monte-carlo',   pageKey: 'quant.monteCarlo',  label: 'Monte Carlo', icon: FaDiceD20,    pro: true },
      { to: '/utilities/gex',         pageKey: 'quant.gex',         label: 'GEX Levels',  icon: FaLayerGroup, pro: true },
      { to: '/utilities/calculators', pageKey: 'quant.calculators', label: 'Calculators', icon: FaCalculator },
    ],
  },
  {
    id: 'workspace',
    label: 'Workspace',
    icon: FaBriefcase,
    items: [
      { to: '/manage/accounts',   pageKey: 'workspace.accounts',   label: 'Accounts',  icon: FaWallet },
      { to: '/manage/strategies', pageKey: 'workspace.strategies', label: 'Playbooks', icon: FaBrain },
      { to: '/mentor/cohorts',    pageKey: 'workspace.cohorts',    label: 'Coach Hub', icon: FaUsers },
      { to: '/personal/chats',    pageKey: 'workspace.chats',      label: 'Chats',     icon: FaCommentDots },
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