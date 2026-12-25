import { useEffect, useRef, useState } from 'react';
import BrandLogo from '@/components/BrandLogo';
import { Button } from '@/components/ui/button';
import { Ask } from '@/components/start/Ask';
import { PlanView } from '@/components/start/PlanView';
import { Record, type AskId } from '@/components/start/Record';
import { cn } from '@/lib/utils';
import { parsePrompt } from '@/lib/collect/parse';
import { firstName, missing, sayMoney, totalOwed, type Step } from '@/lib/collect/plan';
import { sayDate, toIso } from '@/lib/collect/dates';
import type { Draft } from '@/lib/collect/types';

/**
 * The new front door, as a prototype. One sentence in, a plan out.
 * It keeps its list in this browser and sends nothing. The existing app is untouched.
 */

interface Saved { id: string; draft: Draft; steps: Step[]; done: boolean }
interface Memory { saved: Saved[]; from: string; text: string; draft: Draft | null; skipped: AskId[] }

const KEY = 'easycollect-start-1';
const BLANK: Memory = { saved: [], from: '', text: '', draft: null, skipped: [] };
const recall = (): Memory => {
  try { return { ...BLANK, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }; } catch { return BLANK; }
};

const wrap = 'mx-auto w-full max-w-[1180px] px-5 sm:px-8 lg:px-11';
const EXAMPLES = [
  'John owes me 20k for the car repair, due Friday',
  'I manage 12 apartments and rent is due the 1st',
  '8 people owe me 5,000 a week for a pardner',
  'Marcus has my drill since October',
];

/** The part of the sentence we have already understood, shown while you type. */
function heard(d: Draft, today: string): string[] {
  const out: string[] = [];
  if (d.people.length) out.push(d.people.map((p) => p.name).join(' and '));
  else if (d.count) out.push(`${d.count} people`);
  if (d.item) out.push(`Your ${d.item}`);
  if (d.amount) out.push(`${sayMoney(d.amount, d.currency)}${d.people.length > 1 || d.count ? ' each' : ''}`);
  if (d.repeat !== 'none') out.push(d.repeat === 'monthly' ? 'Every month' : 'Every week');
  if (d.reason) out.push(`For ${d.reason}`);
  if (d.due) out.push(`${d.due < today ? 'Late since' : 'Due'} ${sayDate(d.due, today)}`);
  return out;
}

