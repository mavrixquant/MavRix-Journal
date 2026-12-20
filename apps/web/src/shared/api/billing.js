import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiJson } from './client';

export const billingKeys = {
  plans: ['billing', 'plans'],
  me: ['billing', 'me'],
};

export function useBillingPlans() {
  return useQuery({
    queryKey: billingKeys.plans,
    queryFn: () => apiJson('/api/billing/plans'),
    staleTime: 60_000,
  });
}

export function useBillingMe({ enabled = true } = {}) {
  return useQuery({
    queryKey: billingKeys.me,
    queryFn: () => apiJson('/api/billing/me'),
    enabled,
    staleTime: 15_000,
  });
}

export function useRedeemPromo() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (code) =>
      apiJson('/api/billing/redeem-promo', {
        method: 'POST',
        body: JSON.stringify({ code }),
      }),
    onSuccess: (data) => {
      if (data) qc.setQueryData(billingKeys.me, data);
      qc.invalidateQueries({ queryKey: billingKeys.me });
      qc.invalidateQueries({ queryKey: ['auth', 'me'] });
    },
  });
}

export function useCheckoutIntent() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ tier = 'pro', billingCycle = 'monthly', note = '' } = {}) =>
      apiJson('/api/billing/checkout-intent', {
        method: 'POST',
        body: JSON.stringify({ tier, billingCycle, note }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: billingKeys.me });
    },
  });
}
