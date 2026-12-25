import { useState } from 'react';
import { Link } from 'react-router-dom';
import BrandLogo from '@/components/BrandLogo';
import SEO from '@/components/SEO';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { buttonVariants } from '@/components/ui/button';
import { formatMoney } from '@/lib/money';
import { cn } from '@/lib/utils';
import {
  PLANS, monthlyPrice, suggestPlan, planById,
  SETUP_FEE, TRIAL_DAYS, YEARLY_MONTHS_CHARGED, FREE_PEOPLE,
  type PlanId, type Usage,
} from '@/lib/plans';

const wrap = 'mx-auto max-w-[1180px] px-4 sm:px-8 lg:px-11';

const toCount = (v: string) => Math.max(0, Math.min(100000, Math.floor(Number(v) || 0)));

/** A whole number field for the estimator. */
function Count({ id, label, hint, value, onChange }: { id: string; label: string; hint: string; value: string; onChange: (v: string) => void }) {
  return (
    <div>
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} className="num mt-1.5" type="number" inputMode="numeric" min={0} value={value} onChange={(e) => onChange(e.target.value)} />
      <p className="mt-1 text-[13.5px] text-quiet">{hint}</p>
    </div>
  );
}

const questions: [string, string][] = [
  ['How do I pay?', 'By bank transfer or Lynk. When you ask for a plan we email an invoice with the details, and your plan is switched on when the payment lands. There is no card on file and nothing renews without an invoice.'],
  ['Can I try a paid plan first?', `Yes. Every paid plan starts with ${TRIAL_DAYS} days free on your real tenants, lots or loans. If it does not suit you, you go back to Free and keep your records.`],
  ['What is the setup fee for?', `${formatMoney(SETUP_FEE)} once, if you want us to load your rent roll, levy schedule or loan book for you and set up your reminders. Skip it if you would rather type things in yourself.`],
  ['Do you take a cut of what I collect?', 'No. The price is the price. Your tenants pay into your own bank account and the money never passes through EasyCollect.'],
  ['What happens to my records if I stop paying?', 'They stay yours. You can export them at any time, and you keep read access to everything you entered.'],
];

