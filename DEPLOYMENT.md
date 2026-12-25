# EasyCollect Deployment Guide

## Prerequisites

- [Node.js 22+](https://nodejs.org/)
- [Supabase CLI](https://supabase.com/docs/guides/cli)
- Supabase project (with database migrations applied)
- [Resend](https://resend.com/) account for transactional email
- [OpenAI](https://platform.openai.com/) API key for AI chat feature

## Environment Variables

### Client-Side (Vite)

| Variable | Description |
|----------|-------------|
| `VITE_SUPABASE_URL` | Your Supabase project URL |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Supabase anon/public key |
| `VITE_SUPABASE_PROJECT_ID` | Supabase project ID |
| `VITE_SENTRY_DSN` | Sentry DSN for error tracking (optional) |

### Edge Function Secrets

| Secret | Description |
|--------|-------------|
| `RESEND_API_KEY` | Resend API key for sending emails |
| `OPENAI_API_KEY` | OpenAI API key for AI chat |
| `SITE_URL` | Production URL (e.g. `https://easycollect.com`) |
| `SUPABASE_SERVICE_ROLE_KEY` | Auto-injected by Supabase |

## Supabase Secrets Setup

```bash
supabase secrets set RESEND_API_KEY=re_xxxxxxxxxxxx
supabase secrets set OPENAI_API_KEY=sk-xxxxxxxxxxxx
supabase secrets set SITE_URL=https://your-production-url.com
```

## Edge Function Deployment

Deploy all 6 edge functions:

```bash
supabase functions deploy ai-chat
supabase functions deploy send-reminder
supabase functions deploy send-welcome
supabase functions deploy send-landlord-welcome
supabase functions deploy auto-remind
supabase functions deploy send-receipt
```

Or use the deploy script:

```bash
chmod +x deploy.sh
./deploy.sh
```

## Database Migrations

```bash
supabase db push
```

## Resend Production Domain

1. Go to [Resend Dashboard](https://resend.com/domains)
2. Add and verify your production domain
3. Update the `from` address in edge functions from `onboarding@resend.dev` to your verified domain (e.g. `noreply@easycollect.com`)

## Cron Job Configuration

The `auto-remind` function runs on a schedule to automatically send overdue reminders. Configure via the Supabase Dashboard:

1. Go to **Database > Extensions** and enable `pg_cron`
2. Add a cron job:
   ```sql
   SELECT cron.schedule(
     'auto-remind-daily',
     '0 9 * * *',  -- 9 AM daily
     $$
     SELECT net.http_post(
       url := 'https://YOUR_PROJECT.supabase.co/functions/v1/auto-remind',
       headers := '{"Authorization": "Bearer YOUR_SERVICE_ROLE_KEY"}'::jsonb
     );
     $$
   );
   ```

## Production Build

```bash
npm run build
```

The output will be in the `dist/` directory. Deploy to any static hosting provider:

- **Vercel**: `npx vercel --prod`
- **Netlify**: Drag and drop `dist/` or connect via Git
- **Cloudflare Pages**: Connect your repository

## Post-Deployment Checklist

- [ ] Verify all environment variables are set
- [ ] Supabase secrets are configured
- [ ] All 6 edge functions are deployed
- [ ] Database migrations are applied
- [ ] Resend domain is verified and `from` address updated
- [ ] Cron job for `auto-remind` is configured
- [ ] Sentry DSN is set (optional but recommended)
- [ ] Test signup flow end-to-end
- [ ] Test payment reminder email
- [ ] Test AI chat functionality
- [ ] Test public payment link and proof upload

## Releasing private files, plans and strata (migrations 026 and 027)

Do these in order. Nothing here runs by itself.

1. **Back up first.** In Supabase, take a backup or confirm point in time recovery is on.
2. **Run `supabase/migrations/025_security_and_rls_hardening.sql` if it has not been applied.** On 25 December 2026 the live database still showed the old public read rule for proofs, so 025 had not been run there.
3. **Run `supabase/migrations/026_private_proofs_and_documents.sql`.** Both storage buckets become private. The old app keeps accepting uploads; proof and lease previews pause until step 5.
4. **Run `supabase/migrations/027_plans_and_strata.sql`.** Adds `subscriptions`, `plan_requests` and `properties.kind`. Accounts already holding more than 3 tenants or loans keep their current count on Free (`cap_override`).
5. **Deploy the app** (merge to main).
6. **Deploy the email function:** `supabase functions deploy notify-plan-request`. Optional: `supabase secrets set PLAN_REQUESTS_TO=you@yourdomain.com` (defaults to support@easycollectja.com).
7. **In Supabase Auth settings, set the minimum password length to 8** to match the app.
8. **Check by hand:**
   - Open an old proof image URL from before the change in a private window. It must fail.
   - As a landlord, open Payments, Pending Proofs: images load. Open a tenant, view a lease: it opens.
   - From a pay link on a phone, upload a proof: it sends, and the landlord sees it.
   - Settings, Plan: usage shows. Ask for a plan: a row appears in `plan_requests` and the email arrives.
   - Add a strata complex, two lots, one owner; raise a levy; download a statement.

### Switching a customer on after they pay

```sql
insert into public.subscriptions (landlord_id, plan, status, billing, renews_on)
values ('<account id>', 'manager', 'active', 'monthly', current_date + 30)
on conflict (landlord_id) do update
  set plan = excluded.plan, status = 'active', billing = excluded.billing, renews_on = excluded.renews_on;

update public.plan_requests set status = 'paid' where id = '<request id>';
```

For a 30 day trial use `status = 'trial'` and `trial_ends_on = current_date + 30`.

### Known limits of this release

- Plan limits are checked in the app, not in the database. Someone determined could add past the Free limit through the API. Add a database trigger before relying on limits for revenue protection.
- Billing is by hand: you send the invoice and switch the plan on. Fine for the first customers; replace with a payment link once volume justifies it.
- An account with both rentals and a strata complex shares one recurring invoice wording. Set the wording in Settings, Recurring invoices.
- Owners are added on the Tenants page and the form still says tenant.
- Separate the Stackd tables from this database before holding paying customers' records here.
