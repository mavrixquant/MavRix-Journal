import { useMemo, useState } from 'react';
import { FaMagic, FaPlay, FaPlus, FaTrash } from 'react-icons/fa';
import { toast } from 'sonner';
import { TRADE_BEHAVIOR_TAGS } from '@mavrix/shared';
import { useAuth } from '@/app/providers/AuthProvider';
import { isProUser } from '@/features/plan/PlanGate';
import { useAccounts } from '@/shared/api/accounts';
import { useTags } from '@/shared/api/tags';
import {
  useAutoTagRules,
  useCreateAutoTagRule,
  useUpdateAutoTagRule,
  useDeleteAutoTagRule,
  useApplyAutoTags,
} from '@/shared/api/proFeatures';

const CONDITION_TYPES = [
  { id: 'loss_streak_gte', label: 'Loss Streak >= N', placeholder: 'e.g. 3' },
  { id: 'reentry_within_min', label: 'Re-entry Within Minutes <=', placeholder: 'e.g. 5' },
  { id: 'qty_gt_median_mult', label: 'Size > N× Median Qty', placeholder: 'e.g. 2' },
  { id: 'entry_after_hhmm', label: 'Entry Time >= HH:MM', placeholder: 'e.g. 15:30' },
  { id: 'entry_before_hhmm', label: 'Entry Time <= HH:MM', placeholder: 'e.g. 09:35' },
  { id: 'hold_minutes_lt', label: 'Hold Duration < Minutes', placeholder: 'e.g. 2' },
  { id: 'mae_gt_mfe', label: 'MAE Exceeded MFE Ratio >=', placeholder: 'e.g. 1.5' },
  { id: 'symbol_equals', label: 'Symbol Matches Ticker', placeholder: 'e.g. NQ' },
];

