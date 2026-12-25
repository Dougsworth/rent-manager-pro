import { supabase } from '@/lib/supabase';
import { createPayment } from '@/services/payments';
import { createNotification } from '@/services/notifications';
import { logActivity } from '@/services/activityLog';
import type { PaymentProofWithDetails } from '@/types/app.types';

const PROOF_BUCKET = 'payment-proofs';
/** How long a proof link stays valid once a landlord or tenant opens it. */
const PROOF_LINK_SECONDS = 10 * 60;

/** Lower case file extension, limited to letters and digits so it is safe in a storage path. */
export function safeExtension(fileName: string, fallback = 'jpg'): string {
  if (!fileName.includes('.')) return fallback;
  const ext = (fileName.split('.').pop() ?? '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 5);
  return ext || fallback;
}

/**
 * Where a proof lives in the private bucket. Rows saved before the bucket was made
 * private only have a public URL in image_url, so fall back to the path inside it.
 */
export function proofStoragePath(proof: { storage_path?: string | null; image_url?: string | null }): string | null {
  if (proof.storage_path) return proof.storage_path;
  const url = proof.image_url ?? '';
  const marker = `/${PROOF_BUCKET}/`;
  const at = url.indexOf(marker);
  if (at >= 0) return url.slice(at + marker.length).split('?')[0];
  return url && !url.startsWith('http') ? url : null;
}

/** Uploads a proof and returns its storage path. The file is not publicly readable. */
export async function uploadProofImage(file: File): Promise<string> {
  const path = `${crypto.randomUUID()}.${safeExtension(file.name)}`;

  const { error } = await supabase.storage
    .from(PROOF_BUCKET)
    .upload(path, file);

  if (error) throw error;
  return path;
}

/** Short lived links for a set of proofs, keyed by storage path. Missing files are left out. */
export async function getProofLinks(paths: string[]): Promise<Record<string, string>> {
  const unique = [...new Set(paths.filter(Boolean))];
  if (unique.length === 0) return {};
  const { data, error } = await supabase.storage
    .from(PROOF_BUCKET)
    .createSignedUrls(unique, PROOF_LINK_SECONDS);
  if (error) throw error;
  const links: Record<string, string> = {};
  for (const item of data ?? []) {
    if (item.path && item.signedUrl) links[item.path] = item.signedUrl;
  }
  return links;
}

export async function submitPaymentProof(
  invoiceId: string,
  tenantId: string,
  landlordId: string,
  storagePath: string,
) {
  const { data, error } = await supabase
    .from('payment_proofs')
    .insert({ invoice_id: invoiceId, tenant_id: tenantId, landlord_id: landlordId, image_url: storagePath, storage_path: storagePath })
    .select()
    .single();

  if (error) throw error;

  // Fire-and-forget notification to landlord
  const { data: tenant } = await supabase
    .from('tenants')
    .select('first_name, last_name')
    .eq('id', tenantId)
    .single();
  const tenantName = tenant ? `${tenant.first_name} ${tenant.last_name}` : 'A tenant';
  createNotification(
    landlordId,
    'proof_submitted',
    'Payment Proof Submitted',
    `${tenantName} submitted a payment proof for review`,
    (data as any).id,
  );
  logActivity(landlordId, 'proof_submitted', 'proof', `${tenantName} submitted a payment proof`, (data as any).id);

  return data;
}

export async function getProofsForLandlord(landlordId: string): Promise<PaymentProofWithDetails[]> {
  const { data, error } = await supabase
    .from('payment_proofs')
    .select(`
      *,
      tenant:tenants(first_name, last_name),
      invoice:invoices(invoice_number, amount)
    `)
    .eq('landlord_id', landlordId)
    .order('created_at', { ascending: false });

  if (error) throw error;

  const rows = (data ?? []) as any[];

  // Only proofs still waiting for review show their image, so only sign those.
  let links: Record<string, string> = {};
  try {
    links = await getProofLinks(
      rows.filter((p) => p.status === 'pending').map((p) => proofStoragePath(p) ?? ''),
    );
  } catch (err) {
    console.error('Could not load proof images:', err);
  }

  return rows.map((p): PaymentProofWithDetails => {
    const tenant = p.tenant as any;
    const invoice = p.invoice as any;
    const path = proofStoragePath(p);
    return {
      ...p,
      view_url: path ? links[path] ?? null : null,
      tenant_first_name: tenant?.first_name ?? '',
      tenant_last_name: tenant?.last_name ?? '',
      invoice_number: invoice?.invoice_number ?? '',
      invoice_amount: invoice?.amount ?? 0,
    };
  });
}

export async function getProofsForInvoice(invoiceId: string) {
  const { data, error } = await supabase
    .from('payment_proofs')
    .select('*')
    .eq('invoice_id', invoiceId)
    .order('created_at', { ascending: false });

  if (error) throw error;
  return data ?? [];
}

export async function approveProof(
  proofId: string,
  landlordId: string,
  invoiceId: string,
  tenantId: string,
  amount: number,
) {
  // Mark proof as approved
  const { error } = await supabase
    .from('payment_proofs')
    .update({ status: 'approved' })
    .eq('id', proofId);

  if (error) throw error;

  // Create the payment record (also marks invoice as paid)
  const payment = await createPayment(landlordId, {
    tenant_id: tenantId,
    invoice_id: invoiceId,
    amount,
    method: 'bank_transfer',
    notes: 'Approved from payment proof',
  });

  createNotification(
    landlordId,
    'proof_approved',
    'Payment Proof Approved',
    `Payment proof approved — J$${amount.toLocaleString()} recorded`,
    proofId,
  );
  logActivity(landlordId, 'proof_approved', 'proof', `Approved payment proof and created payment of J$${amount.toLocaleString()}`, proofId, { amount, invoice_id: invoiceId });

  // Fire-and-forget receipt email
  const paymentId = (payment as any).id;
  supabase.functions.invoke('send-receipt', {
    body: { payment_id: paymentId, tenant_id: tenantId, invoice_id: invoiceId },
  }).catch((err) => console.error('Receipt email failed:', err));

  return payment;
}

export async function rejectProof(proofId: string, landlordId: string, note?: string) {
  const { error } = await supabase
    .from('payment_proofs')
    .update({ status: 'rejected', reviewer_note: note ?? '' })
    .eq('id', proofId);

  if (error) throw error;

  createNotification(
    landlordId,
    'proof_rejected',
    'Payment Proof Rejected',
    `A payment proof was rejected${note ? `: ${note}` : ''}`,
    proofId,
  );
  logActivity(landlordId, 'proof_rejected', 'proof', `Rejected payment proof${note ? `: ${note}` : ''}`, proofId);
}
