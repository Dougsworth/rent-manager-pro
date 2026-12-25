import { describe, it, expect } from 'vitest';
import { buildComplex, levyLines, buildStatement, byLotName, type ChargeInput, type LotInput, type OwnerInput } from '../strata';

const lots: LotInput[] = [
  { id: 'u1', name: 'Lot 1', fee: 12000 },
  { id: 'u2', name: 'Lot 2', fee: 12000 },
  { id: 'u10', name: 'Lot 10', fee: 18000 },
  { id: 'u3', name: 'Lot 3', fee: 12000 },
];
const owners: OwnerInput[] = [
  { id: 'o1', unitId: 'u1', firstName: 'Marcia', lastName: 'Reid', email: 'm@example.com' },
  { id: 'o2', unitId: 'u2', firstName: 'Devon', lastName: 'Brown', email: '' },
  { id: 'o10', unitId: 'u10', firstName: 'Ann', lastName: 'Lee', email: '' },
  { id: 'elsewhere', unitId: 'other-building', firstName: 'Not', lastName: 'Here', email: '' },
];
const charge = (over: Partial<ChargeInput>): ChargeInput => ({ id: 'c', tenantId: 'o1', amount: 12000, dueDate: '2026-12-01', status: 'pending', ...over });
const TODAY = '2026-12-25';

describe('buildComplex', () => {
  const charges = [
    charge({ id: 'a', tenantId: 'o1', dueDate: '2026-10-01', status: 'overdue', paymentToken: 'tok-oct' }),
    charge({ id: 'b', tenantId: 'o1', dueDate: '2026-11-01', status: 'overdue' }),
    charge({ id: 'c', tenantId: 'o1', dueDate: '2026-12-01', status: 'paid' }),
    charge({ id: 'd', tenantId: 'o2', dueDate: '2027-01-01', status: 'pending' }),
    charge({ id: 'e', tenantId: 'o10', amount: 18000, dueDate: '2026-12-01', status: 'pending' }),
    charge({ id: 'f', tenantId: 'elsewhere', dueDate: '2026-01-01', status: 'overdue' }),
  ];
  const payments = [
    { tenantId: 'o1', amount: 12000, date: '2026-12-03' },
    { tenantId: 'o2', amount: 12000, date: '2026-11-28' },
    { tenantId: 'elsewhere', amount: 99999, date: '2026-12-10' },
  ];
  const s = buildComplex(lots, owners, charges, payments, TODAY);

  it('adds up fees, arrears and this month’s collections for this complex only', () => {
    expect(s.monthlyFees).toBe(54000);
    expect(s.owed).toBe(24000 + 18000);
    expect(s.lotsBehind).toBe(2);
    expect(s.collectedThisMonth).toBe(12000);
  });

  it('counts a charge as behind only once its due date has passed', () => {
    const lot2 = s.lots.find((l) => l.lot === 'Lot 2')!;
    expect(lot2.owed).toBe(0);
    expect(lot2.notYetDue).toBe(12000);
    expect(lot2.chargesBehind).toBe(0);
  });

  it('puts the lot owing most first and points its pay link at the oldest charge', () => {
    expect(s.lots[0].lot).toBe('Lot 1');
    expect(s.lots[0].chargesBehind).toBe(2);
    expect(s.lots[0].oldestDue).toBe('2026-10-01');
    expect(s.lots[0].payToken).toBe('tok-oct');
  });

  it('flags lots with nobody to bill', () => {
    expect(s.lotsWithoutOwner).toBe(1);
    const lot3 = s.lots.find((l) => l.lot === 'Lot 3')!;
    expect(lot3.ownerId).toBeNull();
    expect(lot3.owed).toBe(0);
  });
});

describe('byLotName', () => {
  it('sorts Lot 2 before Lot 10', () => {
    expect(['Lot 10', 'Lot 2', 'Lot 1'].sort(byLotName)).toEqual(['Lot 1', 'Lot 2', 'Lot 10']);
  });
});

describe('levyLines', () => {
  const rows = [
    { ownerId: 'o1', lot: 'Lot 1', fee: 12000 },
    { ownerId: 'o2', lot: 'Lot 2', fee: 12000 },
    { ownerId: 'o10', lot: 'Lot 10', fee: 18000 },
    { ownerId: null, lot: 'Lot 3', fee: 12000 },
  ];

  it('bills the same amount to every lot that has an owner', () => {
    const lines = levyLines(rows, 'same', 25000);
    expect(lines).toHaveLength(3);
    expect(lines.every((l) => l.amount === 25000)).toBe(true);
  });

  it('splits a total by each lot’s share of the fees and adds up exactly', () => {
    const lines = levyLines(rows, 'split', 100000);
    expect(lines.reduce((s, l) => s + l.amount, 0)).toBe(100000);
    // shares are 12/42, 12/42, 18/42 of 100,000
    expect(lines.find((l) => l.lot === 'Lot 10')!.amount).toBe(42858);
    expect(lines.find((l) => l.lot === 'Lot 1')!.amount).toBe(28571);
    expect(lines.find((l) => l.lot === 'Lot 2')!.amount).toBe(28571);
  });

  it('splits equally when no fees are set', () => {
    const lines = levyLines(rows.map((r) => ({ ...r, fee: 0 })), 'split', 10);
    expect(lines.reduce((s, l) => s + l.amount, 0)).toBe(10);
    expect(lines.map((l) => l.amount).sort()).toEqual([3, 3, 4]);
  });

  it('bills nobody for a zero amount or a complex with no owners', () => {
    expect(levyLines(rows, 'same', 0)).toEqual([]);
    expect(levyLines([{ ownerId: null, lot: 'Lot 3', fee: 1 }], 'split', 5000)).toEqual([]);
  });
});

describe('buildStatement', () => {
  const charges = [
    charge({ id: '1', dueDate: '2026-09-01', description: 'September maintenance' }),
    charge({ id: '2', dueDate: '2026-10-01', description: 'October maintenance' }),
    charge({ id: '3', dueDate: '2026-11-01', description: 'November maintenance' }),
  ];
  const payments = [
    { tenantId: 'o1', amount: 12000, date: '2026-09-05' },
    { tenantId: 'o1', amount: 6000, date: '2026-10-20T14:00:00Z' },
  ];

  it('carries the balance from before the period as the opening balance', () => {
    const s = buildStatement(charges, payments, '2026-10-01', '2026-12-31');
    expect(s.opening).toBe(0);
    expect(s.lines.map((l) => l.balance)).toEqual([12000, 6000, 18000]);
    expect(s.closing).toBe(18000);
  });

  it('leaves out anything after the period', () => {
    const s = buildStatement(charges, payments, '2026-09-01', '2026-09-30');
    expect(s.lines).toHaveLength(2);
    expect(s.closing).toBe(0);
  });

  it('shows a charge before a payment made the same day', () => {
    const s = buildStatement([charge({ dueDate: '2026-12-01' })], [{ tenantId: 'o1', amount: 12000, date: '2026-12-01' }], '2026-12-01', '2026-12-31');
    expect(s.lines.map((l) => l.amount)).toEqual([12000, -12000]);
  });
});
