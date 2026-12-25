import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { getSubscription, getUsage } from '@/services/plans';
import { canAdd, limitMessage, type AddKind, type PlanId, type Usage } from '@/lib/plans';
import type { Subscription } from '@/types/app.types';

const EMPTY: Usage = { units: 0, lots: 0, complexes: [], tenants: 0, activeLoans: 0 };

/**
 * The signed in account's plan and what it is using.
 * If the plan cannot be loaded (for example before the plans tables exist), nothing is
 * blocked: a billing hiccup must never stop someone collecting rent.
 */
export function usePlan() {
  const { user } = useAuth();
  const [subscription, setSubscription] = useState<Subscription | null>(null);
  const [usage, setUsage] = useState<Usage>(EMPTY);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  const userId = user?.id;
  const refresh = useCallback(async () => {
    if (!userId) return;
    try {
      const [sub, use] = await Promise.all([getSubscription(userId), getUsage(userId)]);
      setSubscription(sub);
      setUsage(use);
      setFailed(false);
    } catch (err) {
      console.error('Could not load plan:', err);
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => { refresh(); }, [refresh]);

  const plan: PlanId = subscription?.plan ?? 'free';

  /** Null when the add is allowed, otherwise a sentence saying why not. */
  const blocked = (kind: AddKind): string | null => {
    if (loading || failed) return null;
    return canAdd(kind, plan, usage, subscription?.cap_override) ? null : limitMessage(kind, plan);
  };

  return { plan, subscription, usage, loading, failed, blocked, refresh };
}
