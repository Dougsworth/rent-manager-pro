import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';
import { sayDate } from '@/lib/collect/dates';
import { buildSteps, channelLine, firstName, headline, writeMessage, type Step } from '@/lib/collect/plan';
import type { Draft, Firmness } from '@/lib/collect/types';
import { Record, type AskId } from './Record';

const FIRMNESS: [Firmness, string, string][] = [
  ['gentle', 'Gentle', 'For family and friends. Three light messages, then it stops.'],
  ['standard', 'Standard', 'Polite and steady, over about five weeks.'],
  ['firm', 'Firm', 'For people who have already had chances. Closer together.'],
];

interface PlanViewProps {
  draft: Draft;
  today: string;
  from: string;
  onFrom: (name: string) => void;
  onChange: (id: AskId) => void;
  onStart: (steps: Step[], firmness: Firmness) => void;
}

/** Everything that will happen, before any of it does. */
export function PlanView({ draft: d, today, from, onFrom, onChange, onStart }: PlanViewProps) {
  const [firmness, setFirmness] = useState<Firmness>('standard');
  const [off, setOff] = useState<string[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const [error, setError] = useState('');

  const steps = buildSteps(d, firmness, today);
  const on = steps.filter((s) => !off.includes(s.id));
  const shown = open ?? steps[0].id;
  const one = d.people.length === 1;
  const them = one ? firstName(d.people[0]) : 'anyone';

  const start = () => {
    if (!from.trim()) {
      setError('Add your name. Every message is signed by you.');
      document.getElementById('from')?.focus();
      return;
    }
    if (on.length === 0) { setError('Turn on at least one message.'); return; }
    onStart(on, firmness);
  };

  return (
    <div>
      <h1 tabIndex={-1} id="stage-title" className="display max-w-[20ch] text-[38px] font-medium leading-[1.03] text-balance focus:outline-none sm:text-[58px]">{headline(d)}</h1>
      <p className="mt-4 max-w-[52ch] text-[17px] text-quiet">Here is the plan. Read every message first. Nothing goes out until you start it.</p>

      <div className="mt-10 grid gap-12 lg:grid-cols-[minmax(0,7fr)_minmax(0,4fr)] lg:gap-16">
        <div>
          <fieldset>
            <legend className="text-base font-semibold">How firm should this be?</legend>
            <div className="mt-2 flex gap-6 border-b border-rule">
              {FIRMNESS.map(([id, name]) => (
                <label key={id} className={cn('-mb-px flex min-h-11 cursor-pointer items-center border-b-2 text-base has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-paid', firmness === id ? 'border-shell font-semibold' : 'border-transparent text-quiet hover:text-ink')}>
                  <input type="radio" name="firmness" className="sr-only" checked={firmness === id} onChange={() => { setFirmness(id); setOff([]); setOpen(null); setError(''); }} />{name}
                </label>
              ))}
            </div>
            <p className="mt-3 text-[15px] text-quiet">{FIRMNESS.find(([id]) => id === firmness)![2]}</p>
          </fieldset>

          <ol className="mt-7" aria-label="Messages in order">
            {steps.map((s) => {
              const skipped = off.includes(s.id);
              const expanded = shown === s.id;
              return (
                <li key={s.id} className="border-t border-rule py-1 last:border-b">
                  <button
                    type="button"
                    aria-expanded={expanded}
                    aria-controls={`msg-${s.id}`}
                    onClick={() => setOpen(expanded ? '' : s.id)}
                    className="grid w-full cursor-pointer grid-cols-[92px_minmax(0,1fr)_auto] items-baseline gap-3 py-3 text-left sm:grid-cols-[124px_minmax(0,1fr)_auto]"
                  >
                    <span className={cn('num text-[15px]', skipped ? 'text-quiet line-through' : 'font-medium')}>{sayDate(s.date, today)}</span>
                    <span className="min-w-0">
                      <span className={cn('block text-base', skipped ? 'text-quiet line-through' : 'font-semibold')}>{s.name}</span>
                      <span className="block text-[14.5px] text-quiet">{skipped ? 'Left out' : s.does}{!skipped && s.asksFirst ? ' Waits for your yes.' : ''}</span>
                    </span>
                    <ChevronDown aria-hidden="true" size={18} strokeWidth={1.75} className={cn('self-center text-quiet transition-transform duration-150', expanded && 'rotate-180')} />
                  </button>
                  {expanded && (
                    <div id={`msg-${s.id}`} className="pb-5 sm:pl-[136px]">
                      {!one && <p className="mb-2 text-[13.5px] text-quiet">What {firstName(d.people[0])} will get. Everyone gets their own name and amount.</p>}
                      <p className="max-w-[56ch] whitespace-pre-line text-base leading-relaxed">{writeMessage(d, d.people[0], s, from)}</p>
                      <button type="button" onClick={() => setOff(skipped ? off.filter((x) => x !== s.id) : [...off, s.id])} className="mt-3 cursor-pointer py-1 text-[15px] font-medium text-shell underline underline-offset-2">
                        {skipped ? 'Put this one back' : 'Leave this one out'}
                      </button>
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
          {d.repeat !== 'none' && <p className="mt-3 text-[15px] text-quiet">This starts again {d.repeat === 'monthly' ? 'every month' : 'every week'}, only for people who have not paid.</p>}

          <div className="mt-8 max-w-[380px]">
            <Label htmlFor="from">Sign messages as</Label>
            <Input id="from" className="mt-1.5 h-11 text-base" autoComplete="name" placeholder="Your name or business" value={from} onChange={(e) => { onFrom(e.target.value); setError(''); }} />
          </div>
          {error && <p role="alert" className="mt-3 text-[15px] font-medium text-late">{error}</p>}
          <div className="mt-6">
            <Button size="lg" onClick={start} className="max-sm:w-full">Start collecting</Button>
            <p className="mt-3 max-w-[48ch] text-[15px] text-quiet">{channelLine(d.people)}</p>
          </div>
        </div>

        <aside className="space-y-10">
          <section aria-labelledby="rec-h">
            <h2 id="rec-h" className="mb-3 text-base font-semibold">What you told us</h2>
            <Record draft={d} today={today} onChange={onChange} />
          </section>
          <section aria-labelledby="man-h">
            <h2 id="man-h" className="mb-3 text-base font-semibold">It always stays polite</h2>
            <ul className="text-[15px]">
              {[
                `Stops the moment ${them} pays, disputes it or asks to stop.`,
                'Weekdays only, 9 to 5. Never on a public holiday.',
                'Never two messages within three days.',
                `Only ever writes to ${one ? them : 'the person who owes'}. Never family, work or anyone else.`,
              ].map((line) => <li key={line} className="border-t border-rule py-2.5">{line}</li>)}
            </ul>
          </section>
        </aside>
      </div>
    </div>
  );
}
