import type { Currency, Draft, Kind, Person, Repeat } from './types';
import { addDays, fromIso, toIso } from './dates';

/**
 * Reads a sentence such as "John owes me 20k for the car, due Friday" and fills in as
 * much as it can. Plain rules, no network and no cost per use. Anything it is not sure
 * of is left empty, so the next screen asks instead of guessing.
 */

const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/;
const PHONE = /\+?\(?\d[\d\s().-]{5,}\d/g;
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const MONTH = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const WORDS: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, twenty: 20, thirty: 30, forty: 40, fifty: 50 };
const NUM = '(\\d+|' + Object.keys(WORDS).join('|') + ')';
const toNum = (s: string) => WORDS[s.toLowerCase()] ?? Number(s);

const GROUP = '(?:people|persons|tenants?|apartments?|units?|flats?|rooms?|lots?|owners?|clients?|customers?|students?|members?|borrowers?|parents|friends|vendors?|houses?|studios?|players?)';

export const isEmail = (s: string): boolean => new RegExp(`^${EMAIL.source}$`).test(s.trim());
/** Seven digits or more: a local number, with or without the area code. */
export const isPhone = (s: string): boolean => {
  const digits = s.replace(/\D/g, '');
  return /^[+\d\s().-]+$/.test(s.trim()) && digits.length >= 7 && digits.length <= 15;
};

function findContact(text: string): string {
  const email = text.match(EMAIL);
  if (email) return email[0];
  for (const m of text.match(PHONE) ?? []) if (isPhone(m) && !/^\d{4}-\d{2}-\d{2}$/.test(m.trim())) return m.trim();
  return '';
}

const without = (text: string, part: string) => (part ? text.replace(part, ' ') : text);

/** Reads one amount. Counts ("40 apartments") and dates ("the 15th") are not amounts. */
export function readAmount(text: string): { amount: number; currency: Currency; raw: string } | null {
  const re = /(us\$|usd\s?|j\$|jmd\s?|ja\$|\$)?\s?(\d[\d,]*(?:\.\d+)?)\s?(k|m|grand|thousand|million|mil)?(?![\w])\s?(usd|us dollars|jmd)?/gi;
  let best: { amount: number; currency: Currency; raw: string; score: number } | null = null;
  for (const m of text.matchAll(re)) {
    const before = text.slice(0, m.index);
    const after = text.slice(m.index + m[0].length);
    if (!m[1] && !m[3]) {
      if (new RegExp(`^\\s*(?:\\w+\\s)?${GROUP}\\b`, 'i').test(after)) continue;
      if (/^\s*(?:days?|weeks?|months?|years?|%|percent)\b/i.test(after)) continue;
      if (new RegExp(`(?:${MONTH}|unit|lot|apt|apartment|room|flat|tenant)\\s*#?$`, 'i').test(before.trimEnd())) continue;
      if (new RegExp(`^\\s*${MONTH}\\b`, 'i').test(after)) continue;
    }
    const base = Number(m[2].replace(/,/g, ''));
    if (!Number.isFinite(base) || base <= 0) continue;
    const unit = (m[3] ?? '').toLowerCase();
    const amount = base * (unit === 'k' || unit === 'grand' || unit === 'thousand' ? 1000 : unit ? 1000000 : 1);
    const currency: Currency = /us/i.test(m[1] ?? '') || /us/i.test(m[4] ?? '') ? 'USD' : 'JMD';
    const score = (m[1] ? 2 : 0) + (m[3] ? 1 : 0);
    if (!best || score > best.score) best = { amount, currency, raw: m[0], score };
  }
  return best && { amount: best.amount, currency: best.currency, raw: best.raw };
}

function readKind(t: string): Kind {
  if (/\b(strata|maintenance fees?|gated community|complex|lots)\b/.test(t)) return 'strata';
  if (/\b(rent|rents|rental|tenants?|apartments?|flats?|landlord|lease|units?|boarders?)\b/.test(t)) return 'rent';
  if (/\b(pardner|pardna|partner hand|dues|membership|school fees?|class(?:es)?|tuition|contributions?|club|team|tickets?|students?|members)\b/.test(t)) return 'dues';
  if (/\b(lent|lend|loan|loans|loaned|borrow|borrowed|borrowers?)\b/.test(t)) return 'loan';
  if (/\b(invoices?|job|client|clients|customers?|work|website|project|services?|catering|repairs?|deposit)\b/.test(t)) return 'job';
  return 'debt';
}

function readRepeat(t: string, kind: Kind, count: number | null): Repeat {
  if (/\b(weekly|every week|each week|a week|per week)\b/.test(t)) return 'weekly';
  if (/\b(monthly|every month|each month|a month|per month)\b/.test(t)) return 'monthly';
  // A whole building or complex is always a monthly job.
  if ((kind === 'rent' || kind === 'strata') && (count ?? 0) > 1) return 'monthly';
  return 'none';
}

