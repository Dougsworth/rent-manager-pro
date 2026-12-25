import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { usePlan } from '@/hooks/usePlan';
import { createProperty, createUnit } from '@/services/properties';
import { getComplexes, getLotStatement, raiseLevy, type Complex } from '@/services/strata';
import { isoDate } from '@/services/collections';
import { createPropertySchema, createUnitSchema } from '@/schemas';
import { levyLines, type LevyMode, type LotRow } from '@/lib/strata';
import { downloadStatementPdf } from '@/utils/generateStatementPdf';
import { formatMoney } from '@/lib/money';
import { formatDate } from '@/utils/formatDate';
import { PageHeader } from '@/components/PageHeader';
import { EmptyState } from '@/components/EmptyState';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { StatCard } from '@/components/ui/stat-card';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { useToast } from '@/components/ui/toast';
import { cn } from '@/lib/utils';

const inTwoWeeks = () => {
  const d = new Date();
  d.setDate(d.getDate() + 14);
  return isoDate(d);
};

/** What a lot's row says about where it stands. Words first, never colour alone. */
function standing(lot: LotRow): { words: string; late: boolean } {
  if (!lot.ownerId) return { words: 'No owner on file', late: false };
  if (lot.owed > 0) {
    const n = lot.chargesBehind;
    return { words: `${n} ${n === 1 ? 'charge' : 'charges'} behind${lot.oldestDue ? `, since ${formatDate(lot.oldestDue)}` : ''}`, late: true };
  }
  if (lot.notYetDue > 0) return { words: `${formatMoney(lot.notYetDue)} billed, not due yet`, late: false };
  return { words: 'Paid up', late: false };
}

