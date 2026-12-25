import { supabase } from '@/lib/supabase';
import { billedAmount, type Billing, type PlanId, type Usage } from '@/lib/plans';
import type { PlanRequest, Subscription } from '@/types/app.types';

/** Counts what the account holds today. Strata lots and rental units are counted apart. */
export async function getUsage(landlordId: string): Promise<Usage> {
  const [properties, tenants, loans] = await Promise.all([
    supabase.from('properties').select('id, kind, units(id)').eq('landlord_id', landlordId),
    supabase.from('tenants').select('id', { count: 'exact', head: true }).eq('landlord_id', landlordId),
    supabase.from('loans').select('id', { count: 'exact', head: true }).eq('landlord_id', landlordId).eq('status', 'active'),
  ]);

  if (properties.error) throw properties.error;
  if (tenants.error) throw tenants.error;
  if (loans.error) throw loans.error;

  let units = 0;
  let lots = 0;
  const complexes: number[] = [];
  for (const p of (properties.data ?? []) as unknown as { kind?: string; units?: unknown[] }[]) {
    const count = p.units?.length ?? 0;
    if (p.kind === 'strata') {
      lots += count;
      complexes.push(count);
    } else {
      units += count;
    }
  }

  return { units, lots, complexes, tenants: tenants.count ?? 0, activeLoans: loans.count ?? 0 };
}

/** The account's plan. Accounts with no row yet are on Free. */
export async function getSubscription(landlordId: string): Promise<Subscription | null> {
  const { data, error } = await supabase
    .from('subscriptions')
    .select('*')
    .eq('landlord_id', landlordId)
    .maybeSingle();

  if (error) throw error;
  return (data as Subscription | null) ?? null;
}

export async function getPlanRequests(landlordId: string): Promise<PlanRequest[]> {
  const { data, error } = await supabase
    .from('plan_requests')
    .select('*')
    .eq('landlord_id', landlordId)
    .order('created_at', { ascending: false })
    .limit(5);

  if (error) throw error;
  return (data ?? []) as PlanRequest[];
}

/**
 * Asks to move to a paid plan. Nothing is charged here: the request is saved with the
 * price shown to the customer, and an invoice follows by email for bank transfer or Lynk.
 */
export async function requestPlan(
  landlordId: string,
  plan: Exclude<PlanId, 'free'>,
  billing: Billing,
  usage: Usage,
  note: string,
): Promise<PlanRequest> {
  const { data, error } = await supabase
    .from('plan_requests')
    .insert({
      landlord_id: landlordId,
      plan,
      billing,
      quoted_jmd: billedAmount(plan, usage, billing),
      usage: usage as unknown as Record<string, unknown>,
      note: note.trim().slice(0, 2000),
    })
    .select()
    .single();

  if (error) throw error;

  // Tell the EasyCollect team. The request is already saved, so a failed email is not an error for the customer.
  supabase.functions
    .invoke('notify-plan-request', { body: { request_id: (data as PlanRequest).id } })
    .catch((err) => console.error('Plan request email failed:', err));

  return data as PlanRequest;
}
