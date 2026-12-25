import { supabase } from '@/lib/supabase';
import type { PublicInvoiceData } from '@/types/app.types';
import { safeExtension } from '@/services/paymentProofs';

export async function getInvoiceByToken(token: string): Promise<PublicInvoiceData | null> {
  const { data, error } = await supabase.rpc('get_invoice_by_token', { p_token: token });

  if (error) throw error;
  return data as PublicInvoiceData | null;
}

/** Uploads a proof from a pay link and returns its storage path. Nobody can read it back by link. */
export async function uploadProofImagePublic(file: File): Promise<string> {
  const path = `public/${crypto.randomUUID()}.${safeExtension(file.name)}`;

  const { error } = await supabase.storage
    .from('payment-proofs')
    .upload(path, file);

  if (error) throw error;
  return path;
}

export async function submitProofByToken(token: string, storagePath: string) {
  const { data, error } = await supabase.rpc('submit_proof_by_token', {
    p_token: token,
    p_image_url: storagePath,
  });

  if (error) throw error;
  return data;
}
