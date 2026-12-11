
import TradeLogsView from '@/shared/trade-logs/TradeLogsView';
import { useAuth } from '@/app/providers/AuthProvider';
import { useDashboardAccount } from '@/app/providers/useDashboardAccount';
import { useAppContext } from '@/app/providers/AppProvider';
import { usePageHeader } from '@/app/layout/PageHeaderProvider';

const ALLOWED_TYPES = Object.freeze(['Live', 'Demo']);

export default function TradeLogsPage() {
  const { user } = useAuth();
  const { accountId } = useDashboardAccount();
  const { state } = useAppContext();
  const currentR = state.currentR;

  usePageHeader({
    title: 'Trade Logs',
    subtitle: 'Manage every trade in your accounts',
  });

  return (
    <TradeLogsView
      accountId={accountId}
      currentR={currentR}
      user={user}
      allowedTypes={ALLOWED_TYPES}
      noAccountsTitle="No Live or Demo accounts"
      noAccountsMessage="Trade Logs only track Live and Demo accounts. Create one in Manage → Accounts to get started."
    />
  );
}