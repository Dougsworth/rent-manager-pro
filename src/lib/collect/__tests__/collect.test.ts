import { describe, it, expect } from 'vitest';
import { parsePrompt, parseList, readAmount, isPhone } from '../parse';
import { buildSteps, missing, writeMessage, headline, totalOwed, channelLine } from '../plan';
import { daysBetween, holidays, isWorkday, nextWorkday } from '../dates';
import type { Firmness } from '../types';

const TODAY = '2026-12-25'; // a Friday, and a holiday
const p = (s: string) => parsePrompt(s, TODAY);
const names = (s: string) => p(s).people.map((x) => x.name);

describe('reading who', () => {
  it.each([
    ['John owes me money', ['John']],
    ['john owes me 5000', ['John']],
    ['Tenant A owes me 45,000 for rent', ['Tenant A']],
    ['My friend Marcus owes me 20k', ['Marcus']],
    ['I lent Keisha 30k last month', ['Keisha']],
    ['Collect J$50,000 from Marcia Reid', ['Marcia Reid']],
    ['John and Marcia owe me 5000 each', ['John', 'Marcia']],
    ["Devon Brown hasn't paid me for the website", ['Devon Brown']],
    ['a client called Apex Ltd still owes me US$800', ['Apex Ltd']],
  ])('%s', (s, want) => expect(names(s)).toEqual(want));

  it.each(['My tenant owes me rent', 'someone owes me money', 'I am owed 5000', 'I manage 40 apartments'])('does not invent a name for: %s', (s) =>
    expect(names(s)).toEqual([]));
});

describe('reading how much', () => {
  it.each([
    ['John owes me 20k', 20000, 'JMD'],
    ['John owes me J$1.5m', 1500000, 'JMD'],
    ['John owes me US$800 for design', 800, 'USD'],
    ['John owes me 45,000 since October', 45000, 'JMD'],
    ['Tenant 4 owes me 60000', 60000, 'JMD'],
    ['12 people owe me 5000 each every week', 5000, 'JMD'],
    ['John owes me 5000 due 15 January', 5000, 'JMD'],
  ])('%s', (s, amount, currency) => expect(p(s)).toMatchObject({ amount, currency }));

  it('does not take a count, a date or a phone number for an amount', () => {
    expect(p('I manage 40 apartments').amount).toBeNull();
    expect(p('John owes me, 3 weeks late').amount).toBeNull();
    expect(p('John owes me money, 876 555 0100').amount).toBeNull();
    expect(readAmount('due on 15 January')).toBeNull();
    expect(p('John owes me money due the 15th').amount).toBeNull();
  });
});

describe('reading what kind of thing it is', () => {
  it.each([
    ['I manage 40 apartments', 'rent', 'monthly', 40],
    ['Strata with 18 lots at 14,500 a month', 'strata', 'monthly', 18],
    ['12 people owe me 5000 each week for pardner', 'dues', 'weekly', 12],
    ['I lent Keisha 30k', 'loan', 'none', null],
    ['Apex owes me 90k for a website', 'job', 'none', null],
  ])('%s', (s, kind, repeat, count) => expect(p(s)).toMatchObject({ kind, repeat, count }));

  it('understands things as well as money', () => {
    expect(p('Marcus has my drill')).toMatchObject({ kind: 'item', item: 'drill', amount: null });
    expect(p('Keisha borrowed my ladder since October')).toMatchObject({ kind: 'item', item: 'ladder', due: '2026-10-01' });
  });

  it('keeps the reason and the contact', () => {
    expect(p('John owes me 20k for the car repair, john@example.com')).toMatchObject({ reason: 'car repair', people: [{ name: 'John', contact: 'john@example.com' }] });
    expect(p('John owes me 20k 876-555-0100').people[0].contact).toBe('876-555-0100');
    expect(p('John owes me 5000 for two weeks').reason).toBe('');
  });
});

describe('reading when', () => {
  it.each([
    ['John owes me 5k due 15 January', '2027-01-15'],
    ['John owes me 5k since October', '2026-10-01'],
    ['John owes me 5k due next Friday', '2027-01-01'],
    ['John owes me 5k, it was due on the 15th', '2026-12-15'],
    ['John owes me 5k due the 15th', '2027-01-15'],
    ['John owes me 5k, 3 weeks late', '2026-12-04'],
    ['I lent John 5k last month', '2026-11-01'],
    ['John owes me 5k due tomorrow', '2026-12-26'],
    ['John owes me 5k from December 1', '2026-12-01'],
  ])('%s', (s, due) => expect(p(s).due).toBe(due));
  it('leaves it empty when they did not say', () => expect(p('John owes me 5k').due).toBeNull());
});

