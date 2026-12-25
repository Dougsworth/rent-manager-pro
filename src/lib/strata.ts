/**
 * Strata maths. Pure functions: no database, no dates read from the clock.
 * A strata complex is a property of kind 'strata'. Its units are lots, each lot's
 * monthly amount is its maintenance fee, and the person on a lot is its owner.
 */

export interface LotInput {
  id: string;
  name: string;
  /** Monthly maintenance fee in J$. */
  fee: number;
}

export interface OwnerInput {
  id: string;
  unitId: string | null;
  firstName: string;
  lastName: string;
  email: string;
}

export interface ChargeInput {
  id: string;
  tenantId: string;
  amount: number;
  /** YYYY-MM-DD */
  dueDate: string;
  status: 'paid' | 'pending' | 'overdue';
  description?: string;
  invoiceNumber?: string;
  paymentToken?: string;
}

export interface PaymentInput {
  tenantId: string;
  amount: number;
  /** YYYY-MM-DD or ISO timestamp */
  date: string;
}

export interface LotRow {
  unitId: string;
  lot: string;
  fee: number;
  ownerId: string | null;
  ownerName: string;
  email: string;
  /** Unpaid charges already past their due date. */
  chargesBehind: number;
  /** J$ past due. */
  owed: number;
  /** J$ billed but not yet due. */
  notYetDue: number;
  oldestDue: string | null;
  /** Pay link token for the oldest unpaid charge. */
  payToken: string | null;
}

export interface ComplexSummary {
  lots: LotRow[];
  /** Sum of every lot's monthly fee. */
  monthlyFees: number;
  owed: number;
  lotsBehind: number;
  lotsWithoutOwner: number;
  collectedThisMonth: number;
}

/** Natural order so Lot 2 comes before Lot 10. */
export const byLotName = (a: string, b: string) => a.localeCompare(b, 'en', { numeric: true, sensitivity: 'base' });

export function buildComplex(
  lots: LotInput[],
  owners: OwnerInput[],
  charges: ChargeInput[],
  payments: PaymentInput[],
  today: string,
): ComplexSummary {
  const lotIds = new Set(lots.map((l) => l.id));
  const ownerByLot = new Map<string, OwnerInput>();
  for (const o of owners) if (o.unitId && lotIds.has(o.unitId) && !ownerByLot.has(o.unitId)) ownerByLot.set(o.unitId, o);
  const ownerIds = new Set([...ownerByLot.values()].map((o) => o.id));

  const rows: LotRow[] = lots.map((lot) => {
    const owner = ownerByLot.get(lot.id) ?? null;
    const unpaid = owner
      ? charges.filter((c) => c.tenantId === owner.id && c.status !== 'paid').sort((a, b) => a.dueDate.localeCompare(b.dueDate))
      : [];
    const late = unpaid.filter((c) => c.dueDate.slice(0, 10) < today);
    const upcoming = unpaid.filter((c) => c.dueDate.slice(0, 10) >= today);
    return {
      unitId: lot.id,
      lot: lot.name,
      fee: lot.fee,
      ownerId: owner?.id ?? null,
      ownerName: owner ? `${owner.firstName} ${owner.lastName}`.trim() : '',
      email: owner?.email ?? '',
      chargesBehind: late.length,
      owed: late.reduce((s, c) => s + c.amount, 0),
      notYetDue: upcoming.reduce((s, c) => s + c.amount, 0),
      oldestDue: unpaid[0]?.dueDate.slice(0, 10) ?? null,
      payToken: unpaid[0]?.paymentToken ?? null,
    };
  });

  rows.sort((a, b) => b.owed - a.owed || byLotName(a.lot, b.lot));

  const month = today.slice(0, 7);
  return {
    lots: rows,
    monthlyFees: lots.reduce((s, l) => s + l.fee, 0),
    owed: rows.reduce((s, r) => s + r.owed, 0),
    lotsBehind: rows.filter((r) => r.owed > 0).length,
    lotsWithoutOwner: rows.filter((r) => !r.ownerId).length,
    collectedThisMonth: payments
      .filter((p) => ownerIds.has(p.tenantId) && p.date.slice(0, 7) === month)
      .reduce((s, p) => s + p.amount, 0),
  };
}

export type LevyMode = 'same' | 'split';

export interface LevyLine {
  ownerId: string;
  lot: string;
  amount: number;
}

/**
 * Works out what each lot pays for a special levy.
 * - same: every lot with an owner pays `amount`.
 * - split: `amount` is the total, shared in proportion to each lot's monthly fee
 *   (equal shares if no fees are set). Whole dollars only; the few dollars left over
 *   from rounding go to the lots with the largest fees so the lines add up exactly.
 * Lots without an owner are left out, because there is nobody to bill.
 */
export function levyLines(lots: Pick<LotRow, 'ownerId' | 'lot' | 'fee'>[], mode: LevyMode, amount: number): LevyLine[] {
  const billable = lots.filter((l) => l.ownerId);
  const whole = Math.floor(amount);
  if (billable.length === 0 || !(whole > 0)) return [];

  if (mode === 'same') {
    return billable.map((l) => ({ ownerId: l.ownerId!, lot: l.lot, amount: whole }));
  }

  const totalFees = billable.reduce((s, l) => s + Math.max(l.fee, 0), 0);
  const weights = billable.map((l) => (totalFees > 0 ? Math.max(l.fee, 0) / totalFees : 1 / billable.length));
  const lines = billable.map((l, i) => ({ ownerId: l.ownerId!, lot: l.lot, amount: Math.floor(whole * weights[i]) }));

  let left = whole - lines.reduce((s, l) => s + l.amount, 0);
  const order = lines.map((_, i) => i).sort((a, b) => weights[b] - weights[a] || byLotName(lines[a].lot, lines[b].lot));
  for (let i = 0; left > 0; i = (i + 1) % order.length) {
    lines[order[i]].amount += 1;
    left -= 1;
  }
  return lines.filter((l) => l.amount > 0);
}

export interface StatementLine {
  date: string;
  text: string;
  /** Positive for a charge, negative for a payment. */
  amount: number;
  balance: number;
}

/** A running account for one lot: charges add, payments subtract, oldest first. */
export function buildStatement(charges: ChargeInput[], payments: PaymentInput[], from: string, to: string): { opening: number; lines: StatementLine[]; closing: number } {
  const events = [
    ...charges.map((c) => ({ date: c.dueDate.slice(0, 10), text: c.description || c.invoiceNumber || 'Charge', amount: c.amount })),
    ...payments.map((p) => ({ date: p.date.slice(0, 10), text: 'Payment received', amount: -p.amount })),
  ].sort((a, b) => a.date.localeCompare(b.date) || b.amount - a.amount);

  let balance = 0;
  let opening = 0;
  const lines: StatementLine[] = [];
  for (const e of events) {
    if (e.date > to) break;
    balance += e.amount;
    if (e.date < from) opening = balance;
    else lines.push({ ...e, balance });
  }
  return { opening, lines, closing: balance };
}
