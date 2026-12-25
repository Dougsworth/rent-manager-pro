-- 026: payment proofs and lease documents stop being readable by link.
--
-- Before: both storage buckets were public, so anyone holding a file's URL could open
-- a tenant's bank transfer screenshot or lease.
-- After: both buckets are private. The app asks for a short lived signed link each time
-- a landlord (or the signed in tenant) opens a file. People paying from a pay link can
-- still upload a proof, but can no longer read any file back.
--
-- Run 025_security_and_rls_hardening.sql first if it has not been applied: on 25 Dec 2026 the
-- live database still had the old public read rule and the open handle_new_user function,
-- which means 025 had not been run there.
--
-- Apply this BEFORE deploying the matching app code. It is written so the old app keeps
-- working for uploads in between; only image previews pause until the new code is live.

-- 1. Remember where each proof lives in storage, not just a public URL.
alter table public.payment_proofs add column if not exists storage_path text;

update public.payment_proofs
set storage_path = substring(image_url from '/payment-proofs/(.+)$')
where storage_path is null and image_url like '%/payment-proofs/%';

create index if not exists payment_proofs_storage_path_idx on public.payment_proofs (storage_path);

-- Rows written by an older copy of the app only carry image_url. Fill the path for them.
create or replace function public.fill_proof_storage_path()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.storage_path is null or new.storage_path = '' then
    if new.image_url like '%/payment-proofs/%' then
      new.storage_path := substring(new.image_url from '/payment-proofs/(.+)$');
    else
      new.storage_path := new.image_url;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists fill_proof_storage_path on public.payment_proofs;
create trigger fill_proof_storage_path
  before insert on public.payment_proofs
  for each row execute function public.fill_proof_storage_path();

-- 2. Make both buckets private and limit what can be uploaded.
update storage.buckets
set public = false,
    file_size_limit = 10485760,
    allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'application/pdf']
where id = 'payment-proofs';

update storage.buckets
set public = false,
    file_size_limit = 10485760
where id = 'lease-documents';

-- 3. Storage read rules.
drop policy if exists "Public read payment proofs" on storage.objects;
drop policy if exists "Public read access for payment proofs" on storage.objects;
drop policy if exists "Public read lease documents" on storage.objects;
drop policy if exists "Read own payment proofs" on storage.objects;

-- A proof file can be read by the landlord it was sent to, or by the tenant who sent it.
-- payment_proofs has its own row level security, so the lookup only sees rows the caller may see.
create policy "Read own payment proofs"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'payment-proofs'
    and exists (
      select 1
      from public.payment_proofs pp
      where pp.storage_path = storage.objects.name
        and (
          pp.landlord_id = (select auth.uid())
          or exists (
            select 1 from public.tenants t
            where t.id = pp.tenant_id and t.profile_id = (select auth.uid())
          )
        )
    )
  );

-- Lease documents already have "Landlords read lease documents" (own folder only). Nothing to add.

-- 4. Pay link functions: store the path, and stop handing proof file locations to visitors.
create or replace function public.get_invoice_by_token(p_token uuid)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  result json;
begin
  select json_build_object(
    'invoice_id', i.id,
    'invoice_number', i.invoice_number,
    'amount', i.amount,
    'due_date', i.due_date,
    'issue_date', i.issue_date,
    'status', i.status,
    'description', i.description,
    'tenant_name', t.first_name || ' ' || t.last_name,
    'bank_name', p.bank_name,
    'bank_account_name', p.bank_account_name,
    'bank_account_number', p.bank_account_number,
    'bank_branch', p.bank_branch,
    'payment_link', p.payment_link,
    'proofs', coalesce((
      select json_agg(json_build_object(
        'id', pp.id,
        'status', pp.status,
        'reviewer_note', pp.reviewer_note,
        'created_at', pp.created_at
      ) order by pp.created_at desc)
      from public.payment_proofs pp
      where pp.invoice_id = i.id
    ), '[]'::json)
  ) into result
  from public.invoices i
  join public.tenants t on t.id = i.tenant_id
  join public.profiles p on p.id = i.landlord_id
  where i.payment_token = p_token;

  return result;
end;
$$;

create or replace function public.submit_proof_by_token(p_token uuid, p_image_url text)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_invoice record;
  v_proof record;
  v_path text;
begin
  -- Accept a storage path (new app) or a full public URL (older cached copies of the app).
  v_path := p_image_url;
  if v_path like '%/payment-proofs/%' then
    v_path := substring(v_path from '/payment-proofs/(.+)$');
  end if;

  -- Pay link uploads always land in the public/ folder under a random name.
  if v_path is null or v_path !~ '^public/[0-9a-fA-F-]{36}\.[A-Za-z0-9]{1,5}$' then
    raise exception 'Invalid proof file';
  end if;

  select i.id, i.status, i.tenant_id, i.landlord_id
  into v_invoice
  from public.invoices i
  where i.payment_token = p_token;

  if not found then
    raise exception 'Invalid payment token';
  end if;

  if v_invoice.status = 'paid' then
    raise exception 'Invoice is already paid';
  end if;

  if exists (
    select 1 from public.payment_proofs
    where invoice_id = v_invoice.id and status = 'pending'
  ) then
    raise exception 'A proof is already pending review';
  end if;

  -- A file can back one proof only.
  if exists (select 1 from public.payment_proofs where storage_path = v_path) then
    raise exception 'Invalid proof file';
  end if;

  insert into public.payment_proofs (invoice_id, tenant_id, landlord_id, image_url, storage_path)
  values (v_invoice.id, v_invoice.tenant_id, v_invoice.landlord_id, v_path, v_path)
  returning * into v_proof;

  return json_build_object('id', v_proof.id, 'status', v_proof.status);
end;
$$;

grant execute on function public.get_invoice_by_token(uuid) to anon, authenticated;
grant execute on function public.submit_proof_by_token(uuid, text) to anon, authenticated;
