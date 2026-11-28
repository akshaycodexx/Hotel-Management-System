import { apiGet, apiPost } from "./axios";
import type { PaymentRecord, PaymentFormData, CustomerPaymentSubmission } from "../types/payment";
import type { DiningSession, BillSummary } from "../types/session";
import type { PaginatedRequest } from "../types";

const PAYMENT_ENDPOINTS = {
  RECORD: (sessionId: string) => `/payments/${sessionId}`,
  HISTORY: "/payments",
  CONFIRM: (sessionId: string) => `/payments/${sessionId}/confirm`,
  REFUND: (sessionId: string) => `/payments/${sessionId}/refund`,
  WAIVE: (sessionId: string) => `/payments/${sessionId}/waive`,
  RECEIPT: (sessionId: string) => `/payments/${sessionId}/receipt`,
  SUMMARY: "/payments/summary",
} as const;


/**
 * Customer-initiated payment submission.
 * Marks session as "Awaiting Confirmation" for accountant.
 */
export async function submitCustomerPayment(
  sessionId: string,
  payload: CustomerPaymentSubmission
): Promise<{ session: any }> {
  const res = await apiPost<{ session: any }>(
    `/payments/${sessionId}/submit`,
    payload
  );
  return res.data;
}

/**
 * Confirm payment for a session
 */
export async function confirmPayment(
  sessionId: string,
  formData: PaymentFormData
): Promise<{ session: DiningSession; payment_record: PaymentRecord }> {
  const response = await apiPost<{
    session: DiningSession;
    payment_record: PaymentRecord;
  }>(PAYMENT_ENDPOINTS.CONFIRM(sessionId), formData);
  return response.data;
}

/**
 * Get payment record for a session
 */
export async function getPaymentRecord(
  sessionId: string
): Promise<PaymentRecord | null> {
  try {
    const response = await apiGet<PaymentRecord>(
      PAYMENT_ENDPOINTS.RECORD(sessionId)
    );
    return response.data;
  } catch {
    return null;
  }
}

/**
 * Get all payment records with filters
 */
export async function getPaymentHistory(
  filters?: {
    status?: string;
    payment_method?: string;
    date_from?: string;
    date_to?: string;
    search?: string;
  },
  pagination?: PaginatedRequest
): Promise<{ payments: PaymentRecord[]; total: number; total_amount: number }> {
  const response = await apiGet<{
    payments: PaymentRecord[];
    total: number;
    total_amount: number;
  }>(PAYMENT_ENDPOINTS.HISTORY, { ...filters, ...pagination });
  return response.data;
}

/**
 * Process a refund
 */
export async function processRefund(
  sessionId: string,
  reason: string,
  refund_amount?: number
): Promise<{ success: boolean; refund_ref: string }> {
  const response = await apiPost<{ success: boolean; refund_ref: string }>(
    PAYMENT_ENDPOINTS.REFUND(sessionId),
    { reason, refund_amount }
  );
  return response.data;
}

/**
 * Waive a bill (complimentary)
 */
export async function waiveBill(
  sessionId: string,
  reason: string,
  approved_by: string
): Promise<DiningSession> {
  const response = await apiPost<DiningSession>(
    PAYMENT_ENDPOINTS.WAIVE(sessionId),
    { reason, approved_by }
  );
  return response.data;
}

/**
 * Get receipt data for printing
 */
export async function getReceipt(sessionId: string): Promise<{
  session: DiningSession;
  bill: BillSummary;
  payment: PaymentRecord;
  invoice_number: string;
  qr_code?: string;
}> {
  const response = await apiGet<{
    session: DiningSession;
    bill: BillSummary;
    payment: PaymentRecord;
    invoice_number: string;
    qr_code?: string;
  }>(PAYMENT_ENDPOINTS.RECEIPT(sessionId));
  return response.data;
}

/**
 * Get daily/weekly/monthly payment summary
 */
export async function getPaymentSummary(
  date?: string,
  period: "today" | "week" | "month" = "today"
): Promise<{
  date: string;
  period?: string;
  total_collected: number;
  total_waived: number;
  total_refunded: number;
  by_method: Record<string, { count: number; amount: number }>;
  session_count: number;
}> {
  const params: Record<string, string> = {};
  if (date) params.date = date;
  if (period && period !== "today") params.period = period;

  const response = await apiGet<{
    date: string;
    period?: string;
    total_collected: number;
    total_waived: number;
    total_refunded: number;
    by_method: Record<string, { count: number; amount: number }>;
    session_count: number;
  }>(PAYMENT_ENDPOINTS.SUMMARY, Object.keys(params).length > 0 ? params : undefined);
  return response.data;
}