export default function Strata() {
  const { user, profile } = useAuth();
  const { toast } = useToast();
  const plan = usePlan();

  const [complexes, setComplexes] = useState<Complex[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);

  // Add a complex
  const [showAdd, setShowAdd] = useState(false);
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState('');

  // Add a lot
  const [lotFor, setLotFor] = useState<string | null>(null);
  const [lotName, setLotName] = useState('');
  const [lotFee, setLotFee] = useState('');
  const [addingLot, setAddingLot] = useState(false);
  const [lotError, setLotError] = useState('');

  // Raise a levy
  const [levyFor, setLevyFor] = useState<Complex | null>(null);
  const [levyWhat, setLevyWhat] = useState('');
  const [levyMode, setLevyMode] = useState<LevyMode>('same');
  const [levyAmount, setLevyAmount] = useState('');
  const [levyDue, setLevyDue] = useState(inTwoWeeks);
  const [raising, setRaising] = useState(false);
  const [levyError, setLevyError] = useState('');

  const [statementFor, setStatementFor] = useState<string | null>(null);

  const load = async () => {
    if (!user) return;
    try {
      setComplexes(await getComplexes(user.id));
      setLoadError(false);
    } catch (err) {
      console.error('Failed to load strata complexes:', err);
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [user]);

  const preview = useMemo(
    () => (levyFor ? levyLines(levyFor.lots, levyMode, Number(levyAmount) || 0) : []),
    [levyFor, levyMode, levyAmount],
  );
  const previewTotal = preview.reduce((s, l) => s + l.amount, 0);

  const addComplex = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setAddError('');
    const result = createPropertySchema.safeParse({ name, address });
    if (!result.success) { setAddError(result.error.issues[0].message); return; }
    setAdding(true);
    try {
      await createProperty(user.id, name.trim(), address.trim(), 'strata');
      setName(''); setAddress(''); setShowAdd(false);
      toast('Complex added. Add its lots next.', 'success');
      await load();
    } catch {
      setAddError('That complex was not added. Check your connection and try again.');
    } finally {
      setAdding(false);
    }
  };

  const addLot = async (e: React.FormEvent, complexId: string) => {
    e.preventDefault();
    setLotError('');
    const result = createUnitSchema.safeParse({ name: lotName, rentAmount: lotFee });
    if (!result.success) { setLotError(result.error.issues[0].message); return; }
    const overLimit = plan.blocked('unit');
    if (overLimit) { setLotError(`${overLimit} Open Settings, then Plan.`); return; }
    setAddingLot(true);
    try {
      await createUnit(complexId, lotName.trim(), parseInt(lotFee));
      setLotName(''); setLotFee('');
      toast('Lot added.', 'success');
      plan.refresh();
      await load();
    } catch {
      setLotError('That lot was not added. Check your connection and try again.');
    } finally {
      setAddingLot(false);
    }
  };

  const openLevy = (c: Complex) => {
    setLevyFor(c); setLevyWhat(''); setLevyMode('same'); setLevyAmount(''); setLevyDue(inTwoWeeks()); setLevyError('');
  };

  const submitLevy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !levyFor) return;
    setLevyError('');
    if (!levyWhat.trim()) { setLevyError('Say what the levy is for. Owners see this on their bill.'); return; }
    if (preview.length === 0) { setLevyError('Enter an amount above zero. Lots need an owner before they can be billed.'); return; }
    if (!levyDue) { setLevyError('Choose a due date.'); return; }
    setRaising(true);
    try {
      const done = await raiseLevy(user.id, levyFor, { description: levyWhat.trim(), mode: levyMode, amount: Number(levyAmount), dueDate: levyDue });
      if (done.failed > 0 && done.created === 0) {
        setLevyError('The levy was not raised. Check your connection and try again.');
        return;
      }
      toast(
        done.failed > 0
          ? `Billed ${done.created} lots. ${done.failed} did not go through, so check the list and bill those again.`
          : `Billed ${done.created} ${done.created === 1 ? 'lot' : 'lots'}, ${formatMoney(done.total)} in total.`,
        done.failed > 0 ? 'error' : 'success',
      );
      setLevyFor(null);
      await load();
    } catch {
      setLevyError('The levy was not raised. Check your connection and try again.');
    } finally {
      setRaising(false);
    }
  };

  const copyPayLink = async (lot: LotRow) => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/pay/${lot.payToken}`);
      toast(`Pay link for ${lot.lot} copied.`, 'success');
    } catch {
      toast('The link was not copied. Open the owner’s page and copy it from there.', 'error');
    }
  };

  const statement = async (c: Complex, lot: LotRow) => {
    if (!lot.ownerId) return;
    setStatementFor(lot.unitId);
    try {
      const now = new Date();
      const from = isoDate(new Date(now.getFullYear(), now.getMonth() - 11, 1));
      const to = isoDate(now);
      const s = await getLotStatement(lot.ownerId, from, to);
      downloadStatementPdf({
        complex: c.name,
        address: c.address,
        lot: lot.lot,
        owner: lot.ownerName,
        from,
        to,
        ...s,
        issuer: profile?.company_name || `${profile?.first_name ?? ''} ${profile?.last_name ?? ''}`.trim(),
        bank: {
          name: profile?.bank_name,
          accountName: profile?.bank_account_name,
          accountNumber: profile?.bank_account_number,
          branch: profile?.bank_branch,
        },
      });
    } catch {
      toast('That statement was not made. Check your connection and try again.', 'error');
    } finally {
      setStatementFor(null);
    }
  };

  if (loading) {
    return (
      <div>
        <PageHeader title="Strata" />
        <div className="space-y-3">
          <Skeleton className="h-8 w-64" />
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
        </div>
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title="Strata"
        description="Maintenance fees and levies for each complex, lot by lot."
        action={<Button onClick={() => { setAddError(''); setShowAdd(true); }} className="max-sm:h-12 max-sm:w-full">Add complex</Button>}
      />

      {loadError ? (
        <EmptyState
          message="Your complexes did not load"
          description="Check your connection and try again. Nothing has been changed."
          action={<Button variant="outline" onClick={() => { setLoading(true); load(); }}>Try again</Button>}
        />
      ) : complexes.length === 0 ? (
        <EmptyState
          message="No strata complex yet"
          description="Add a complex, then its lots and each lot’s monthly maintenance fee. You will see who is behind and can bill every lot in one step."
          action={<Button onClick={() => setShowAdd(true)}>Add complex</Button>}
        />
      ) : (
        complexes.map((c) => (
          <section key={c.id} aria-labelledby={`cx-${c.id}`} className="mb-12">
            <div className="flex flex-col gap-3 border-t-2 border-ink pt-4 sm:flex-row sm:items-start sm:justify-between">
              <div className="min-w-0">
                <h2 id={`cx-${c.id}`} className="text-xl font-semibold">{c.name}</h2>
                {c.address && <p className="text-[13.5px] text-quiet">{c.address}</p>}
              </div>
              <div className="flex gap-2">
                <Button onClick={() => openLevy(c)} disabled={c.lots.every((l) => !l.ownerId)} className="max-sm:h-12 max-sm:flex-1">Raise a levy</Button>
                <Button variant="outline" onClick={() => { setLotFor(lotFor === c.id ? null : c.id); setLotError(''); }} className="max-sm:h-12 max-sm:flex-1">Add lot</Button>
              </div>
            </div>

            <div className="mt-5 grid grid-cols-2 items-end gap-x-6 gap-y-4 sm:grid-cols-4">
              <div className="col-span-2 sm:col-span-1">
                <p className="text-[13.5px] text-quiet">Behind on fees</p>
                <p className={cn('display num text-[42px] font-bold leading-none', c.owed > 0 ? 'text-late' : 'text-ink')}>{formatMoney(c.owed)}</p>
              </div>
              <StatCard label="Lots behind" value={`${c.lotsBehind} of ${c.lots.length}`} />
              <StatCard label="Fees each month" value={formatMoney(c.monthlyFees)} />
              <StatCard label="Collected this month" value={formatMoney(c.collectedThisMonth)} />
            </div>

            {lotFor === c.id && (
              <form onSubmit={(e) => addLot(e, c.id)} className="mt-5 border-t border-rule pt-4">
                <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end">
                  <div>
                    <Label htmlFor={`lot-name-${c.id}`}>Lot</Label>
                    <Input id={`lot-name-${c.id}`} className="mt-1.5" required placeholder="Lot 12" value={lotName} onChange={(e) => setLotName(e.target.value)} />
                  </div>
                  <div>
                    <Label htmlFor={`lot-fee-${c.id}`}>Maintenance fee a month (J$)</Label>
                    <Input id={`lot-fee-${c.id}`} className="num mt-1.5" type="number" inputMode="numeric" required placeholder="15000" value={lotFee} onChange={(e) => setLotFee(e.target.value)} />
                  </div>
                  <Button type="submit" variant="outline" disabled={addingLot} className="max-sm:h-12">{addingLot ? 'Adding' : 'Add this lot'}</Button>
                </div>
                {lotError && <p role="alert" className="mt-2 text-sm font-medium text-late">{lotError}</p>}
              </form>
            )}

            {c.lots.length === 0 ? (
              <p className="mt-5 border-t border-rule py-4 text-[15px] text-quiet">No lots yet. Add each lot and its monthly fee.</p>
            ) : (
              <ul className="mt-5">
                {c.lots.map((lot) => {
                  const s = standing(lot);
                  return (
                    <li key={lot.unitId} className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-4 gap-y-1 border-t border-rule py-3 lg:grid-cols-[120px_minmax(0,1fr)_minmax(0,1.3fr)_170px_210px]">
                      <p className={cn('text-base', lot.owed > 0 ? 'font-semibold' : 'font-medium')}>{lot.lot}</p>
                      <p className="num text-right text-base font-semibold lg:order-4">{lot.owed > 0 ? formatMoney(lot.owed) : <span className="font-normal text-quiet">{formatMoney(lot.fee)} a month</span>}</p>
                      <p className="col-span-2 min-w-0 truncate text-[15px] lg:col-span-1">
                        {lot.ownerId
                          ? <Link to={`/tenants/${lot.ownerId}`} className="text-shell underline underline-offset-2">{lot.ownerName || 'Owner'}</Link>
                          : <span className="text-quiet">Add the owner under Tenants and pick this lot</span>}
                      </p>
                      <p className={cn('col-span-2 text-[13.5px] lg:col-span-1', s.late ? 'font-medium text-late' : 'text-quiet')}>{s.words}</p>
                      <div className="col-span-2 flex gap-1 max-lg:-ml-3 lg:order-5 lg:col-span-1 lg:justify-end">
                        {lot.payToken && lot.ownerId && (
                          <Button variant="ghost" size="sm" onClick={() => copyPayLink(lot)}>Copy pay link</Button>
                        )}
                        {lot.ownerId && (
                          <Button variant="ghost" size="sm" onClick={() => statement(c, lot)} disabled={statementFor === lot.unitId}>
                            {statementFor === lot.unitId ? 'Making' : 'Statement'}
                          </Button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}

            <p className="mt-3 max-w-2xl border-t border-rule pt-3 text-[13.5px] text-quiet">
              {c.lotsWithoutOwner > 0 ? `${c.lotsWithoutOwner} ${c.lotsWithoutOwner === 1 ? 'lot has' : 'lots have'} no owner on file and will not be billed. ` : ''}
              Monthly fees are billed for you when <Link to="/settings?section=recurring" className="text-shell underline">recurring invoices</Link> are on.
            </p>
          </section>
        ))
      )}

      <Dialog open={showAdd} onOpenChange={setShowAdd}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add complex</DialogTitle>
            <DialogDescription>A strata corporation or gated community. You add its lots next.</DialogDescription>
          </DialogHeader>
          <form onSubmit={addComplex} className="space-y-4">
            <div>
              <Label htmlFor="cx-name">Complex name</Label>
              <Input id="cx-name" className="mt-1.5" required placeholder="Cherry Gardens Mews" value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            <div>
              <Label htmlFor="cx-address">Address (optional)</Label>
              <Input id="cx-address" className="mt-1.5" placeholder="14 Russell Heights, Kingston 8" value={address} onChange={(e) => setAddress(e.target.value)} />
            </div>
            {addError && <p role="alert" className="text-sm font-medium text-late">{addError}</p>}
            <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
              <Button type="button" variant="ghost" onClick={() => setShowAdd(false)} className="max-sm:h-12">Cancel</Button>
              <Button type="submit" disabled={adding} className="max-sm:h-12">{adding ? 'Adding' : 'Add complex'}</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={!!levyFor} onOpenChange={(o) => { if (!o) setLevyFor(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Raise a levy{levyFor ? ` at ${levyFor.name}` : ''}</DialogTitle>
            <DialogDescription>One bill for each lot that has an owner. Use it for a special assessment such as a roof repair or insurance.</DialogDescription>
          </DialogHeader>
          <form onSubmit={submitLevy} className="space-y-4">
            <div>
              <Label htmlFor="levy-what">What is it for?</Label>
              <Input id="levy-what" className="mt-1.5" required placeholder="Roof repair, special levy" value={levyWhat} onChange={(e) => setLevyWhat(e.target.value)} />
            </div>
            <fieldset>
              <legend className="text-sm font-medium text-ink">How to share it</legend>
              <div className="mt-1.5 flex flex-col gap-2">
                {([['same', 'The same amount for every lot'], ['split', 'One total, shared by each lot’s monthly fee']] as const).map(([value, label]) => (
                  <label key={value} className="flex cursor-pointer items-center gap-2 text-[15px]">
                    <input type="radio" name="levy-mode" className="h-4 w-4 accent-[#0E3B30]" checked={levyMode === value} onChange={() => setLevyMode(value)} />
                    {label}
                  </label>
                ))}
              </div>
            </fieldset>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <Label htmlFor="levy-amount">{levyMode === 'same' ? 'Amount for each lot (J$)' : 'Total to raise (J$)'}</Label>
                <Input id="levy-amount" className="num mt-1.5" type="number" inputMode="numeric" min={1} required value={levyAmount} onChange={(e) => setLevyAmount(e.target.value)} />
              </div>
              <div>
                <Label htmlFor="levy-due">Due date</Label>
                <Input id="levy-due" className="mt-1.5" type="date" required value={levyDue} onChange={(e) => setLevyDue(e.target.value)} />
              </div>
            </div>
            {preview.length > 0 && (
              <div aria-live="polite">
                <p className="text-[15px]">
                  <span className="num font-semibold">{formatMoney(previewTotal)}</span> across {preview.length} {preview.length === 1 ? 'lot' : 'lots'}
                </p>
                <ul className="mt-2 max-h-40 overflow-y-auto">
                  {preview.map((l) => (
                    <li key={l.ownerId} className="flex justify-between gap-4 border-t border-rule py-1.5 text-[14.5px]">
                      <span>{l.lot}</span><span className="num font-medium">{formatMoney(l.amount)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {levyError && <p role="alert" className="text-sm font-medium text-late">{levyError}</p>}
            <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
              <Button type="button" variant="ghost" onClick={() => setLevyFor(null)} className="max-sm:h-12">Cancel</Button>
              <Button type="submit" disabled={raising} className="max-sm:h-12">
                {raising ? 'Billing' : preview.length > 0 ? `Bill ${preview.length} ${preview.length === 1 ? 'lot' : 'lots'}` : 'Bill the lots'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
