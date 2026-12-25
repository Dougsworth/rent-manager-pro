import type { Draft, Firmness, Person } from './types';
import { addDays, daysBetween, longDate, nextWorkday } from './dates';
import { isEmail } from './parse';

export const sayMoney = (amount: number, currency: Draft['currency'] = 'JMD'): string =>
  `${currency === 'USD' ? 'US$' : 'J$'}${amount.toLocaleString('en-JM', { maximumFractionDigits: 2 })}`;

export const owedBy = (d: Draft, p: Person): number => p.amount ?? d.amount ?? 0;
export const totalOwed = (d: Draft): number => d.people.reduce((s, p) => s + owedBy(d, p), 0);
export const firstName = (p: Person): string => (/^(tenant|unit|lot|apt|room|flat)\b/i.test(p.name) ? p.name : p.name.split(' ')[0]);

/* ------------------------------------------------------------- questions */

export type QuestionId = 'who' | 'list' | 'amount' | 'contact' | 'due' | 'reason';

/** What we still need, in the order a person would ask it. */
export function missing(d: Draft): QuestionId[] {
  const out: QuestionId[] = [];
  const group = d.people.length > 1 || (d.count ?? 0) > 1;
  if (d.people.length === 0) out.push(group ? 'list' : 'who');
  else if (group && d.people.some((p) => !p.contact)) out.push('list');
  const priced = d.people.length > 0 && d.people.every((p) => p.amount);
  if (d.kind === 'item' ? !d.item : !d.amount && !priced) out.push('amount');
  if (!group && !(d.people[0]?.contact)) out.push('contact');
  if (!d.due && !d.noDate) out.push('due');
  if (d.kind !== 'item' && !d.reason) out.push('reason');
  return out;
}

/* ------------------------------------------------------------- the plan */

export interface Step {
  id: string;
  name: string;
  date: string;
  /** One line on what this step does. */
  does: string;
  /** Final steps wait for a yes before they go. */
  asksFirst: boolean;
}

const LADDER: Record<Firmness, { id: string; day: number }[]> = {
  gentle: [{ id: 'note', day: 0 }, { id: 'nudge', day: 7 }, { id: 'options', day: 18 }],
  standard: [{ id: 'note', day: 0 }, { id: 'nudge', day: 5 }, { id: 'options', day: 12 }, { id: 'formal', day: 21 }, { id: 'final', day: 32 }],
  firm: [{ id: 'note', day: 0 }, { id: 'options', day: 4 }, { id: 'formal', day: 10 }, { id: 'final', day: 18 }],
};

const ABOUT: Record<string, { name: string; does: string }> = {
  headsup: { name: 'Heads up', does: 'A short note before the date, with how to pay.' },
  note: { name: 'Friendly note', does: 'What is owed, what it is for and how to pay.' },
  nudge: { name: 'Follow up', does: 'Assumes they forgot. Asks for a date.' },
  options: { name: 'Offer a way to settle', does: 'Pay it all, pay part now, or suggest dates.' },
  formal: { name: 'Formal letter', does: 'The full record in writing, with a date to settle by.' },
  final: { name: 'Final notice', does: 'Says you will decide what to do next after this date.' },
};

export function buildSteps(d: Draft, firmness: Firmness, today: string): Step[] {
  // Late or undated debts start now. Anything still to come starts at its due date.
  const upcoming = d.due !== null && d.due > today;
  const start = upcoming ? d.due! : nextWorkday(today);
  const plan = LADDER[firmness].map((s) => ({ ...s, day: upcoming ? s.day + 1 : s.day }));
  if (upcoming && daysBetween(today, d.due!) >= 4) plan.unshift({ id: 'headsup', day: -3 });

  let last = '';
  return plan.map(({ id, day }) => {
    let date = nextWorkday(addDays(start, day));
    if (date < today) date = nextWorkday(today);
    // Weekends and holidays can push steps together. Keep at least three days between them.
    if (last && daysBetween(last, date) < 3) date = nextWorkday(addDays(last, 3));
    last = date;
    return { id, ...ABOUT[id], date, asksFirst: id === 'formal' || id === 'final' };
  });
}

