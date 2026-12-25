import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { isEmail, isPhone, parseList, readAmount } from '@/lib/collect/parse';
import { firstName } from '@/lib/collect/plan';
import { KIND_NAMES, type Draft, type Kind, type Repeat } from '@/lib/collect/types';
import type { AskId } from './Record';

const field =
  'w-full border-0 border-b-2 border-shell bg-transparent px-0 py-2 text-ink placeholder:text-[#7c887f] focus:border-paid focus:outline-none';
const big = cn(field, 'display text-[30px] font-medium leading-tight sm:text-[38px]');

function question(id: AskId, d: Draft): { q: string; hint: string } {
  const them = d.people[0] ? firstName(d.people[0]) : 'they';
  const group = d.people.length > 1 || (d.count ?? 0) > 1;
  switch (id) {
    case 'kind': return { q: 'What kind of thing is this?', hint: 'It changes the wording and whether it repeats.' };
    case 'who': return { q: d.kind === 'item' ? 'Who has it?' : 'Who owes you?', hint: 'A name, a business, or something like Unit 4.' };
    case 'list': return { q: 'Who is on the list?', hint: 'One person on each line: name, then phone or email. Add an amount if it differs. You can paste from a spreadsheet.' };
    case 'amount': return d.kind === 'item'
      ? { q: `What does ${them} have of yours?`, hint: 'For example: drill, suitcase, PlayStation.' }
      : { q: group ? 'How much does each person owe?' : `How much does ${them} owe you?`, hint: 'Jamaican dollars unless you type US$. 20k works.' };
    case 'contact': return { q: `How can we reach ${them}?`, hint: 'Phone number or email. It is only used for this.' };
    case 'due': return d.repeat === 'none'
      ? { q: d.kind === 'item' ? 'When should it be back?' : 'When was it due?', hint: 'Past or future. This sets how the first message is worded.' }
      : { q: 'When is the next one due?', hint: 'We work the rest out from there.' };
    case 'reason': return { q: 'What was it for?', hint: `So ${group ? 'they know' : `${them} knows`} exactly what you mean. For example: car repair, December rent.` };
  }
}

interface AskProps {
  id: AskId;
  draft: Draft;
  onAnswer: (patch: Partial<Draft>) => void;
  onSkip: () => void;
}

