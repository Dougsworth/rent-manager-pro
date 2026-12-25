import { describe, it, expect } from 'vitest';
import {
  monthlyPrice, billedAmount, strataComplexPrice, canAdd, suggestPlan, allowance, limitMessage, PLANS,
  type Usage,
} from '../plans';

const usage = (over: Partial<Usage> = {}): Usage => ({ units: 0, lots: 0, complexes: [], tenants: 0, activeLoans: 0, ...over });

describe('monthlyPrice', () => {
  it('charges nothing on Free and a flat J$2,500 on Landlord', () => {
    expect(monthlyPrice('free', usage({ units: 3 }))).toBe(0);
    expect(monthlyPrice('landlord', usage({ units: 8 }))).toBe(2500);
  });

  it('charges managers J$200 a unit with a J$5,000 floor', () => {
    expect(monthlyPrice('manager', usage({ units: 12 }))).toBe(5000); // 2,400 lifts to the floor
    expect(monthlyPrice('manager', usage({ units: 50 }))).toBe(10000);
    expect(monthlyPrice('manager', usage({ units: 100 }))).toBe(20000);
  });

  it('drops managers to J$150 a unit above 100 units', () => {
    expect(monthlyPrice('manager', usage({ units: 140 }))).toBe(20000 + 40 * 150);
  });

  it('prices strata per complex: flat under 10 lots, per lot with a floor from 10', () => {
    expect(strataComplexPrice(6)).toBe(2500);
    expect(strataComplexPrice(10)).toBe(3500); // 1,750 lifts to the floor
    expect(strataComplexPrice(20)).toBe(3500);
    expect(strataComplexPrice(48)).toBe(8400);
    expect(monthlyPrice('strata', usage({ lots: 54, complexes: [6, 48] }))).toBe(2500 + 8400);
  });

  it('quotes the smallest strata price before any complex is added', () => {
    expect(monthlyPrice('strata', usage())).toBe(2500);
  });

  it('charges lenders J$150 an active loan with a J$5,000 floor', () => {
    expect(monthlyPrice('lender', usage({ activeLoans: 10 }))).toBe(5000);
    expect(monthlyPrice('lender', usage({ activeLoans: 60 }))).toBe(9000);
  });
});

describe('billedAmount', () => {
  it('charges ten months for a year', () => {
    expect(billedAmount('landlord', usage(), 'monthly')).toBe(2500);
    expect(billedAmount('landlord', usage(), 'yearly')).toBe(25000);
  });
});

describe('limits', () => {
  it('stops Free at 3 tenants or loans combined', () => {
    expect(canAdd('person', 'free', usage({ tenants: 2 }))).toBe(true);
    expect(canAdd('person', 'free', usage({ tenants: 2, activeLoans: 1 }))).toBe(false);
    expect(canAdd('person', 'free', usage({ tenants: 3 }))).toBe(false);
  });

  it('lets an account that was already over the Free limit keep its count, and no more', () => {
    expect(allowance('free', 7).people).toBe(7);
    expect(canAdd('person', 'free', usage({ tenants: 6 }), 7)).toBe(true);
    expect(canAdd('person', 'free', usage({ tenants: 7 }), 7)).toBe(false);
  });

  it('never lowers the Free limit below 3 with an override', () => {
    expect(allowance('free', 1).people).toBe(3);
  });

  it('stops Landlord at 10 units and leaves people open', () => {
    expect(canAdd('unit', 'landlord', usage({ units: 9 }))).toBe(true);
    expect(canAdd('unit', 'landlord', usage({ units: 10 }))).toBe(false);
    expect(canAdd('person', 'landlord', usage({ tenants: 40 }))).toBe(true);
  });

  it('puts no limit on Manager, Strata or Lender', () => {
    for (const plan of ['manager', 'strata', 'lender'] as const) {
      expect(canAdd('unit', plan, usage({ units: 900 }))).toBe(true);
      expect(canAdd('person', plan, usage({ tenants: 900 }))).toBe(true);
    }
  });

  it('says why in plain words', () => {
    expect(limitMessage('person', 'free')).toMatch(/up to 3 tenants or loans/);
    expect(limitMessage('unit', 'landlord')).toMatch(/up to 10 units/);
  });
});

describe('suggestPlan', () => {
  it('keeps small accounts on Free', () => {
    expect(suggestPlan(usage({ units: 2, tenants: 2 }))).toBe('free');
  });
  it('suggests Landlord up to 10 units and Manager above', () => {
    expect(suggestPlan(usage({ units: 6, tenants: 6 }))).toBe('landlord');
    expect(suggestPlan(usage({ units: 24, tenants: 20 }))).toBe('manager');
  });
  it('suggests Strata when lots outnumber rental units', () => {
    expect(suggestPlan(usage({ lots: 30, complexes: [30], tenants: 30 }))).toBe('strata');
  });
  it('suggests Lender when loans are the main business', () => {
    expect(suggestPlan(usage({ activeLoans: 25, tenants: 1 }))).toBe('lender');
  });
});

describe('plan list', () => {
  it('has five plans with unique ids and something included in each', () => {
    expect(PLANS.map((p) => p.id)).toEqual(['free', 'landlord', 'manager', 'strata', 'lender']);
    for (const p of PLANS) expect(p.includes.length).toBeGreaterThan(0);
  });
});
