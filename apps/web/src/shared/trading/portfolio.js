import {
  PORTFOLIO_ALL_LIVE_ID,
  PORTFOLIO_ALL_DEMO_ID,
  isPortfolioAccountId,
  getPortfolioAccountType,
  normalizeRiskProfile,
} from '@mavrix/shared';

export {
  PORTFOLIO_ALL_LIVE_ID,
  PORTFOLIO_ALL_DEMO_ID,
  isPortfolioAccountId,
  getPortfolioAccountType,
};

/**
 * Resolves either a real Account row or a synthetic Portfolio Account object
 * when `accountId` is `__ALL_LIVE__` or `__ALL_DEMO__`.
 */
export function resolveActiveAccount(accounts, accountId) {
  const list = Array.isArray(accounts) ? accounts : [];
  if (!accountId) return null;

  if (isPortfolioAccountId(accountId)) {
    const targetType = getPortfolioAccountType(accountId);
    const matching = list.filter((a) => (a.type || 'Backtest') === targetType);
    if (matching.length === 0) return null;

    const totalBalance = matching.reduce((acc, a) => acc + (Number(a.balance) || 0), 0);
    const primaryCurrency = matching[0]?.currency || 'USD';

    return {
      id: accountId,
      isPortfolio: true,
      name: targetType === 'Live' ? 'All Live Accounts' : 'All Demo Accounts',
      type: targetType,
      balance: totalBalance,
      currency: primaryCurrency,
      memberAccounts: matching,
      memberCount: matching.length,
      columnConfigs: {},
      riskProfile: normalizeRiskProfile(null),
    };
  }

  return list.find((a) => a.id === accountId) || null;
}

/**
 * Prepends virtual Portfolio options (`__ALL_LIVE__`, `__ALL_DEMO__`) to an account selector list
 * when the user has 2+ accounts of that type (or when that type is allowed in the current view).
 */
export function buildAccountSelectOptions(accounts, allowedTypes = null) {
  const list = Array.isArray(accounts) ? accounts : [];
  const filtered = allowedTypes
    ? list.filter((a) => allowedTypes.includes(a.type || 'Backtest'))
    : list;

  const liveCount = filtered.filter((a) => a.type === 'Live').length;
  const demoCount = filtered.filter((a) => a.type === 'Demo').length;

  const portfolioOptions = [];
  if ((!allowedTypes || allowedTypes.includes('Live')) && liveCount >= 2) {
    portfolioOptions.push(resolveActiveAccount(filtered, PORTFOLIO_ALL_LIVE_ID));
  }
  if ((!allowedTypes || allowedTypes.includes('Demo')) && demoCount >= 2) {
    portfolioOptions.push(resolveActiveAccount(filtered, PORTFOLIO_ALL_DEMO_ID));
  }

  return [...portfolioOptions.filter(Boolean), ...filtered];
}
