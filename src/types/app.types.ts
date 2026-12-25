import type { Database } from './database.types';

// Row shortcuts
export type Profile = Database['public']['Tables']['profiles']['Row'];
export type Property = Database['public']['Tables']['properties']['Row'];
export type Unit = Database['public']['Tables']['units']['Row'];
export type Subscription = Database['public']['Tables']['subscriptions']['Row'];
export type PlanRequest = Database['public']['Tables']['plan_requests']['Row'];
export type DbTenant = Database['public']['Tables']['tenants']['Row'];
export type Invoice = Database['public']['Tables']['invoices']['Row'];
export type Payment = Database['public']['Tables']['payments']['Row'];
export type PaymentProof = Database['public']['Tables']['payment_proofs']['Row'];
export type LateFeeSettings = Database['public']['Tables']['late_fee_settings']['Row'];
export type LeaseDocument = Database['public']['Tables']['lease_documents']['Row'];
export type Notification = Database['public']['Tables']['notifications']['Row'];
export type RecurringInvoiceSettings = Database['public']['Tables']['recurring_invoice_settings']['Row'];

export type NotificationType = Notification['type'];
export type ActivityLog = Database['public']['Tables']['activity_logs']['Row'];
export type Borrower = Database['public']['Tables']['borrowers']['Row'];
export type Loan = Database['public']['Tables']['loans']['Row'];
export type LoanInstallment = Database['public']['Tables']['loan_installments']['Row'];
export type LoanPayment = Database['public']['Tables']['loan_payments']['Row'];

export type ActivityLogAction =
  | 'invoice_created' | 'invoice_bulk_created' | 'invoice_updated'
  | 'payment_created'
  | 'tenant_added' | 'tenant_updated' | 'tenant_deleted'
  | 'proof_submitted' | 'proof_approved' | 'proof_rejected'
  | 'property_created' | 'property_updated' | 'property_deleted'
  | 'unit_created' | 'unit_updated' | 'unit_deleted'
  | 'loan_created' | 'loan_updated' | 'loan_payment_created'
  | 'borrower_added' | 'borrower_updated' | 'borrower_deleted';

export interface PaymentProofWithDetails extends PaymentProof {
  tenant_first_name: string;
  tenant_last_name: string;
  invoice_number: string;
  invoice_amount: number;
  /** Short lived link to the proof image. Null when the file is missing or already reviewed. */
  view_url: string | null;
}

// UI-facing joined types
export interface TenantWithDetails extends DbTenant {
  unit_name: string;
  property_name: string;
  rent_amount: number;
  payment_status: 'paid' | 'pending' | 'overdue';
}

export interface InvoiceWithTenant extends Invoice {
  tenant_first_name: string;
  tenant_last_name: string;
  property_name: string;
  unit_name: string;
}

export interface PaymentWithDetails extends Payment {
  tenant_first_name: string;
  tenant_last_name: string;
  property_name: string;
  unit_name: string;
  invoice_number: string | null;
}

export interface LoanWithBorrower extends Loan {
  borrower_first_name: string;
  borrower_last_name: string;
}

export interface LoanPaymentWithDetails extends LoanPayment {
  borrower_first_name: string;
  borrower_last_name: string;
  loan_number: string;
}

export interface LoanDashboardStats {
  totalLent: number;
  totalCollected: number;
  totalOutstanding: number;
  activeLoanCount: number;
  overdueInstallments: number;
}

export interface DashboardStats {
  expected: number;
  collected: number;
  outstanding: number;
  overdue: number;
  tenantCount: number;
}

export interface PropertyWithUnits extends Property {
  units: Unit[];
}

export interface PublicInvoiceData {
  invoice_id: string;
  invoice_number: string;
  amount: number;
  due_date: string;
  issue_date: string;
  status: 'paid' | 'pending' | 'overdue';
  description: string;
  tenant_name: string;
  bank_name: string;
  bank_account_name: string;
  bank_account_number: string;
  bank_branch: string;
  payment_link: string | null;
  proofs: {
    id: string;
    status: 'pending' | 'approved' | 'rejected';
    reviewer_note: string;
    created_at: string;
  }[];
}

// AI Chat types
export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: Date;
  source: 'local' | 'ai';
}

export interface AiChatUsage {
  request_count: number;
  limit: number;
  remaining: number;
}

// Report types
export interface MonthlyCollectionData {
  month: string;
  monthLabel: string;
  expected: number;
  collected: number;
  outstanding: number;
}

export interface PropertyCollectionData {
  property_id: string;
  property_name: string;
  expected: number;
  collected: number;
  unit_count: number;
}

export interface PnLData {
  totalExpected: number;
  totalCollected: number;
  totalOutstanding: number;
  collectionRate: number;
  byMonth: MonthlyCollectionData[];
  byProperty: PropertyCollectionData[];
}

export type LocalIntent =
  | 'overdue'
  | 'outstanding'
  | 'tenant_count'
  | 'collected'
  | 'recent_payments'
  | 'dashboard_stats';
