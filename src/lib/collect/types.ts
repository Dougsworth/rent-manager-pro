/** What someone is trying to collect, built up from one sentence and a few answers. */

export type Kind = 'debt' | 'loan' | 'rent' | 'strata' | 'dues' | 'job' | 'item';
export type Repeat = 'none' | 'weekly' | 'monthly';
export type Currency = 'JMD' | 'USD';
export type Firmness = 'gentle' | 'standard' | 'firm';

export interface Person {
  name: string;
  /** Phone number or email address. Empty until we ask. */
  contact: string;
  /** Set when this person owes a different amount from the rest. */
  amount?: number;
}

export interface Draft {
  /** The sentence as typed. */
  text: string;
  kind: Kind;
  people: Person[];
  /** How many people, when they gave a number and not names. */
  count: number | null;
  /** What each person owes. */
  amount: number | null;
  currency: Currency;
  /** The thing itself, when it is not money. */
  item: string;
  /** What the money is for, in a few words. */
  reason: string;
  repeat: Repeat;
  /** YYYY-MM-DD. For repeating amounts, the next one due. */
  due: string | null;
  /** They told us there was never a date. */
  noDate: boolean;
}

export const KIND_NAMES: Record<Kind, string> = {
  debt: 'Money owed',
  loan: 'Loan',
  rent: 'Rent',
  strata: 'Strata fees',
  dues: 'Dues or a pardner',
  job: 'Work you did',
  item: 'Something to get back',
};