/** One question at a time. Give it key={id} so each question starts fresh. */
export function Ask({ id, draft: d, onAnswer, onSkip }: AskProps) {
  const { q, hint } = question(id, d);
  const input = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
  const [error, setError] = useState('');
  const [kind, setKind] = useState<Kind>(d.kind);
  const [repeat, setRepeat] = useState<Repeat>(d.repeat);
  const [value, setValue] = useState(() => {
    if (id === 'who') return d.people[0]?.name ?? '';
    if (id === 'list') return d.people.map((p) => [p.name, p.contact, p.amount].filter(Boolean).join(', ')).join('\n');
    if (id === 'amount') return d.kind === 'item' ? d.item : d.amount ? `${d.currency === 'USD' ? 'US$' : ''}${d.amount.toLocaleString('en-JM')}` : '';
    if (id === 'contact') return d.people[0]?.contact ?? '';
    if (id === 'due') return d.due ?? '';
    if (id === 'reason') return d.reason;
    return '';
  });

  useEffect(() => { input.current?.focus({ preventScroll: true }); }, []);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const v = value.trim();
    if (id === 'kind') {
      const toItem = kind === 'item' && d.kind !== 'item';
      return onAnswer({ kind, repeat: kind === 'item' ? 'none' : repeat, ...(toItem ? { amount: null } : {}), ...(kind !== 'item' ? { item: '' } : {}) });
    }
    if (id === 'who') {
      if (!v) return setError('Type a name so we know who to write to.');
      return onAnswer({ people: [{ ...(d.people[0] ?? { contact: '' }), name: v }] });
    }
    if (id === 'list') {
      const people = parseList(value);
      if (!people.length) return setError('Add at least one person: a name, then a phone number or email.');
      const bare = people.filter((p) => !isEmail(p.contact) && !isPhone(p.contact));
      if (bare.length) return setError(`Add a phone number or email for ${bare.slice(0, 3).map((p) => p.name).join(', ')}${bare.length > 3 ? ` and ${bare.length - 3} more` : ''}.`);
      return onAnswer({ people });
    }
    if (id === 'amount') {
      if (d.kind === 'item') return v ? onAnswer({ item: v.replace(/^(my|the|a|an)\s+/i, '') }) : setError('Type what it is.');
      const money = readAmount(v);
      if (!money) return setError('Type an amount, for example 20,000 or 20k.');
      return onAnswer({ amount: money.amount, currency: money.currency, people: d.people.length === 1 ? [{ name: d.people[0].name, contact: d.people[0].contact }] : d.people });
    }
    if (id === 'contact') {
      if (!isEmail(v) && !isPhone(v)) return setError('That does not look like a full phone number or email. Check it and try again.');
      return onAnswer({ people: [{ ...d.people[0], contact: v }] });
    }
    if (id === 'due') {
      if (!v) return setError('Choose a date, or say there was no date.');
      return onAnswer({ due: v, noDate: false });
    }
    if (!v) return setError('A few words is enough, or skip it.');
    onAnswer({ reason: v });
  };

  const shared = {
    ref: input, id: 'answer', value, 'aria-describedby': 'answer-hint', 'aria-invalid': !!error,
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => { setValue(e.target.value); setError(''); },
  };

  return (
    <form onSubmit={submit} noValidate>
      <label htmlFor="answer" className="display block max-w-[18ch] text-[34px] font-medium leading-[1.05] text-balance sm:text-[46px]">{q}</label>
      <p id="answer-hint" className="mt-3 max-w-[46ch] text-[15px] text-quiet">{hint}</p>

      <div className="mt-7">
        {id === 'kind' ? (
          <fieldset>
            <legend className="sr-only">{q}</legend>
            {(Object.keys(KIND_NAMES) as Kind[]).map((k) => (
              <label key={k} className="flex min-h-11 cursor-pointer items-center gap-3 border-t border-rule text-base">
                <input type="radio" name="kind" className="h-4 w-4 accent-[#0E3B30]" checked={kind === k} onChange={() => setKind(k)} />{KIND_NAMES[k]}
              </label>
            ))}
            {kind !== 'item' && (
              <div className="flex flex-wrap gap-x-6 border-y border-rule py-1">
                {([['none', 'Once'], ['weekly', 'Every week'], ['monthly', 'Every month']] as const).map(([r, label]) => (
                  <label key={r} className="flex min-h-11 cursor-pointer items-center gap-2 text-base">
                    <input type="radio" name="repeat" className="h-4 w-4 accent-[#0E3B30]" checked={repeat === r} onChange={() => setRepeat(r)} />{label}
                  </label>
                ))}
              </div>
            )}
          </fieldset>
        ) : id === 'list' ? (
          <textarea {...shared} rows={6} placeholder={'Marcia Reid, 876 555 0100\nDevon Brown, devon@example.com, 12000'} className="w-full rounded-[3px] border border-input bg-transparent px-3 py-2.5 text-base leading-relaxed text-ink placeholder:text-[#7c887f] focus:border-paid focus:outline-2 focus:outline-offset-0 focus:outline-paid" />
        ) : id === 'due' ? (
          <input {...shared} type="date" className={cn(big, 'max-w-[320px]')} />
        ) : (
          <input {...shared} type="text" autoComplete="off" inputMode={id === 'contact' ? 'email' : 'text'} className={big} />
        )}
      </div>

      {error && <p role="alert" className="mt-3 text-[15px] font-medium text-late">{error}</p>}

      <div className="mt-7 flex flex-wrap items-center gap-3">
        <Button type="submit" size="lg" className="max-sm:w-full">Next</Button>
        {id === 'due' && d.repeat === 'none' && (
          <Button type="button" variant="outline" size="lg" className="max-sm:w-full" onClick={() => onAnswer({ due: null, noDate: true })}>There was no date</Button>
        )}
        {id === 'reason' && <Button type="button" variant="outline" size="lg" className="max-sm:w-full" onClick={onSkip}>Skip this</Button>}
      </div>
    </form>
  );
}
