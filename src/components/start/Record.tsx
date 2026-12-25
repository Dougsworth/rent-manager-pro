import { KIND_NAMES, type Draft } from '@/lib/collect/types';
import type { QuestionId } from '@/lib/collect/plan';
import { owedBy, sayMoney, totalOwed } from '@/lib/collect/plan';
import { sayDate } from '@/lib/collect/dates';

export type AskId = QuestionId | 'kind';

/** What we have understood so far, one line each. Every line can be changed. */
export function Record({ draft: d, today, onChange, asking }: { draft: Draft; today: string; onChange: (id: AskId) => void; asking?: AskId }) {
  const group = d.people.length > 1 || (d.count ?? 0) > 1;
  const rows: [AskId, string, string][] = [
    ['kind', 'Type', `${KIND_NAMES[d.kind]}${d.repeat === 'monthly' ? ', every month' : d.repeat === 'weekly' ? ', every week' : ''}`],
    group
      ? ['list', 'From', d.people.length ? `${d.people.length}${d.count && d.count > d.people.length ? ` of ${d.count}` : ''} people` : `${d.count} people, names to come`]
      : ['who', 'From', d.people[0]?.name ?? ''],
    d.kind === 'item' ? ['amount', 'What', d.item] : ['amount', group ? 'Each owes' : 'Amount', d.amount ? sayMoney(d.amount, d.currency) : group && d.people.length && totalOwed(d) ? 'Different for each' : ''],
    ...(group ? [] : [['contact', 'Reach them at', d.people[0]?.contact ?? ''] as [AskId, string, string]]),
    ['due', d.repeat === 'none' ? 'Due' : 'Next due', d.due ? sayDate(d.due, today) : d.noDate ? 'No date was set' : ''],
    ...(d.kind === 'item' ? [] : [['reason', 'For', d.reason] as [AskId, string, string]]),
  ];

  return (
    <dl>
      {rows.map(([id, label, value]) => (
        <div key={id} className="grid grid-cols-[104px_minmax(0,1fr)_auto] items-baseline gap-3 border-t border-rule py-2.5">
          <dt className="text-[13.5px] text-quiet">{label}</dt>
          <dd className={value ? 'min-w-0 break-words text-base font-medium' : 'text-[15px] text-quiet'}>
            {value || (asking === id ? 'Asking now' : 'Not yet')}
          </dd>
          {value && asking !== id ? (
            <button type="button" onClick={() => onChange(id)} aria-label={`Change ${label.toLowerCase()}`} className="-my-2 cursor-pointer py-2 text-[13.5px] font-medium text-shell underline underline-offset-2">Change</button>
          ) : <span />}
        </div>
      ))}
      {group && d.people.length > 0 && (
        <div className="border-t border-rule pt-2">
          <ul className="max-h-56 overflow-y-auto" aria-label="People on this list">
            {d.people.map((p, i) => (
              <li key={i} className="flex justify-between gap-4 py-1 text-[15px]">
                <span className="min-w-0 truncate">{p.name}</span>
                <span className="num text-quiet">{owedBy(d, p) ? sayMoney(owedBy(d, p), d.currency) : ''}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </dl>
  );
}
