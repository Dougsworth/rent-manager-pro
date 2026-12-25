-- 027: paid plans and strata complexes.
--
-- Plans: each account has one row in subscriptions. Account holders can read their own
-- row but cannot change it, so nobody can upgrade themselves for free. Rows are changed
-- from the Supabase dashboard (or a billing webhook later) with the service role.
-- Upgrade requests go into plan_requests for you to invoice by bank transfer or Lynk.
--
-- Strata: a property can now be a strata complex. Its units are lots, the people on
-- them are owners, and the monthly amount on each lot is its maintenance fee.

-- ---------------------------------------------------------------- plans
create table if not exists public.subscriptions (
  landlord_id uuid primary key references public.profiles(id) on delete cascade,
  plan text not null default 'free' check (plan in ('free', 'landlord', 'manager', 'strata', 'lender')),
  status text not null default 'active' check (status in ('active', 'trial', 'past_due', 'cancelled')),
  billing text not null default 'monthly' check (billing in ('monthly', 'yearly')),
  -- Lets an account that was over the Free limit when prices started keep what it had.
  cap_override integer,
  trial_ends_on date,
  renews_on date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.subscriptions enable row level security;

drop policy if exists "Account holders read own subscription" on public.subscriptions;
create policy "Account holders read own subscription"
  on public.subscriptions for select
  to authenticated
  using (landlord_id = (select auth.uid()));
-- No insert, update or delete policy: only the service role can change a plan.

drop trigger if exists set_subscriptions_updated_at on public.subscriptions;
create trigger set_subscriptions_updated_at
  before update on public.subscriptions
  for each row execute function public.set_updated_at();

-- Accounts that already hold more than the Free limit keep their current count.
insert into public.subscriptions (landlord_id, plan, status, cap_override)
select p.id, 'free', 'active', greatest(
         (select count(*) from public.tenants t where t.landlord_id = p.id)
       + (select count(*) from public.loans l where l.landlord_id = p.id and l.status = 'active'),
         3)
from public.profiles p
where p.role = 'landlord'
on conflict (landlord_id) do nothing;

create table if not exists public.plan_requests (
  id uuid primary key default gen_random_uuid(),
  landlord_id uuid not null references public.profiles(id) on delete cascade,
  plan text not null check (plan in ('landlord', 'manager', 'strata', 'lender')),
  billing text not null default 'monthly' check (billing in ('monthly', 'yearly')),
  quoted_jmd integer not null check (quoted_jmd >= 0 and quoted_jmd <= 50000000),
  usage jsonb not null default '{}'::jsonb,
  note text not null default '' check (char_length(note) <= 2000),
  status text not null default 'new' check (status in ('new', 'invoiced', 'paid', 'cancelled')),
  created_at timestamptz not null default now()
);

alter table public.plan_requests enable row level security;

drop policy if exists "Account holders read own plan requests" on public.plan_requests;
create policy "Account holders read own plan requests"
  on public.plan_requests for select
  to authenticated
  using (landlord_id = (select auth.uid()));

drop policy if exists "Account holders ask for a plan" on public.plan_requests;
create policy "Account holders ask for a plan"
  on public.plan_requests for insert
  to authenticated
  with check (landlord_id = (select auth.uid()) and status = 'new');

create index if not exists plan_requests_landlord_idx on public.plan_requests (landlord_id, created_at desc);

-- ---------------------------------------------------------------- strata
alter table public.properties
  add column if not exists kind text not null default 'rental' check (kind in ('rental', 'strata'));

-- How to move an account to a paid plan once its invoice is paid (run in the SQL editor):
--
--   insert into public.subscriptions (landlord_id, plan, status, billing, renews_on)
--   values ('<account id>', 'manager', 'active', 'monthly', current_date + 30)
--   on conflict (landlord_id) do update
--     set plan = excluded.plan, status = 'active', billing = excluded.billing, renews_on = excluded.renews_on;
--
--   update public.plan_requests set status = 'paid' where id = '<request id>';
