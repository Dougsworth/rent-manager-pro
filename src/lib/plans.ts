/**
 * EasyCollect plans and prices. All amounts are Jamaican dollars a month.
 * This file is the one place prices live: the pricing page, the Plan section in
 * Settings and the limit checks all read from here.
 */

export type PlanId = 'free' | 'landlord' | 'manager' | 'strata' | 'lender';
export type Billing = 'monthly' | 'yearly';

/** What an account is using right now. */
export interface Usage {
  /** Units in rental properties. */
  units: number;
  /** Lots in strata complexes. */
  lots: number;
  /** One entry per strata complex, with its lot count. Strata is priced per complex. */
  complexes: number[];
  /** Tenants and owners on file. */
  tenants: number;
  /** Loans that are still being repaid. */
  activeLoans: number;
}

export interface Plan {
  id: PlanId;
  name: string;
  /** One line under the name. */
  forWho: string;
  /** How the price is described on the pricing page. */
  priceLine: string;
  priceNote: string;
  includes: string[];
}

export const FREE_PEOPLE = 3;
export const LANDLORD_UNITS = 10;
export const LANDLORD_PRICE = 2500;
export const MANAGER_PER_UNIT = 200;
export const MANAGER_PER_UNIT_OVER_100 = 150;
export const MANAGER_MINIMUM = 5000;
export const STRATA_SMALL_FLAT = 2500;
export const STRATA_SMALL_LOTS = 10;
export const STRATA_PER_LOT = 175;
export const STRATA_MINIMUM = 3500;
export const LENDER_PER_LOAN = 150;
export const LENDER_MINIMUM = 5000;
/** One time, for importing a rent roll, levy schedule or loan book. */
export const SETUP_FEE = 15000;
/** Paying for a year costs ten months. */
export const YEARLY_MONTHS_CHARGED = 10;
export const TRIAL_DAYS = 30;

export const PLANS: Plan[] = [
  {
    id: 'free',
    name: 'Free',
    forWho: 'One or two tenants, or a loan to a friend',
    priceLine: 'J$0',
    priceNote: `Up to ${FREE_PEOPLE} tenants or loans`,
    includes: ['Every feature in the app', 'Pay links and proof of payment', 'Invoices, receipts and reminders'],
  },
  {
    id: 'landlord',
    name: 'Landlord',
    forWho: 'Your own rental units',
    priceLine: 'J$2,500',
    priceNote: `A month, up to ${LANDLORD_UNITS} units`,
    includes: ['As many tenants as your units hold', 'Recurring invoices and late fees', 'Reports and CSV or PDF export', 'Lease documents kept with each tenant'],
  },
  {
    id: 'manager',
    name: 'Manager',
    forWho: 'Property managers and realtors with a rentals arm',
    priceLine: 'J$200',
    priceNote: 'A unit a month, from J$5,000. J$150 a unit above 100',
    includes: ['As many properties and units as you manage', 'Collection report by property', 'Recurring invoices, late fees and reminders', 'Rent roll loaded for you with setup'],
  },
  {
    id: 'strata',
    name: 'Strata',
    forWho: 'Strata corporations and the people who manage them',
    priceLine: 'J$175',
    priceNote: 'A lot a month, from J$3,500 a complex. J$2,500 flat under 10 lots',
    includes: ['Maintenance fees billed to every lot each month', 'Special levies in one step', 'Arrears list and a statement for each lot', 'Owners pay by link and send proof'],
  },
  {
    id: 'lender',
    name: 'Lender',
    forWho: 'Micro lenders and credit businesses',
    priceLine: 'J$150',
    priceNote: 'An active loan a month, from J$5,000',
    includes: ['Instalment schedules for every loan', 'Reminders before and after each due date', 'Repayment history for each borrower', 'Loan book loaded for you with setup'],
  },
];

export const planById = (id: PlanId): Plan => PLANS.find((p) => p.id === id) ?? PLANS[0];

/** Monthly price for one strata complex. */
export function strataComplexPrice(lots: number): number {
  if (lots <= 0) return 0;
  if (lots < STRATA_SMALL_LOTS) return STRATA_SMALL_FLAT;
  return Math.max(STRATA_MINIMUM, lots * STRATA_PER_LOT);
}

/** Monthly price in J$ for a plan at a given usage. */
export function monthlyPrice(plan: PlanId, usage: Usage): number {
  switch (plan) {
    case 'free':
      return 0;
    case 'landlord':
      return LANDLORD_PRICE;
    case 'manager': {
      const first = Math.min(usage.units, 100) * MANAGER_PER_UNIT;
      const rest = Math.max(usage.units - 100, 0) * MANAGER_PER_UNIT_OVER_100;
      return Math.max(MANAGER_MINIMUM, first + rest);
    }
    case 'strata': {
      const total = usage.complexes.reduce((sum, lots) => sum + strataComplexPrice(lots), 0);
      return total || STRATA_SMALL_FLAT;
    }
    case 'lender':
      return Math.max(LENDER_MINIMUM, usage.activeLoans * LENDER_PER_LOAN);
  }
}

/** What one payment costs: a month, or a year at ten months. */
export function billedAmount(plan: PlanId, usage: Usage, billing: Billing): number {
  const month = monthlyPrice(plan, usage);
  return billing === 'yearly' ? month * YEARLY_MONTHS_CHARGED : month;
}

/** People that count toward the Free limit: tenants, owners and active loans. */
export const peopleCount = (usage: Usage): number => usage.tenants + usage.activeLoans;

export interface Allowance {
  /** Null means no limit. */
  people: number | null;
  units: number | null;
}

/**
 * What a plan allows. `capOverride` lets an account that was already over the Free
 * limit when prices started keep what it had.
 */
export function allowance(plan: PlanId, capOverride?: number | null): Allowance {
  if (plan === 'free') return { people: Math.max(FREE_PEOPLE, capOverride ?? 0), units: null };
  if (plan === 'landlord') return { people: null, units: Math.max(LANDLORD_UNITS, capOverride ?? 0) };
  return { people: null, units: null };
}

export type AddKind = 'person' | 'unit';

/** Can this account add one more tenant, loan or unit on its plan? */
export function canAdd(kind: AddKind, plan: PlanId, usage: Usage, capOverride?: number | null): boolean {
  const limit = allowance(plan, capOverride);
  if (kind === 'person') return limit.people === null || peopleCount(usage) < limit.people;
  return limit.units === null || usage.units + usage.lots < limit.units;
}

/** The cheapest paid plan that fits what the account holds today. */
export function suggestPlan(usage: Usage): PlanId {
  if (usage.lots > 0 && usage.lots >= usage.units) return 'strata';
  if (usage.activeLoans > usage.tenants && usage.activeLoans > FREE_PEOPLE) return 'lender';
  if (usage.units > LANDLORD_UNITS) return 'manager';
  if (peopleCount(usage) > FREE_PEOPLE || usage.units > FREE_PEOPLE) return 'landlord';
  return 'free';
}

/** Plain sentence for why an add was blocked. */
export function limitMessage(kind: AddKind, plan: PlanId): string {
  if (plan === 'free' && kind === 'person') {
    return `The Free plan holds up to ${FREE_PEOPLE} tenants or loans. Move to a paid plan to add more.`;
  }
  if (plan === 'landlord' && kind === 'unit') {
    return `The Landlord plan holds up to ${LANDLORD_UNITS} units. Move to the Manager plan to add more.`;
  }
  return 'Your plan is at its limit. Change plan to add more.';
}