describe('questions', () => {
  it('asks only for what is missing', () => {
    expect(missing(p('John owes me money'))).toEqual(['amount', 'contact', 'due', 'reason']);
    expect(missing(p('John owes me 20k for the car, due Friday, john@example.com'))).toEqual([]);
    expect(missing(p('Marcus has my drill'))).toEqual(['contact', 'due']);
  });
  it('asks a group for a list', () => {
    expect(missing(p('I manage 40 apartments'))[0]).toBe('list');
    expect(missing(p('John and Marcia owe me 5000 each'))).toContain('list');
  });
  it('reads a pasted list in a loose order', () => {
    const list = parseList('Marcia Reid, 876 555 0100, 15000\nDevon Brown 12k devon@example.com\n\nUnit 4, 876-555-0111');
    expect(list).toEqual([
      { name: 'Marcia Reid', contact: '876 555 0100', amount: 15000 },
      { name: 'Devon Brown', contact: 'devon@example.com', amount: 12000 },
      { name: 'Unit 4', contact: '876-555-0111' },
    ]);
    expect(totalOwed({ ...p('3 people owe me 5000'), people: list })).toBe(32000);
  });
  it('knows a phone number from a price', () => {
    expect(isPhone('876 555 0100')).toBe(true);
    expect(isPhone('5000')).toBe(false);
  });
});

describe('the days we message', () => {
  it('knows Jamaican holidays', () => {
    const h = holidays(2027);
    for (const d of ['2027-02-10', '2027-03-26', '2027-03-29', '2027-05-24', '2027-08-02', '2027-10-18', '2027-12-27']) expect(h.has(d), d).toBe(true);
  });
  it('waits until Monday when asked on Christmas Day', () => expect(nextWorkday(TODAY)).toBe('2026-12-28'));

  it('never lands on a day off, never bunches up, and holds the serious letters for a yes', () => {
    for (const sentence of ['John owes me 5k since October', 'John owes me 5k', 'John owes me 5k due 15 January', 'John owes me 5k due tomorrow']) {
      for (const f of ['gentle', 'standard', 'firm'] as Firmness[]) {
        for (const today of ['2026-12-25', '2027-03-24', '2027-08-04', '2027-06-09']) {
          const steps = buildSteps(parsePrompt(sentence, today), f, today);
          steps.forEach((s, i) => {
            expect(isWorkday(s.date)).toBe(true);
            expect(s.date >= today).toBe(true);
            if (i) expect(daysBetween(steps[i - 1].date, s.date)).toBeGreaterThanOrEqual(3);
            if (s.id === 'formal' || s.id === 'final') expect(s.asksFirst).toBe(true);
          });
        }
      }
    }
  });

  it('gives a heads up before a date that has not come yet, and never calls it late early', () => {
    const d = p('John owes me 5k due 15 January');
    const steps = buildSteps(d, 'standard', TODAY);
    expect(steps[0]).toMatchObject({ id: 'headsup', date: '2027-01-12' });
    expect(steps[1].date > '2027-01-15').toBe(true);
  });
});

describe('the words', () => {
  const d = { ...p('John Brown owes me 20k for the car since October'), people: [{ name: 'John Brown', contact: '876 555 0100' }] };
  const all = (['gentle', 'standard', 'firm'] as Firmness[]).flatMap((f) => buildSteps(d, f, TODAY).map((s) => writeMessage(d, d.people[0], s, 'Douglas')));

  it('states the amount, the reason and who it is from, every time', () => {
    for (const m of all) { expect(m).toContain('J$20,000'); expect(m).toContain('car'); expect(m).toMatch(/Douglas$/); }
  });
  it('never threatens, shames or uses a dash', () => {
    for (const m of all) expect(m).not.toMatch(/police|court|lawyer|sue|expose|shame|or else|warning|[–—]| - /i);
  });
  it('says it back in one line', () => {
    expect(headline(d)).toBe('Collect J$20,000 from John');
    expect(headline(p('Marcus has my drill'))).toBe('Get your drill back from Marcus');
  });
  it('says honestly how each message goes out', () => {
    expect(channelLine(d.people)).toMatch(/your own WhatsApp/);
    expect(channelLine([{ name: 'A', contact: 'a@example.com' }])).toMatch(/by email for you/);
  });
});
