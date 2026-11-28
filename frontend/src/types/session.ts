export type SessionStatus =
  | "Created"
  | "Active"
  | "Billed"
  | "Closed"
  | "Archived"
  | "Cancelled";

export type PaymentStatus =
  | "Pending"
  | "Awaiting Confirmation"
  | "Partial"
  | "Completed"
  | "Refunded"
  | "Waived";

export type PaymentMethod = "Cash" | "Card" | "UPI" | "Online" | "Mixed";

export interface DiningSession {
  id: string;
  session_code: string;
  session_token?: string;
  tenant_id?: string | null;
  table_id: string;
  busy_table_code: string;
  table_name: string;
  customer_name: string;
  customer_phone: string;
  business_date: string;
  status: SessionStatus;
  busy_sales_order_ref?: string;
  busy_invoice_ref?: string;
  subtotal: number;
  tax_amount: number;
  discount_amount: number;
  grand_total: number;
  payment_status: PaymentStatus;
  payment_method?: PaymentMethod;
  payment_reference?: string;
  payment_notes?: string;
  payment_confirmed_at?: string;
  payment_confirmed_by?: string;
  opened_at: string;
  billed_at?: string;
  closed_at?: string;
  archived_at?: string;
  created_by?: string;
  order_rounds_count?: number;
  active_rounds_count?: number;
  has_processing_food?: boolean;
  last_activity?: string;
  restaurant_name?: string;
  restaurant_address?: string;
  restaurant_phone?: string;
  restaurant_gst?: string;
}

export interface SessionLookupParams {
  [key: string]: unknown;
  table_id: string;
  phone: string;
  business_date: string;
}

export interface CreateSessionPayload {
  table_id: string;
  customer_name: string;
  customer_phone: string;
  business_date: string;
}

export interface SessionState {
  currentSession: DiningSession | null;
  sessions: DiningSession[];
  isLoading: boolean;
  isCreating: boolean;
  error: string | null;
  isBillRequested: boolean;
}

export type TableStatus = 
  | "Available" 
  | "Ordering" 
  | "Occupied" 
  | "Serving" 
  | "Billing" 
  | "Reserved" 
  | "Inactive"
  | "Late - No Order";

export interface TableInfo {
  id: string;
  busy_table_code: string;
  table_code?: string;
  table_name: string;
  capacity: number;
  location: string | null;
  status: TableStatus;
  qr_code_url: string | null;
  is_active: boolean;
  tenant_id?: string;
  tenant_name?: string;
  tenant_slug?: string;
  created_at: string;
  updated_at: string;
  current_session_id: string | null;
  active_session_opened_at?: string;
  is_late_no_order?: boolean;
  idle_minutes?: number;
  seated_customer_name?: string;
  active_diner_count?: number;
  table_total_amount?: number;
  occupied_seats?: number;
  free_seats?: number;
  is_full?: boolean;
  is_partial?: boolean;
  is_paid_booked?: boolean;
  active_diners?: Array<{
    id: string;
    session_code: string;
    customer_name: string;
    customer_phone: string;
    opened_at: string;
    grand_total: number;
    round_count: number;
    status: string;
    payment_status?: string;
    guest_count?: number;
  }>;
  reservation_name?: string | null;
  reservation_phone?: string | null;
  reservation_time?: string | null;
  reservation_notes?: string | null;
  reservation_pax?: number | null;
  restaurant_name?: string;
  restaurant_address?: string;
  restaurant_phone?: string;
  restaurant_gst?: string;
}

export interface ConsolidatedTableBill {
  table: TableInfo;
  diners: Array<{
    id: string;
    session_code: string;
    customer_name: string;
    customer_phone: string;
    subtotal: number;
    tax_amount: number;
    discount_amount: number;
    grand_total: number;
    payment_status: string;
    status: string;
    opened_at: string;
  }>;
  rounds: Array<{
    id: string;
    round_number: number;
    status: string;
    subtotal: number;
    tax_amount: number;
    grand_total: number;
    customer_name: string;
    session_code: string;
    created_at: string;
  }>;
  items: Array<{
    id: string;
    item_name: string;
    unit_price: number;
    quantity: number;
    line_total: number;
    customer_name: string;
    item_notes?: string;
  }>;
  subtotal: number;
  tax_amount: number;
  discount_amount: number;
  grand_total: number;
  diner_count: number;
}

export interface PaymentUpdatePayload {
  session_id: string;
  amount_received: number;
  payment_method: PaymentMethod;
  payment_reference?: string;
  notes?: string;
}

// export interface BillSummary {
//   session: DiningSession;
//   rounds_breakdown: {
//     round_number: number;
//     round_total: number;
//     items_count: number;
//     status: string;
//   }[];
//   subtotal: number;
//   tax_amount: number;
//   tax_rate: number;
//   discount_amount: number;
//   discount_reason?: string;
//   grand_total: number;
// }


export interface BillItem {
  id?: string;
  round_id?: string;
  round_number?: number;
  busy_item_id?: string;
  item_name: string;
  item_category?: string;
  unit_price: number;
  quantity: number;
  line_total: number;
  tax_rate?: number;
  tax_amount?: number;
  item_notes?: string | null;
}

export interface BillSummary {
  session_id: string;
  session_code?: string;
  table_name?: string;
  busy_table_code?: string;
  customer_name?: string;
  customer_phone?: string;
  business_date?: string;
  opened_at?: string;
  closed_at?: string;

  restaurant_name?: string;
  restaurant_address?: string;
  restaurant_phone?: string;
  restaurant_gst?: string;

  items?: BillItem[];

  rounds_breakdown: {
    round_id?: string;
    round_number: number;
    round_code?: string;
    items_count: number;
    round_total: number;
    status?: string;
    items?: BillItem[];
  }[];

  subtotal: number;
  discount_amount: number;
  discount_reason?: string;
  tax_amount: number;
  cgst_amount?: number;
  sgst_amount?: number;
  tax_rate: number;
  net_subtotal: number;
  grand_total: number;

  payment_status: "Pending" | "Awaiting Confirmation" | "Partial" | "Completed" | "Refunded" | "Waived";
  payment_method?: string;
  payment_reference?: string;
  amount_received?: number;
  is_bill_requested: boolean;
  busy_invoice_ref?: string;
}

export interface CustomerOrderItemSummary {
  menu_item_name: string;
  quantity: number;
  unit_price: number;
  subtotal: number;
}

export interface CustomerOrderHistoryRecord {
  id: string;
  session_code: string;
  table_name: string;
  table_id: string;
  customer_name: string;
  customer_phone: string;
  business_date: string;
  opened_at: string;
  closed_at?: string | null;
  status: SessionStatus;
  payment_status: PaymentStatus;
  payment_method?: PaymentMethod | null;
  subtotal: number;
  tax_amount: number;
  grand_total: number;
  is_active: boolean;
  items_count: number;
  items: CustomerOrderItemSummary[];
}

export interface CustomerOrderHistoryResponse {
  phone: string;
  active_session: (DiningSession & { items?: CustomerOrderItemSummary[] }) | null;
  history: CustomerOrderHistoryRecord[];
}
