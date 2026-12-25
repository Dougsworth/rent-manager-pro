import { supabase } from '@/lib/supabase';
import { logActivity } from '@/services/activityLog';
import { isoDate } from '@/services/collections';
import {
  buildComplex, buildStatement, levyLines,
  type ChargeInput, type ComplexSummary, type LevyMode, type LotRow, type OwnerInput, type PaymentInput,
} from '@/lib/strata';

export interface Complex extends ComplexSummary {
  id: string;
  name: string;
  address: string;
}

const toCharge = (i: any): ChargeInput => ({
  id: i.id,
  tenantId: i.tenant_id,
  amount: Number(i.amount),
  dueDate: i.due_date,
  status: i.status,
  description: i.description ?? '',
  invoiceNumber: i.invoice_number,
  paymentToken: i.payment_token,
});

const toPayment = (p: any): PaymentInput => ({ tenantId: p.tenant_id, amount: Number(p.amount), date: p.payment_date });

/** Every strata complex on the account with its lots, owners and arrears. */
export async function getComplexes(landlordId: string, now = new Date()): Promise<Complex[]> {
  const { data: properties, error } = await supabase
    .from('properties')
    .select('id, name, address, kind, units(id, name, rent_amount)')
    .eq('landlord_id', landlordId)
    .eq('kind', 'strata')
    .order('name');
  if (error) throw error;

  const list = (properties ?? []) as unknown as { id: string; name: string; address: string; units: { id: string; name: string; rent_amount: number }[] }[];
  if (list.length === 0) return [];

  const unitIds = list.flatMap((p) => p.units.map((u) => u.id));
  const ownersRes = unitIds.length
    ? await supabase.from('tenants').select('id, unit_id, first_name, last_name, email').eq('landlord_id', landlordId).in('unit_id', unitIds)
    : { data: [], error: null };
  if (ownersRes.error) throw ownersRes.error;

  const owners: OwnerInput[] = ((ownersRes.data ?? []) as any[]).map((t) => ({
    id: t.id, unitId: t.unit_id, firstName: t.first_name, lastName: t.last_name, email: t.email,
  }));
  const ownerIds = owners.map((o) => o.id);

  const monthStart = `${isoDate(now).slice(0, 7)}-01`;
  const [invoiceRes, paymentRes] = ownerIds.length
    ? await Promise.all([
        supabase.from('invoices').select('id, tenant_id, amount, due_date, status, description, invoice_number, payment_token').in('tenant_id', ownerIds).neq('status', 'paid'),
        supabase.from('payments').select('tenant_id, amount, payment_date, status').in('tenant_id', ownerIds).gte('payment_date', monthStart),
      ])
    : [{ data: [], error: null }, { data: [], error: null }];
  if (invoiceRes.error) throw invoiceRes.error;
  if (paymentRes.error) throw paymentRes.error;

  const charges = ((invoiceRes.data ?? []) as any[]).map(toCharge);
  const payments = ((paymentRes.data ?? []) as any[]).filter((p) => p.status !== 'failed').map(toPayment);

  return list.map((p) => ({
    id: p.id,
    name: p.name,
    address: p.address,
    ...buildComplex(
      p.units.map((u) => ({ id: u.id, name: u.name, fee: Number(u.rent_amount) })),
      owners,
      charges,
      payments,
      isoDate(now),
    ),
  }));
}

/**
 * Raises a special levy: one invoice for each lot that has an owner.
 * Unlike the monthly run, this never skips a lot because it already has a bill this month.
 */
export async function raiseLevy(
  landlordId: string,
  complex: { id: string; name: string; lots: LotRow[] },
  levy: { description: string; mode: LevyMode; amount: number; dueDate: string },
): Promise<{ created: number; failed: number; total: number }> {
  const lines = levyLines(complex.lots, levy.mode, levy.amount);
  let created = 0;
  let failed = 0;
  let total = 0;

  for (const line of lines) {
    const { error } = await supabase.from('invoices').insert({
      landlord_id: landlordId,
      tenant_id: line.ownerId,
      amount: line.amount,
      due_date: levy.dueDate,
      description: levy.description,
      invoice_number: 'TEMP', // trigger will overwrite
    });
    if (error) {
      console.error(`Levy for ${line.lot} failed:`, error);
      failed++;
    } else {
      created++;
      total += line.amount;
    }
  }

  if (created > 0) {
    logActivity(
      landlordId, 'invoice_created', 'invoice',
      `Raised "${levy.description}" on ${created} ${created === 1 ? 'lot' : 'lots'} at ${complex.name}, J$${total.toLocaleString('en-JM')} in total`,
      complex.id, { mode: levy.mode, amount: levy.amount, due_date: levy.dueDate },
    );
  }
  return { created, failed, total };
}

/** Everything billed to and paid by one owner in a period, with a running balance. */
export async function getLotStatement(ownerId: string, from: string, to: string) {
  const [invoiceRes, paymentRes] = await Promise.all([
    supabase.from('invoices').select('id, tenant_id, amount, due_date, status, description, invoice_number, payment_token').eq('tenant_id', ownerId).lte('due_date', to),
    supabase.from('payments').select('tenant_id, amount, payment_date, status').eq('tenant_id', ownerId).lte('payment_date', `${to}T23:59:59`),
  ]);
  if (invoiceRes.error) throw invoiceRes.error;
  if (paymentRes.error) throw paymentRes.error;

  return buildStatement(
    ((invoiceRes.data ?? []) as any[]).map(toCharge),
    ((paymentRes.data ?? []) as any[]).filter((p) => p.status !== 'failed').map(toPayment),
    from,
    to,
  );
}