/* ------------------------------------------------------------- the words */

/** The message one person gets at one step. Always signed by the person who is owed. */
export function writeMessage(d: Draft, person: Person, step: Step, from: string): string {
  const hi = firstName(person);
  const sign = from.trim() || 'Your name';
  const settleBy = longDate(nextWorkday(addDays(step.date, 7)));
  const late = d.due && d.due < step.date;

  if (d.kind === 'item') {
    const it = `my ${d.item}`;
    const body: Record<string, string> = {
      headsup: `Hi ${hi}, a quick reminder that I need ${it} back by ${d.due ? longDate(d.due) : 'soon'}. Let me know what time suits you.`,
      note: `Hi ${hi}, hope you are well. Can I get ${it} back? Tell me a day that works and I can come for it.`,
      nudge: `Hi ${hi}, following up on ${it}. Which day this week can I collect it?`,
      options: `Hi ${hi}, I still need ${it}. You can drop it off, I can collect it, or if something happened to it, tell me and we can agree what it would cost to replace.`,
      formal: `Dear ${person.name},\n\nI am writing about ${it}, which is still with you. Please return it, or agree a replacement cost with me, by ${settleBy}.`,
      final: `Dear ${person.name},\n\nI have asked for ${it} several times and have not had it back. This is my last reminder. If it is not returned by ${settleBy}, I will decide what to do next.`,
    };
    return `${body[step.id]}\n\n${sign}`;
  }

  const sum = sayMoney(owedBy(d, person), d.currency);
  const what = d.reason ? ` for ${d.reason}` : '';
  const when = d.due ? (late ? `, which was due on ${longDate(d.due)}` : `, due on ${longDate(d.due)}`) : '';
  const body: Record<string, string> = {
    headsup: `Hi ${hi}, a quick reminder that ${sum}${what} is due on ${d.due ? longDate(d.due) : ''}. You can pay here: [pay link]. Thanks.`,
    note: `Hi ${hi}, hope you are well. This is a note about the ${sum}${what}${when}. You can pay or send proof here: [pay link]. If you have paid already, please ignore this.`,
    nudge: `Hi ${hi}, following up on the ${sum}${what}. It may have slipped by you. When can I expect it? You can pay or reply here: [pay link].`,
    options: `Hi ${hi}, the ${sum}${what} is still open. If paying it all at once is hard, open this link and choose: pay it now, pay part, or suggest dates that work for you. [pay link]`,
    formal: `Dear ${person.name},\n\nOur records show ${sum}${what} still owing${when}. Please pay, or agree a payment plan, by ${settleBy}. If you believe this amount is wrong, reply and say why, and I will look into it.\n\n[pay link]`,
    final: `Dear ${person.name},\n\nI have written several times about ${sum}${what} and it is still unpaid. This is my last reminder. If it is not paid, or a plan agreed, by ${settleBy}, I will decide what to do next.\n\n[pay link]`,
  };
  return `${body[step.id]}\n\n${sign}`;
}

/** Emails can go out by themselves. WhatsApp goes from the user's own number, with one tap. */
export function channelLine(people: Person[]): string {
  const emails = people.filter((p) => isEmail(p.contact)).length;
  const phones = people.filter((p) => p.contact && !isEmail(p.contact)).length;
  if (emails && !phones) return 'Sent by email for you on the day.';
  if (phones && !emails) return 'Ready on the day. You tap once to send it from your own WhatsApp.';
  if (emails && phones) return `${emails} by email for you. ${phones} ready on the day to send from your own WhatsApp.`;
  return '';
}

/** What we set up, said back in one line. */
export function headline(d: Draft): string {
  const who = d.people.length === 1 ? firstName(d.people[0]) : `${d.people.length} people`;
  if (d.kind === 'item') return `Get your ${d.item} back from ${who}`;
  const every = d.repeat === 'monthly' ? ' every month' : d.repeat === 'weekly' ? ' every week' : '';
  return `Collect ${sayMoney(totalOwed(d), d.currency)} from ${who}${every}`;
}
