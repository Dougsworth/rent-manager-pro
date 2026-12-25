import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { corsHeaders } from '../_shared/cors.ts';
import { buildEmailHtml } from '../_shared/emailTemplate.ts';

/**
 * Emails the EasyCollect team when an account asks for a paid plan, so an invoice can
 * be sent. The caller must be signed in and can only announce their own request.
 * Set PLAN_REQUESTS_TO to choose the inbox (defaults to support@easycollectja.com).
 */

const esc = (s: unknown) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  try {
    const authHeader = req.headers.get('Authorization') ?? '';
    const url = Deno.env.get('SUPABASE_URL')!;
    const asCaller = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: authHeader } } });
    const { data: { user } } = await asCaller.auth.getUser();
    if (!user) return json({ error: 'Sign in first' }, 401);

    const { request_id } = await req.json();
    if (!request_id) return json({ error: 'request_id is required' }, 400);

    // Read through the caller's own access, so they can only announce their own request.
    const { data: request, error } = await asCaller
      .from('plan_requests')
      .select('id, plan, billing, quoted_jmd, usage, note, created_at, landlord_id')
      .eq('id', request_id)
      .single();
    if (error || !request || request.landlord_id !== user.id) return json({ error: 'Request not found' }, 404);

    const { data: profile } = await asCaller
      .from('profiles')
      .select('first_name, last_name, email, phone, company_name')
      .eq('id', user.id)
      .single();

    const resendApiKey = Deno.env.get('RESEND_API_KEY');
    if (!resendApiKey) return json({ error: 'RESEND_API_KEY not configured' }, 500);

    const to = Deno.env.get('PLAN_REQUESTS_TO') ?? 'support@easycollectja.com';
    const name = `${profile?.first_name ?? ''} ${profile?.last_name ?? ''}`.trim() || 'An account holder';
    const usage = (request.usage ?? {}) as Record<string, unknown>;
    const row = (label: string, value: unknown) =>
      `<tr><td style="padding:6px 16px 6px 0;color:#55635B;">${esc(label)}</td><td style="padding:6px 0;color:#12241D;font-weight:600;">${esc(value)}</td></tr>`;

    const bodyHtml = `
      <p style="color:#12241D;line-height:1.6;margin:0 0 16px 0;">${esc(name)} asked to move to a paid plan. Send an invoice, then switch the plan on once it is paid.</p>
      <table style="border-collapse:collapse;font-size:15px;">
        ${row('Plan', request.plan)}
        ${row('Billing', request.billing)}
        ${row('Price shown', `J$${Number(request.quoted_jmd).toLocaleString('en-JM')}`)}
        ${row('Email', profile?.email ?? user.email ?? '')}
        ${row('Phone', profile?.phone ?? '')}
        ${row('Business', profile?.company_name ?? '')}
        ${row('Units', usage.units ?? 0)}
        ${row('Strata lots', usage.lots ?? 0)}
        ${row('Tenants and owners', usage.tenants ?? 0)}
        ${row('Active loans', usage.activeLoans ?? 0)}
        ${row('Account id', user.id)}
        ${row('Request id', request.id)}
      </table>
      ${request.note ? `<p style="color:#12241D;line-height:1.6;margin:16px 0 0 0;">Their note: ${esc(request.note)}</p>` : ''}
    `;

    const emailRes = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${resendApiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: 'EasyCollect <noreply@easycollectja.com>',
        to,
        reply_to: profile?.email || user.email || undefined,
        subject: `Plan request: ${request.plan} from ${name}`,
        html: buildEmailHtml('New plan request', bodyHtml, 'EasyCollect'),
      }),
    });

    if (!emailRes.ok) {
      console.error('Resend API error:', await emailRes.text());
      return json({ error: 'Failed to send email' }, 500);
    }
    return json({ success: true });
  } catch (err) {
    console.error('Edge function error:', err);
    return json({ error: 'Internal server error' }, 500);
  }
});