export default function Start() {
  const today = toIso(new Date());
  const [mem, setMem] = useState<Memory>(recall);
  const [editing, setEditing] = useState<AskId | null>(null);
  const [justStarted, setJustStarted] = useState<string | null>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const { saved, from, text, draft, skipped } = mem;
  const update = (patch: Partial<Memory>) => setMem((m) => ({ ...m, ...patch }));

  useEffect(() => { try { localStorage.setItem(KEY, JSON.stringify(mem)); } catch { /* private mode: carry on without saving */ } }, [mem]);

  // The big text field grows with the sentence.
  useEffect(() => {
    const t = box.current;
    if (t) { t.style.height = 'auto'; t.style.height = `${t.scrollHeight}px`; }
  }, [text, draft]);

  const asking: AskId | null = draft ? editing ?? missing(draft).find((q) => !skipped.includes(q)) ?? null : null;
  const stage = !draft ? 'ask' : asking ? 'question' : 'plan';
  useEffect(() => {
    window.scrollTo(0, 0);
    if (stage === 'plan') document.getElementById('stage-title')?.focus({ preventScroll: true });
  }, [stage]);

  const begin = (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) { box.current?.focus(); return; }
    setJustStarted(null);
    update({ draft: parsePrompt(text, today), skipped: [] });
  };
  const leave = () => { setEditing(null); update({ draft: null, skipped: [] }); };

  if (!draft) {
    const live = text.trim() ? heard(parsePrompt(text, today), today) : [];
    const open = saved.filter((s) => !s.done);
    const totals = (['JMD', 'USD'] as const).map((c) => [c, open.filter((s) => s.draft.currency === c).reduce((n, s) => n + totalOwed(s.draft), 0)] as const).filter(([, n]) => n > 0);
    const fresh = saved.find((s) => s.id === justStarted);
    return (
      <div className="flex min-h-screen flex-col bg-ground text-ink">
        <div className={cn('flex flex-col bg-shell text-white [&_:focus-visible]:outline-shell-ink', saved.length ? 'pb-14' : 'flex-1')}>
          <header className={cn(wrap, 'flex h-16 items-center text-[22px]')}><BrandLogo /></header>
          <main className={cn(wrap, 'flex-1 pt-10 sm:pt-20')}>
            <form onSubmit={begin}>
              <label htmlFor="prompt" className="block text-[17px] text-shell-ink">Tell us who owes you</label>
              <textarea
                ref={box} id="prompt" rows={1} value={text} maxLength={400}
                onChange={(e) => update({ text: e.target.value })}
                onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) begin(e); }}
                placeholder="John owes me money"
                aria-describedby="heard"
                className="display mt-3 block w-full resize-none overflow-hidden border-0 border-b-2 border-shell-ink bg-transparent px-0 pb-3 text-[38px] font-medium leading-[1.08] text-white placeholder:text-[#8fb3a3] focus:border-white focus:outline-none sm:text-[64px]"
              />
              <p id="heard" aria-live="polite" className="mt-4 min-h-[48px] text-[17px] leading-snug text-shell-ink sm:min-h-[26px]">
                {live.length ? `${live.join('. ')}.` : 'Rent, a loan, a job you did, a pardner, or something you lent.'}
              </p>
              <button type="submit" className="mt-6 inline-flex h-12 cursor-pointer items-center justify-center rounded-[3px] bg-white px-5 text-base font-semibold text-shell transition-opacity duration-100 hover:opacity-90 max-sm:w-full">Set it up</button>
            </form>
            {!saved.length && (
              <section aria-labelledby="ex-h" className="mt-14 max-w-[640px] pb-14">
                <h2 id="ex-h" className="text-[15px] text-shell-ink">Or start from one of these</h2>
                <ul className="mt-2">
                  {EXAMPLES.map((ex) => (
                    <li key={ex} className="border-t border-white/20">
                      <button type="button" onClick={() => { update({ text: ex }); box.current?.focus(); }} className="min-h-12 w-full cursor-pointer py-3 text-left text-[17px] hover:underline">{ex}</button>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </main>
        </div>

        {saved.length > 0 && (
          <section aria-labelledby="owed-h" className={cn(wrap, 'flex-1 py-10')}>
            {fresh && (
              <p role="status" className="mb-8 max-w-[56ch] text-[17px]">
                <span className="font-semibold">That is set up.</span> The first message is planned for {sayDate(fresh.steps[0].date, today)}. In this prototype it will not really send.
              </p>
            )}
            <h2 id="owed-h" className="text-[15px] text-quiet">You are owed</h2>
            <p className="display num mt-1 text-[42px] font-bold leading-none sm:text-[68px]">{totals.length ? totals.map(([c, n]) => sayMoney(n, c)).join(' and ') : open.length ? `${open.length} to get back` : 'Nothing'}</p>
            <ul className="mt-8 border-b border-rule">
              {saved.map((s) => {
                const d = s.draft;
                const who = d.people.length === 1 ? d.people[0].name : `${d.people.length} people`;
                return (
                  <li key={s.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-5 gap-y-1 border-t border-rule py-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto_auto]">
                    <div className="min-w-0">
                      <p className={cn('truncate text-base', s.done ? 'text-quiet' : 'font-semibold')}>{who}</p>
                      <p className="truncate text-[14.5px] text-quiet">{d.item ? `Your ${d.item}` : d.reason || 'Money owed'}</p>
                    </div>
                    <p className="num text-right text-base font-semibold sm:order-3">{d.kind === 'item' ? '' : sayMoney(totalOwed(d), d.currency)}</p>
                    <p className="text-[14.5px] text-quiet sm:order-2">{s.done ? (d.kind === 'item' ? 'Returned. Messages stopped.' : 'Paid. Messages stopped.') : `${s.steps[0].name}, ${sayDate(s.steps[0].date, today)}`}</p>
                    <div className="flex justify-end gap-1 sm:order-4">
                      <Button variant="ghost" size="sm" aria-label={`${s.done ? 'Undo' : 'Mark done'} for ${who}`} onClick={() => update({ saved: saved.map((x) => (x.id === s.id ? { ...x, done: !x.done } : x)) })}>
                        {s.done ? 'Undo' : d.kind === 'item' ? 'Got it back' : 'Mark paid'}
                      </Button>
                      {s.done && <Button variant="ghost" size="sm" aria-label={`Remove ${who}`} onClick={() => update({ saved: saved.filter((x) => x.id !== s.id) })}>Remove</Button>}
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        )}
        <footer className={cn(saved.length ? 'text-quiet' : 'bg-shell text-shell-ink')}>
          <p className={cn(wrap, 'py-5 text-[13.5px]')}>Prototype. Nothing is sent, and your list stays on this device.</p>
        </footer>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-ground text-ink">
      <header className="bg-shell text-white [&_:focus-visible]:outline-shell-ink">
        <div className={cn(wrap, 'flex h-16 items-center justify-between')}>
          <span className="text-[22px]"><BrandLogo /></span>
          <button type="button" onClick={leave} className="min-h-11 cursor-pointer text-[15px] font-medium hover:underline">Start over</button>
        </div>
      </header>
      <main className={cn(wrap, 'flex-1 py-10 sm:py-16')}>
        {asking ? (
          <div className="grid gap-14 lg:grid-cols-[minmax(0,7fr)_minmax(0,4fr)] lg:gap-16">
            <Ask
              key={asking} id={asking} draft={draft}
              onAnswer={(patch) => { setEditing(null); update({ draft: { ...draft, ...patch } }); }}
              onSkip={() => { setEditing(null); update({ skipped: [...skipped, asking], ...(asking === 'reason' ? { draft: { ...draft, reason: '' } } : {}) }); }}
            />
            <aside aria-labelledby="rec-h">
              <h2 id="rec-h" className="mb-3 text-base font-semibold">What we have so far</h2>
              <Record draft={draft} today={today} asking={asking} onChange={setEditing} />
            </aside>
          </div>
        ) : (
          <PlanView
            draft={draft} today={today} from={from}
            onFrom={(name) => update({ from: name })}
            onChange={setEditing}
            onStart={(steps) => {
              const id = `${Date.now()}`;
              setJustStarted(id);
              update({ saved: [{ id, draft, steps, done: false }, ...saved], draft: null, skipped: [], text: '' });
            }}
          />
        )}
      </main>
      <footer className="text-quiet"><p className={cn(wrap, 'py-5 text-[13.5px]')}>Prototype. {draft.people[0] ? `Nothing is sent to ${draft.people.length === 1 ? firstName(draft.people[0]) : 'anyone'}.` : 'Nothing is sent.'}</p></footer>
    </div>
  );
}
