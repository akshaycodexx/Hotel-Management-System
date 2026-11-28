import type { PaymentMethod, PaymentStatus } from "./session";

export interface PaymentRecord {
  id: string;
  session_id: string;
  amount_received: number;
  payment_method: PaymentMethod;
  payment_reference?: string;
  notes?: string;
  confirmed_by: string;
  confirmed_by_name: string;
  confirmed_at: string;
  status: PaymentStatus;
}

export interface PaymentFormData {
  amount_received: number;
  payment_method: PaymentMethod;
  payment_reference: string;
  notes: string;
}

export interface PaymentMethodOption {
  value: PaymentMethod;
  label: string;
  icon: string;
  description: string;
}

export const PAYMENT_METHOD_OPTIONS: PaymentMethodOption[] = [
  {
    value: "Cash",
    label: "Cash",
    icon: "Banknote",
    description: "Physical currency payment",
  },
  {
    value: "Card",
    label: "Credit / Debit Card",
    icon: "CreditCard",
    description: "Card swipe or tap",
  },
  {
    value: "UPI",
    label: "UPI",
    icon: "Smartphone",
    description: "Google Pay, PhonePe, BHIM",
  },
  {
    value: "Online",
    label: "Online Gateway",
    icon: "Globe",
    description: "Digital payment gateway",
  },
  {
    value: "Mixed",
    label: "Split Payment",
    icon: "Layers",
    description: "Combination of methods",
  },
];

export const PAYMENT_STATUS_COLORS: Record<PaymentStatus, string> = {
  Pending: "bg-amber-500/20 text-amber-400 border-amber-500/30",
  "Awaiting Confirmation": "bg-blue-500/20 text-blue-400 border-blue-500/30",
  Partial: "bg-blue-500/20 text-blue-400 border-blue-500/30",
  Completed: "bg-emerald-500/20 text-emerald-400 border-emerald-500/30",
  Refunded: "bg-red-500/20 text-red-400 border-red-500/30",
  Waived: "bg-purple-500/20 text-purple-400 border-purple-500/30",
};




// ─── Customer-side (self-service) payment initiation ────────────

export type CustomerPaymentMethod =
  | "upi_gpay"
  | "upi_phonepe"
  | "upi_paytm"
  | "upi_bhim"
  | "upi_other"
  | "qr_scan"
  | "card"
  | "cash";

export interface CustomerPaymentSubmission {
  method: CustomerPaymentMethod;
  amount: number;
  reference?: string;
  notes?: string;
}

export interface UpiPaymentParams {
  payeeVpa: string;
  payeeName: string;
  amount: number;
  transactionNote: string;
  transactionRef: string;
}

/**
 * Map customer-side method to accountant-side PaymentMethod
 * (used when pre-filling the accountant's confirm form)
 */
export const CUSTOMER_TO_ACCOUNTANT_METHOD: Record<
  CustomerPaymentMethod,
  "Cash" | "Card" | "UPI" | "Online"
> = {
  upi_gpay: "UPI",
  upi_phonepe: "UPI",
  upi_paytm: "UPI",
  upi_bhim: "UPI",
  upi_other: "UPI",
  qr_scan: "UPI",
  card: "Card",
  cash: "Cash",
};