export default function AutoTagRulesPanel({ strategies = [] }) {
  const { user } = useAuth();
  const isPro = isProUser(user);
  const { data: accounts = [] } = useAccounts();
  const { data: customTags = [] } = useTags();
  const { data: rulesData, isLoading } = useAutoTagRules();
  const createRule = useCreateAutoTagRule();
  const updateRule = useUpdateAutoTagRule();
  const deleteRule = useDeleteAutoTagRule();
  const applyRules = useApplyAutoTags();

  const rules = rulesData?.rules || [];

  const [name, setName] = useState('');
  const [conditionType, setConditionType] = useState('reentry_within_min');
  const [thresholdValue, setThresholdValue] = useState('5');
  const [assignBehaviorTag, setAssignBehaviorTag] = useState('');
  const [assignCustomTagId, setAssignCustomTagId] = useState('');
  const [assignStrategyId, setAssignStrategyId] = useState('');
  const [targetAccountId, setTargetAccountId] = useState('');

  const tradeAccounts = useMemo(
    () => accounts.filter((a) => a && a.type !== 'Backtest'),
    [accounts]
  );

  const selectedAccountId = targetAccountId || tradeAccounts[0]?.id || accounts[0]?.id || '';
  const activeCondition = CONDITION_TYPES.find((c) => c.id === conditionType) || CONDITION_TYPES[0];

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!name.trim()) {
      toast.error('Enter a rule name');
      return;
    }
    if (!thresholdValue.trim()) {
      toast.error('Enter a condition threshold');
      return;
    }
    if (!assignBehaviorTag && !assignCustomTagId && !assignStrategyId) {
      toast.error('Choose at least one tag or strategy to assign');
      return;
    }
    try {
      await createRule.mutateAsync({
        name: name.trim(),
        conditionType,
        thresholdValue: thresholdValue.trim(),
        assignBehaviorTag: assignBehaviorTag || null,
        assignCustomTagId: assignCustomTagId || null,
        assignStrategyId: assignStrategyId || null,
        enabled: true,
      });
      toast.success('Auto-tag rule created');
      setName('');
    } catch (err) {
      toast.error(err?.message || 'Could not create auto-tag rule');
    }
  };

  const handleApplyToAccount = async () => {
    if (!selectedAccountId) {
      toast.error('Select an account to scan');
      return;
    }
    try {
      const res = await applyRules.mutateAsync({ accountId: selectedAccountId });
      toast.success(`Tagged ${res?.updatedCount ?? 0} trade${res?.updatedCount === 1 ? '' : 's'} using active rules`);
    } catch (err) {
      toast.error(err?.message || 'Could not apply auto-tag rules');
    }
  };

  return (
    <section className="sx-panel mt-6 p-5" aria-label="Automated Trade Auto-Tagging Engine">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] pb-4">
        <div>
          <div className="flex items-center gap-2">
            <FaMagic size={13} className="text-[#E4B45A]" />
            <h2 className="text-sm font-bold tracking-tight text-[#F2F4F8]">
              Automated Trade Auto-Tagging Rules
            </h2>
            <span className="rounded border border-white/10 bg-white/[0.04] px-2 py-0.5 font-mono text-[10px] text-[#9098A9]">
              {isPro ? `${rules.length} / Unlimited (Pro)` : `${rules.length} / 2 (Free)`}
            </span>
          </div>
          <p className="mt-1 text-xs text-[#9098A9]">
            Automatically flag revenge entries, oversizing, late-session drift, or ticker-specific setups across imported and existing trades.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {accounts.length > 0 && (
            <select
              value={selectedAccountId}
              onChange={(e) => setTargetAccountId(e.target.value)}
              aria-label="Account for auto-tagging"
              className="sx-select"
            >
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} ({a.type})
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            onClick={handleApplyToAccount}
            disabled={applyRules.isPending || rules.length === 0 || !selectedAccountId}
            className="sx-btn-primary"
          >
            <FaPlay size={10} />
            <span>{applyRules.isPending ? 'Scanning...' : 'Apply Rules to Existing Trades'}</span>
          </button>
        </div>
      </div>

      <form onSubmit={handleCreate} className="mt-4 grid grid-cols-1 gap-2.5 md:grid-cols-6">
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Rule name (e.g. Fast Revenge Entry)"
          maxLength={80}
          className="rounded-lg border border-white/10 bg-[#07080B] px-3 py-2 text-xs text-white outline-none focus:border-[#E4B45A] md:col-span-2"
        />

        <select
          value={conditionType}
          onChange={(e) => setConditionType(e.target.value)}
          aria-label="Auto-tag condition type"
          className="rounded-lg border border-white/10 bg-[#07080B] px-3 py-2 text-xs text-white outline-none focus:border-[#E4B45A]"
        >
          {CONDITION_TYPES.map((c) => (
            <option key={c.id} value={c.id}>
              {c.label}
            </option>
          ))}
        </select>

        <input
          type="text"
          value={thresholdValue}
          onChange={(e) => setThresholdValue(e.target.value)}
          placeholder={activeCondition.placeholder}
          maxLength={40}
          className="rounded-lg border border-white/10 bg-[#07080B] px-3 py-2 font-mono text-xs text-white outline-none focus:border-[#E4B45A]"
        />

        <select
          value={assignBehaviorTag}
          onChange={(e) => setAssignBehaviorTag(e.target.value)}
          aria-label="Behavior tag to assign"
          className="rounded-lg border border-white/10 bg-[#07080B] px-3 py-2 text-xs text-white outline-none focus:border-[#E4B45A]"
        >
          <option value="">-- Behavior Tag --</option>
          {TRADE_BEHAVIOR_TAGS.map((tg) => (
            <option key={tg.id} value={tg.id}>
              {tg.label}
            </option>
          ))}
        </select>

        <div className="flex gap-2">
          <select
            value={assignStrategyId}
            onChange={(e) => setAssignStrategyId(e.target.value)}
            aria-label="Strategy to assign"
            className="min-w-0 flex-1 rounded-lg border border-white/10 bg-[#07080B] px-2.5 py-2 text-xs text-white outline-none focus:border-[#E4B45A]"
          >
            <option value="">-- Strategy --</option>
            {strategies.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          <button
            type="submit"
            disabled={createRule.isPending}
            className="sx-btn-primary shrink-0"
            title="Create Auto-Tag Rule"
          >
            <FaPlus size={11} />
          </button>
        </div>

        {customTags.length > 0 && (
          <div className="md:col-span-6">
            <select
              value={assignCustomTagId}
              onChange={(e) => setAssignCustomTagId(e.target.value)}
              aria-label="Optional custom tag"
              className="rounded-lg border border-white/10 bg-[#07080B] px-3 py-1.5 text-xs text-[#C7CEDB] outline-none focus:border-[#E4B45A]"
            >
              <option value="">Optional Custom Tag...</option>
              {customTags.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>
        )}
      </form>

      <div className="mt-4 space-y-2">
        {isLoading ? (
          <div className="py-4 text-xs text-[#9098A9]">Loading auto-tag rules...</div>
        ) : rules.length === 0 ? (
          <div className="rounded-lg border border-dashed border-white/10 py-5 text-center text-xs text-[#9098A9]">
            No auto-tag rules configured yet.
          </div>
        ) : (
          rules.map((rule) => {
            const condLabel = CONDITION_TYPES.find((c) => c.id === rule.conditionType)?.label || rule.conditionType;
            const stratName = strategies.find((s) => s.id === rule.assignStrategyId)?.name;
            const customName = customTags.find((t) => t.id === rule.assignCustomTagId)?.name;
            return (
              <div
                key={rule.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/[0.06] bg-[#0B0D12] px-3.5 py-2.5"
              >
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-semibold text-[#F2F4F8]">{rule.name}</span>
                  <span className="rounded bg-white/[0.05] px-2 py-0.5 font-mono text-[10.5px] text-[#9098A9]">
                    {condLabel}: <strong className="text-white">{rule.thresholdValue}</strong>
                  </span>
                  {rule.assignBehaviorTag && (
                    <span className="rounded border border-[#F45866]/30 bg-[#F45866]/10 px-2 py-0.5 font-mono text-[10.5px] text-[#F45866]">
                      Tag: {rule.assignBehaviorTag}
                    </span>
                  )}
                  {customName && (
                    <span className="rounded border border-[#4DA6FF]/30 bg-[#4DA6FF]/10 px-2 py-0.5 font-mono text-[10.5px] text-[#4DA6FF]">
                      Custom: {customName}
                    </span>
                  )}
                  {stratName && (
                    <span className="rounded border border-[#E4B45A]/30 bg-[#E4B45A]/10 px-2 py-0.5 font-mono text-[10.5px] text-[#E4B45A]">
                      Playbook: {stratName}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => updateRule.mutate({ id: rule.id, payload: { enabled: !rule.enabled } })}
                    className={`rounded border px-2 py-0.5 font-mono text-[10.5px] font-semibold ${
                      rule.enabled
                        ? 'border-[#18D49E]/40 bg-[#18D49E]/10 text-[#18D49E]'
                        : 'border-white/10 bg-white/[0.03] text-[#9098A9]'
                    }`}
                  >
                    {rule.enabled ? 'Enabled' : 'Disabled'}
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteRule.mutate(rule.id)}
                    aria-label="Delete auto-tag rule"
                    className="rounded border border-white/10 p-1.5 text-[#9098A9] hover:text-[#F45866]"
                  >
                    <FaTrash size={11} />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </section>
  );
}