export default function Pricing() {
  const [units, setUnits] = useState('8');
  const [lots, setLots] = useState('0');
  const [loans, setLoans] = useState('0');

  const usage: Usage = {
    units: toCount(units),
    lots: toCount(lots),
    complexes: toCount(lots) > 0 ? [toCount(lots)] : [],
    tenants: toCount(units) + toCount(lots),
    activeLoans: toCount(loans),
  };
  const suggested: PlanId = suggestPlan(usage);
  const suggestedPrice = monthlyPrice(suggested, usage);

  return (
    <div className="flex min-h-screen flex-col bg-ground text-ink">
      <SEO
        title="Prices"
        description="EasyCollect prices in Jamaican dollars. Free for up to 3 tenants or loans. Paid plans for landlords, property managers, strata corporations and lenders."
        path="/pricing"
      />
      <header className="border-b border-rule">
        <div className={cn(wrap, 'flex h-16 items-center justify-between')}>
          <Link to="/" className="text-[22px]"><BrandLogo /></Link>
          <nav aria-label="Main" className="flex items-center gap-5 text-sm font-medium">
            <Link to="/login" className="text-shell underline">Log in</Link>
            <Link to="/signup" className={buttonVariants({ size: 'sm' })}>Create a free account</Link>
          </nav>
        </div>
      </header>

      <main className="flex-1">
        <section className={cn(wrap, 'py-12 sm:py-16')}>
          <h1 className="display max-w-[16ch] text-[40px] font-bold leading-[1.05] sm:text-[56px]">Prices in Jamaican dollars</h1>
          <p className="mt-4 max-w-[52ch] text-[17px] text-quiet">
            Free for your first {FREE_PEOPLE} tenants or loans. After that you pay for what you manage, never a share of what you collect.
          </p>
        </section>

        <section aria-labelledby="est-h" className="border-t border-rule">
          <div className={cn(wrap, 'grid gap-10 py-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-11 lg:py-14')}>
            <div>
              <h2 id="est-h" className="text-xl font-semibold">Work out your price</h2>
              <div className="mt-5 grid gap-5 sm:grid-cols-3 lg:grid-cols-1">
                <Count id="est-units" label="Rental units" hint="Flats, houses or rooms you collect rent on." value={units} onChange={setUnits} />
                <Count id="est-lots" label="Strata lots" hint="Lots in a complex that pay maintenance fees." value={lots} onChange={setLots} />
                <Count id="est-loans" label="Active loans" hint="Loans still being repaid." value={loans} onChange={setLoans} />
              </div>
            </div>
            <div aria-live="polite">
              <p className="text-[15px] text-quiet">The plan that fits</p>
              <p className="mt-1 text-2xl font-semibold">{planById(suggested).name}</p>
              <p className="display num mt-4 text-[64px] font-bold leading-none sm:text-[88px]">{formatMoney(suggestedPrice)}</p>
              <p className="mt-2 text-[15px] text-quiet">
                {suggestedPrice === 0 ? 'Nothing to pay.' : `A month. Or ${formatMoney(suggestedPrice * YEARLY_MONTHS_CHARGED)} for a year, which is two months free.`}
              </p>
              <dl className="mt-6">
                {PLANS.filter((p) => p.id !== 'free').map((p) => (
                  <div key={p.id} className="flex items-baseline justify-between gap-4 border-t border-rule py-2.5 text-[15px]">
                    <dt className={cn(p.id === suggested ? 'font-semibold' : 'text-quiet')}>{p.name}{p.id === suggested ? ', fits you' : ''}</dt>
                    <dd className="num font-semibold">{formatMoney(monthlyPrice(p.id, usage))}<span className="font-normal text-quiet"> a month</span></dd>
                  </div>
                ))}
              </dl>
            </div>
          </div>
        </section>

        <section aria-labelledby="plans-h" className="border-t border-rule">
          <div className={cn(wrap, 'py-10 lg:py-14')}>
            <h2 id="plans-h" className="text-xl font-semibold">The plans</h2>
            <div className="mt-6 grid gap-x-8 sm:grid-cols-2 lg:grid-cols-5">
              {PLANS.map((p) => (
                <article key={p.id} className="border-t-2 border-ink py-5">
                  <h3 className="text-lg font-semibold">{p.name}</h3>
                  <p className="mt-1 min-h-[42px] text-[13.5px] text-quiet">{p.forWho}</p>
                  <p className="display num mt-4 text-[34px] font-bold leading-none">{p.priceLine}</p>
                  <p className="mt-2 min-h-[60px] text-[13.5px] text-quiet">{p.priceNote}</p>
                  <ul className="mt-3">
                    {p.includes.map((line) => (
                      <li key={line} className="border-t border-rule py-2 text-[14.5px]">{line}</li>
                    ))}
                  </ul>
                </article>
              ))}
            </div>
            <p className="mt-6 max-w-[70ch] text-[15px] text-quiet">
              Every paid plan starts with {TRIAL_DAYS} days free. Optional setup is {formatMoney(SETUP_FEE)} once, if you want your records loaded for you.
            </p>
            <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-6">
              <Link to="/signup" className={buttonVariants({ size: 'lg' })}>Create a free account</Link>
              <a href="mailto:support@easycollectja.com?subject=EasyCollect%20plans" className="text-[15px] font-medium text-shell underline">Ask about a plan: support@easycollectja.com</a>
            </div>
          </div>
        </section>

        <section aria-labelledby="pq-h" className="border-t border-rule">
          <div className={cn(wrap, 'grid gap-8 py-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-11 lg:py-14')}>
            <h2 id="pq-h" className="text-xl font-semibold">Questions about paying</h2>
            <dl className="border-b border-rule">
              {questions.map(([q, a]) => (
                <div key={q} className="border-t border-rule py-4">
                  <dt className="text-[16px] font-semibold">{q}</dt>
                  <dd className="mt-1.5 max-w-[60ch] text-[15px] text-quiet">{a}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>
      </main>

      <footer className="border-t border-rule">
        <div className={cn(wrap, 'flex flex-col gap-3 py-6 text-[13.5px] text-quiet sm:flex-row sm:items-center sm:justify-between')}>
          <p>&copy; {new Date().getFullYear()} EasyCollect</p>
          <nav aria-label="Legal" className="flex gap-5">
            <Link to="/terms" className="hover:text-ink">Terms of Service</Link>
            <Link to="/privacy" className="hover:text-ink">Privacy Policy</Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
