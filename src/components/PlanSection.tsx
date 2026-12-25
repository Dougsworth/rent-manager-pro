import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { usePlan } from '@/hooks/usePlan';
import { getPlanRequests, requestPlan } from '@/services/plans';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { StatCard } from '@/components/ui/stat-card';
import { formatMoney } from '@/lib/money';
import { formatDate } from '@/utils/formatDate';
import { cn } from '@/lib/utils';
import {
  PLANS, planById, monthlyPrice, billedAmount, suggestPlan, allowance, peopleCount,
  TRIAL_DAYS, type Billing, type PlanId,
} from '@/lib/plans';
import type { PlanRequest } from '@/types/app.types';

type PaidPlan = Exclude<PlanId, 'free'>;

const STATUS_WORDS: Record<string, string> = {
  active: 'Active',
  trial: 'Free trial',
  past_due: 'Invoice overdue',
  cancelled: 'Cancelled',
};

/** Settings, Plan: what you are on, what you are using, and how to change it. */
export function PlanSection() {
  const { user, profile } = useAuth();
  const { plan, subscription, usage, loading, failed } = usePlan();
  const [requests, setRequests] = useState<PlanRequest[]>([]);
  const [choice, setChoice] = useState<PaidPlan | null>(null);
  const [billing, setBilling] = useState<Billing>('monthly');
  const [note, setNote] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');

  const userId = user?.id;
  useEffect(() => {
    if (!userId) return;
    getPlanRequests(userId).then(setRequests).catch(() => setRequests([]));
  }, [userId]);

  if (loading) {
    return (
      <div className="space-y-3">
        <Skeleton className="h-7 w-48" />
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }

  if (failed) {
    return (
      <div className="border-t border-rule py-4">
        <p className="text-lg font-semibold">Your plan did not load</p>
        <p className="mt-1 max-w-xl text-[15px] text-quiet">
          Nothing in your account is affected. Check your connection and open this page again, or write to{' '}
          <a className="text-shell underline" href="mailto:support@easycollectja.com">support@easycollectja.com</a>.
        </p>
      </div>
    );
  }

  const current = planById(plan);
  const suggested = suggestPlan(usage);
  const selected: PaidPlan = choice ?? (suggested === 'free' ? 'landlord' : suggested);
  const limit = allowance(plan, subscription?.cap_override);
  const open = requests.find((r) => r.status === 'new' || r.status === 'invoiced');
  const price = billedAmount(selected, usage, billing);

  const send = async () => {
    if (!user) return;
    setError('');
    setSending(true);
    try {
      const made = await requestPlan(user.id, selected, billing, usage, note);
      setRequests((prev) => [made, ...prev]);
      setNote('');
    } catch {
      setError('Your request did not send. Check your connection and try again.');
    } finally {
      setSending(false);
    }
  };

  return (
    <>
      <div className="mb-5">
        <h2 className="text-xl font-semibold text-ink">Plan</h2>
        <p className="mt-1 max-w-xl text-[15px] text-quiet">
          What you are on and what you are using. Full details are on the <Link className="text-shell underline" to="/pricing">prices page</Link>.
        </p>
      </div>

      <div className="border-t border-rule py-4">
        <p className="text-lg font-semibold">
          You are on the {current.name} plan
          {subscription && plan !== 'free' ? <span className="font-normal text-quiet">, {STATUS_WORDS[subscription.status]?.toLowerCase()}</span> : null}
        </p>
        <p className="mt-1 max-w-xl text-[15px] text-quiet">
          {plan === 'free'
            ? `Free holds up to ${limit.people} tenants or loans. You have ${peopleCount(usage)}.`
            : `${formatMoney(monthlyPrice(plan, usage))} a month at what you hold today.`}
          {subscription?.status === 'trial' && subscription.trial_ends_on ? ` Your free trial ends ${formatDate(subscription.trial_ends_on)}.` : ''}
          {subscription?.status === 'active' && subscription.renews_on ? ` Next invoice ${formatDate(subscription.renews_on)}.` : ''}
          {subscription?.status === 'past_due' ? ' An invoice is overdue. Pay it to keep adding tenants and loans.' : ''}
        </p>
        <div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-4">
          <StatCard label="Rental units" value={String(usage.units)} />
          <StatCard label="Strata lots" value={String(usage.lots)} />
          <StatCard label="Tenants and owners" value={String(usage.tenants)} />
          <StatCard label="Active loans" value={String(usage.activeLoans)} />
        </div>
      </div>

      {open ? (
        <div className="border-t border-rule py-4" role="status">
          <p className="text-[15px] font-semibold">We have your request for the {planById(open.plan).name} plan</p>
          <p className="mt-1 max-w-xl text-[15px] text-quiet">
            Sent {formatDate(open.created_at)}. An invoice for {formatMoney(open.quoted_jmd)} goes to {profile?.email || 'your email'} within one working day,
            payable by bank transfer or Lynk. Your first {TRIAL_DAYS} days are free and your plan stays on while we sort out payment.
          </p>
        </div>
      ) : (
        <div className="border-t border-rule py-4">
          <h3 className="text-[15px] font-semibold">Move to a paid plan</h3>
          <p className="mt-1 max-w-xl text-[15px] text-quiet">
            Prices below are for what your account holds today. The first {TRIAL_DAYS} days are free. You pay by bank transfer or Lynk from an invoice, and nothing is charged automatically.
          </p>

          <fieldset className="mt-4">
            <legend className="sr-only">Choose a plan</legend>
            {PLANS.filter((p) => p.id !== 'free' && p.id !== plan).map((p) => {
              const id = p.id as PaidPlan;
              const on = selected === id;
              return (
                <label key={id} className={cn('flex cursor-pointer items-start gap-3 border-t border-rule py-3', on && 'bg-secondary/60')}>
                  <input
                    type="radio"
                    name="plan-choice"
                    className="mt-1 h-4 w-4 accent-[#0E3B30]"
                    checked={on}
                    onChange={() => setChoice(id)}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15px] font-semibold">{p.name}{id === suggested ? <span className="font-normal text-quiet">, fits what you hold</span> : null}</span>
                    <span className="block text-[13.5px] text-quiet">{p.forWho}. {p.priceLine} {p.priceNote.charAt(0).toLowerCase() + p.priceNote.slice(1)}.</span>
                  </span>
                  <span className="num whitespace-nowrap text-[15px] font-semibold">{formatMoney(monthlyPrice(id, usage))}<span className="font-normal text-quiet"> a month</span></span>
                </label>
              );
            })}
          </fieldset>

          {usage.units > 0 && usage.lots > 0 && (
            <p className="border-t border-rule py-3 text-[13.5px] text-quiet">
              You hold both rental units and strata lots. Each plan above prices one of them. Say so in the note and we will quote the two together.
            </p>
          )}

          <fieldset className="mt-4 flex flex-wrap gap-x-6 gap-y-2 border-t border-rule pt-4">
            <legend className="sr-only">How often to pay</legend>
            {(['monthly', 'yearly'] as const).map((b) => (
              <label key={b} className="flex cursor-pointer items-center gap-2 text-[15px]">
                <input type="radio" name="plan-billing" className="h-4 w-4 accent-[#0E3B30]" checked={billing === b} onChange={() => setBilling(b)} />
                {b === 'monthly' ? 'Pay each month' : 'Pay for a year, two months free'}
              </label>
            ))}
          </fieldset>

          <div className="mt-4">
            <label htmlFor="plan-note" className="block text-sm font-medium text-ink">Anything we should know (optional)</label>
            <textarea
              id="plan-note"
              rows={2}
              maxLength={2000}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="For example: we manage 3 complexes and want our levy schedule loaded for us"
              className="mt-1.5 w-full rounded-[3px] border border-input bg-transparent px-3 py-2 text-sm text-ink placeholder:text-quiet hover:border-quiet focus:border-paid focus:outline-2 focus:outline-offset-0 focus:outline-paid"
            />
          </div>

          <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center">
            <Button onClick={send} disabled={sending} className="max-sm:h-12">
              {sending ? 'Sending' : `Ask for ${planById(selected).name}, ${formatMoney(price)} ${billing === 'yearly' ? 'a year' : 'a month'}`}
            </Button>
            {error && <p role="alert" className="text-sm font-medium text-late">{error}</p>}
          </div>
        </div>
      )}
    </>
  );
}