/** Reads a date, looking back when they say it is late and forward when they do not. */
export function readDue(text: string, today: string): string | null {
  const t = text.toLowerCase();
  const now = fromIso(today);
  const past = /\b(since|was due|were due|overdue|late|last|ago|from|should have)\b/.test(t);

  const iso = t.match(/\b(\d{4}-\d{2}-\d{2})\b/);
  if (iso) return iso[1];

  const span = t.match(new RegExp(`\\b${NUM}\\s+(day|week|month)s?\\s+(late|overdue|ago|behind)`));
  if (span) {
    const n = toNum(span[1]);
    if (span[2] !== 'month') return addDays(today, -n * (span[2] === 'week' ? 7 : 1));
    return toIso(new Date(now.getFullYear(), now.getMonth() - n, now.getDate(), 12));
  }

  const named = t.match(new RegExp(`\\b${MONTH}\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b`)) ;
  const flipped = t.match(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MONTH}\\b`));
  const pair = named ? [named[1], named[2]] : flipped ? [flipped[2], flipped[1]] : null;
  if (pair && Number(pair[1]) >= 1 && Number(pair[1]) <= 31) {
    const month = MONTHS.findIndex((m) => m.startsWith(pair[0].slice(0, 3)));
    let d = new Date(now.getFullYear(), month, Number(pair[1]), 12);
    if (past && toIso(d) > today) d = new Date(now.getFullYear() - 1, month, Number(pair[1]), 12);
    else if (!past && toIso(d) < addDays(today, -200)) d = new Date(now.getFullYear() + 1, month, Number(pair[1]), 12);
    return toIso(d);
  }

  const since = t.match(new RegExp(`\\bsince\\s+${MONTH}\\b`));
  if (since) {
    const month = MONTHS.findIndex((m) => m.startsWith(since[1].slice(0, 3)));
    return toIso(new Date(now.getFullYear() - (month > now.getMonth() ? 1 : 0), month, 1, 12));
  }

  if (/\blast month\b/.test(t)) return toIso(new Date(now.getFullYear(), now.getMonth() - 1, 1, 12));
  if (/\blast week\b/.test(t)) return addDays(today, -7);
  if (/\byesterday\b/.test(t)) return addDays(today, -1);
  if (/\btoday\b/.test(t)) return today;
  if (/\btomorrow\b/.test(t)) return addDays(today, 1);
  if (/\bnext week\b/.test(t)) return addDays(today, 7);
  if (/\b(?:end of (?:the )?month|month end)\b/.test(t)) return toIso(new Date(now.getFullYear(), now.getMonth() + 1, 0, 12));
  if (/\bnext month\b/.test(t)) return toIso(new Date(now.getFullYear(), now.getMonth() + 1, 1, 12));

  const weekday = DAYS.findIndex((d) => new RegExp(`\\b${d}s?\\b`).test(t));
  if (weekday >= 0) {
    const ahead = (weekday - now.getDay() + 7) % 7;
    return past ? addDays(today, ahead === 0 ? -7 : ahead - 7) : addDays(today, ahead || 7);
  }

  const nth = t.match(/\bthe\s+(\d{1,2})(?:st|nd|rd|th)\b/);
  if (nth && Number(nth[1]) <= 28) {
    const day = Number(nth[1]);
    const thisMonth = new Date(now.getFullYear(), now.getMonth(), day, 12);
    if (past) return toIso(toIso(thisMonth) <= today ? thisMonth : new Date(now.getFullYear(), now.getMonth() - 1, day, 12));
    return toIso(toIso(thisMonth) >= today ? thisMonth : new Date(now.getFullYear(), now.getMonth() + 1, day, 12));
  }
  return null;
}

const NOT_A_NAME = /^(i|he|she|they|we|it|who|someone|somebody|everyone|people|this|that|there|what|money|client|customer|tenant|friend|guy|man|woman|lady|boss|cousin|brother|sister|tenants|clients|customers|friends|members|students|borrowers|owners|some|all|each|of|them)$/i;
const ROLE = /^(?:my|a|an|the|one of my|our)\s+(?:(?:old|former|ex|best|good)\s+)?(?:(?:tenant|friend|client|customer|cousin|brother|sister|neighbour|neighbor|co ?worker|colleague|borrower|boss|uncle|aunt|aunty|bredren|bredda)\b\s*)?(?:named|called)?\s*/i;

function tidyName(raw: string): string {
  const s = raw.replace(ROLE, '').replace(/[.,;:!?"]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!s || s.length > 40 || s.split(' ').length > 4 || NOT_A_NAME.test(s) || /^\d/.test(s)) return '';
  if (s.split(' ').some((w) => /^(i|am|we|owes?|owed|me|my|for|is|has|and|people|named|called)$/i.test(w))) return '';
  return s.split(' ').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
}

const splitNames = (s: string): string[] => s.split(/\s*(?:,|&|\band\b)\s*/i).map(tidyName).filter(Boolean);

const VERB = "(?:still\\s+)?(?:owes?|owed|hasn'?t paid|haven'?t paid|has not paid|have not paid|didn'?t pay|did not pay|never paid|won'?t pay|borrowed|is behind|are behind|is late|are late|has my|have my|still has|got my|took my|needs? to pay|has to pay|should pay|must pay)";

function readNames(text: string): string[] {
  const subject = text.match(new RegExp(`^\\s*(.{1,80}?)\\s+${VERB}\\b`, 'i'));
  if (subject) {
    const names = splitNames(subject[1].replace(/^(?:please\s+)?(?:so|ok|okay|hi|hey|help)[,\s]+/i, ''));
    if (names.length) return names;
  }
  const lent = text.match(/\b(?:lent|loaned|gave)\s+([A-Za-z][\w'’-]*(?:\s+[A-Z][\w'’-]*){0,2})/);
  if (lent) { const n = splitNames(lent[1]); if (n.length) return n; }
  const from = text.match(/\b(?:from|to|with)\s+((?:[A-Z][\w'’-]*)(?:(?:\s+|\s*,\s*|\s+and\s+)[A-Z][\w'’-]*){0,5})/);
  if (from) return splitNames(from[1]).filter((n) => !MONTHS.includes(n.toLowerCase()) && !DAYS.includes(n.toLowerCase()));
  return [];
}

function readReason(text: string, kind: Kind, many: boolean): string {
  const m = text.match(/\bfor\s+(?!me\b|us\b)(.+?)(?=\s*(?:[,.;]|\bdue\b|\bsince\b|\bby\b|\bfrom\b|\bon the\b|\band (?:he|she|they)\b|\bevery\b|\beach\b|\bwhich\b|\bthat (?:was|is)\b|\d|$))/i);
  const s = (m?.[1] ?? '').replace(/^(?:a|an|the|some|my|his|her|their)\s+/i, '').trim();
  if (s && s.length <= 50 && !/^(?:(?:two|three|four|\w+)\s+)?(?:days?|weeks?|months?|years?)$/i.test(s)) return s;
  const words: Partial<Record<Kind, string>> = { rent: 'rent', strata: 'maintenance fees', loan: 'the loan' };
  if (words[kind]) return words[kind]!;
  if (many && /pardn(?:er|a)/i.test(text)) return 'pardner hand';
  return '';
}

export const emptyDraft = (text = ''): Draft => ({
  text, kind: 'debt', people: [], count: null, amount: null, currency: 'JMD', item: '', reason: '', repeat: 'none', due: null, noDate: false,
});

export function parsePrompt(input: string, today: string): Draft {
  const text = input.replace(/\s+/g, ' ').trim();
  const contact = findContact(text);
  const body = without(text, contact);
  const lower = body.toLowerCase();

  const counted = lower.match(new RegExp(`\\b${NUM}\\s+(?:\\w+\\s)?${GROUP}\\b`));
  const count = counted && !/^(a|an)$/.test(counted[1]) ? toNum(counted[1]) : null;

  let kind = readKind(lower);
  const money = readAmount(body);

  // "Marcus has my drill", "she borrowed my ladder": a thing, not money.
  const thing = body.match(/\b(?:has|have|got|took|borrowed|kept|return|returned|give me back|bring back)\s+(?:back\s+)?my\s+([a-z][\w\s'’-]{1,40}?)(?=\s*(?:[,.;]|\bsince\b|\bfor\b|\bby\b|\band\b|$))/i);
  let item = '';
  if (!money && thing && !/\b(money|cash|rent|payment|loan)\b/i.test(thing[1])) {
    kind = 'item';
    item = thing[1].trim();
  }

  const names = readNames(body);
  const people: Person[] = names.map((name, i) => ({ name, contact: i === 0 && names.length === 1 ? contact : '' }));
  const many = people.length > 1 || (count ?? 0) > 1;

  return {
    ...emptyDraft(text),
    kind,
    people,
    count: people.length ? null : count && count > 1 ? count : null,
    amount: money?.amount ?? null,
    currency: money?.currency ?? 'JMD',
    item,
    reason: kind === 'item' ? '' : readReason(body, kind, many),
    repeat: kind === 'item' ? 'none' : readRepeat(lower, kind, count),
    due: readDue(without(body, money?.raw ?? ''), today),
  };
}

/** "Marcia Reid, 876 555 0100, 15000" one per line, in any order after the name. */
export function parseList(input: string): Person[] {
  return input.split('\n').map((line): Person | null => {
    const contact = findContact(line);
    const rest = without(line, contact);
    const money = readAmount(rest);
    const name = without(rest, money?.raw ?? '').replace(/[,;\t|]+/g, ' ').replace(/\s+/g, ' ').trim();
    if (!name) return null;
    return { name, contact, ...(money ? { amount: money.amount } : {}) };
  }).filter((p): p is Person => p !== null);
}
