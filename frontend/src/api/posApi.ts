import { apiGet, apiPost, apiDelete } from "./axios";
import type { TableInfo, DiningSession, BillSummary } from "../types/session";

export type PosOrderType = "Dine-In" | "Takeaway" | "Counter";
export type PosPaymentMethod = "Cash" | "UPI" | "Card";

export interface PosMenuItem {
  id: string;
  busy_item_id: string;
  name: string;
  alias?: string | null;
  category: string;
  description?: string | null;
  image_url?: string | null;
  price: number;
  tax_rate: number;
  discount: number;
  stock_quantity: number | null;
  reorder_level: number;
  is_available: boolean;
  busy_is_service: boolean;
  is_vegetarian: boolean;
}

export interface PosFrequentlyOrderedItem extends PosMenuItem {
  total_sold: number;
  order_count: number;
  unique_customer_count?: number;
  formatted_order_count?: string;
}

export interface PosHeldOrderItem {
  id: string;
  busy_item_id: string;
  name: string;
  price: number;
  quantity: number;
  item_notes?: string;
}

export interface PosHeldOrder {
  id: string;
  label: string;
  order_type: PosOrderType;
  table_id?: string | null;
  table_name?: string | null;
  customer_name?: string | null;
  customer_phone?: string | null;
  notes?: string | null;
  packaging_charge: number;
  created_by_name?: string | null;
  created_at: string;
  items: PosHeldOrderItem[];
}

export interface PosOpenTakeaway {
  id: string;
  session_code: string;
  token_number?: string | null;
  order_type: PosOrderType;
  customer_name: string;
  customer_phone: string;
  status: string;
  payment_status: string;
  subtotal: number;
  tax_amount: number;
  discount_amount: number;
  packaging_charge: number;
  grand_total: number;
  opened_at: string;
  round_count: number;
}

export interface PosTableInfo extends TableInfo {
  current_session?: (DiningSession & {
    payment_status?: string;
    order_source?: string;
    token_number?: string | null;
  }) | null;
  active_sessions?: Array<
    DiningSession & {
      payment_status?: string;
      order_source?: string;
      token_number?: string | null;
    }
  >;
  consolidated_grand_total?: number;
}

export type PosKitchenStatus = "In Kitchen" | "Preparing" | "Ready" | "Served";

export interface PosLiveOrder {
  id: string;
  session_code: string;
  token_number?: string | null;
  order_type: PosOrderType;
  table_id: string;
  table_name?: string | null;
  is_system_pos: boolean;
  table_status: string;
  is_table_booked: boolean;
  customer_name: string;
  customer_phone: string;
  status: string;
  payment_status: string;
  payment_method?: string | null;
  payment_notes?: string | null;
  subtotal: number;
  tax_amount: number;
  discount_amount: number;
  packaging_charge: number;
  grand_total: number;
  receipt_print_count: number;
  opened_at: string;
  payment_confirmed_at?: string | null;
  kitchen_status: PosKitchenStatus;
  is_active: boolean;
  item_count: number;
  guest_count?: number;
  rounds: PosRunningRound[];
}

export interface PosBootstrapData {
  menu_items: PosMenuItem[];
  frequently_ordered?: PosFrequentlyOrderedItem[];
  busy_enabled?: boolean;
  categories: Array<{ name: string; count: number }>;
  top_selling_ids: string[];
  tables: PosTableInfo[];
  open_takeaways: PosOpenTakeaway[];
  live_orders: PosLiveOrder[];
  held_orders: PosHeldOrder[];
  pos_permissions: {
    role: string;
    max_discount_pct: number;
  };
  restaurant: {
    name: string;
    address: string;
    phone: string;
    gst: string;
    fssai?: string;
  };
}

export interface PosRunningRound {
  id: string;
  round_code: string;
  round_number: number;
  status: string;
  special_instructions?: string | null;
  round_subtotal: number;
  created_at: string;
  items: Array<{
    id: string;
    busy_item_id: string;
    item_name: string;
    unit_price: number;
    quantity: number;
    line_total: number;
    item_notes?: string | null;
    is_vegetarian?: number | boolean;
  }>;
}

export interface PosKotPayload {
  round_id: string;
  round_code: string;
  round_number: number;
  status: string;
  order_type: PosOrderType;
  token_number?: string | null;
  table_name: string;
  customer_name: string;
  notes?: string | null;
  items: Array<{
    item_name: string;
    quantity: number;
    unit_price: number;
    item_notes?: string | null;
  }>;
  created_at: string;
}

export interface PosSettlementResult {
  payment_method: string;
  payments: Array<{
    id: string;
    method: PosPaymentMethod;
    amount: number;
    reference?: string | null;
  }>;
  grand_total: number;
  tendered_total: number;
  change_due: number;
  print_count: number;
  is_duplicate: boolean;
}

export interface PosSessionResponse {
  session: DiningSession & {
    order_type?: PosOrderType;
    order_source?: string;
    token_number?: string | null;
    packaging_charge?: number;
    receipt_print_count?: number;
    cashier_name?: string;
    is_system_pos?: boolean | number;
    discount_reason?: string | null;
  };
  rounds: PosRunningRound[];
  bill: BillSummary & {
    order_type?: PosOrderType;
    token_number?: string | null;
    packaging_charge?: number;
    receipt_print_count?: number;
  };
  idempotent_replay?: boolean;
  kot?: PosKotPayload;
  settlement?: PosSettlementResult | null;
  shift?: { from_table: string; to_table: string };
}

export interface PosHistoryOrder {
  id: string;
  session_code: string;
  token_number?: string | null;
  order_type: PosOrderType;
  table_name?: string | null;
  is_system_pos: boolean;
  customer_name: string;
  customer_phone: string;
  status: string;
  payment_status: string;
  payment_method?: string | null;
  payment_reference?: string | null;
  payment_notes?: string | null;
  subtotal: number;
  tax_amount: number;
  discount_amount: number;
  discount_reason?: string | null;
  packaging_charge: number;
  grand_total: number;
  receipt_print_count: number;
  item_count: number;
  round_count: number;
  cashier_name: string;
  opened_at: string;
  payment_confirmed_at?: string | null;
  closed_at?: string | null;
}

export interface PosHistoryFilters {
  search?: string;
  date?: string;
  date_from?: string;
  date_to?: string;
  month?: string | number;
  year?: string | number;
  time_from?: string;
  time_to?: string;
  payment_method?: string;
  order_type?: string;
  payment_status?: string;
  page?: number;
  per_page?: number;
}

export interface PosHistoryResponse {
  orders: PosHistoryOrder[];
  summary: {
    total_orders: number;
    total_revenue: number;
    cash_total: number;
    online_total: number;
  };
  pagination: {
    page: number;
    per_page: number;
    total: number;
    total_pages: number;
  };
}

export interface PosPaymentLegInput {
  method: PosPaymentMethod;
  amount: number;
  reference?: string;
}

export interface CreatePosOrderPayload {
  order_type: PosOrderType;
  table_id?: string;
  session_id?: string;
  customer_name?: string;
  customer_phone?: string;
  items: Array<{
    id: string;
    busy_item_id: string;
    quantity: number;
    item_notes?: string;
  }>;
  special_instructions?: string;
  guest_count?: number;
  packaging_charge?: number;
  discount_type?: "none" | "percent" | "flat";
  discount_value?: number;
  discount_reason?: string;
  skip_kitchen?: boolean;
  settle_now?: boolean;
  keep_table_booked?: boolean;
  payment_method?: PosPaymentMethod;
  amount_received?: number;
  payment_reference?: string;
  payments?: PosPaymentLegInput[];
  held_order_id?: string;
}

export function generateIdempotencyKey(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `pos-${crypto.randomUUID()}`;
  }
  return `pos-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export async function fetchPosBootstrap(): Promise<PosBootstrapData> {
  const res = await apiGet<PosBootstrapData>("/pos/bootstrap");
  return res.data;
}

export async function syncPosMenuFromBusy(): Promise<{
  items_fetched?: number;
  items_created?: number;
  items_updated?: number;
}> {
  const res = await apiPost<{
    items_fetched?: number;
    items_created?: number;
    items_updated?: number;
  }>("/menu/sync");
  return res.data;
}

export async function fetchPosLiveOrders(): Promise<PosLiveOrder[]> {
  const res = await apiGet<PosLiveOrder[]>("/pos/live-orders");
  return res.data;
}

export async function fetchPosHistory(filters: PosHistoryFilters = {}): Promise<PosHistoryResponse> {
  const cleanParams: Record<string, string | number> = {};
  Object.entries(filters).forEach(([k, v]) => {
    if (v !== undefined && v !== null && String(v).trim() !== "") {
      cleanParams[k] = v as string | number;
    }
  });
  const res = await apiGet<PosHistoryResponse>("/pos/history", cleanParams);
  return res.data;
}

export async function completePosSession(
  sessionId: string,
  options: { mark_served?: boolean; free_table?: boolean } = {}
): Promise<PosSessionResponse> {
  const res = await apiPost<PosSessionResponse>(`/pos/sessions/${sessionId}/complete`, options);
  return res.data;
}

export async function lookupPosCustomer(
  phone: string
): Promise<{ customer_name: string; customer_phone: string; visit_count: number } | null> {
  const res = await apiGet<{
    customer_name: string;
    customer_phone: string;
    visit_count: number;
  } | null>("/pos/customer-lookup", { phone });
  return res.data;
}

export async function createPosOrder(
  payload: CreatePosOrderPayload,
  idempotencyKey?: string
): Promise<PosSessionResponse> {
  const key = idempotencyKey || generateIdempotencyKey();
  const res = await apiPost<PosSessionResponse>("/pos/orders", payload, {
    headers: { "X-Idempotency-Key": key },
  });
  return res.data;
}

export async function fetchPosRunningSession(sessionId: string): Promise<PosSessionResponse> {
  const res = await apiGet<PosSessionResponse>(`/pos/sessions/${sessionId}/running`);
  return res.data;
}

export async function printPosProformaBill(sessionId: string): Promise<PosSessionResponse> {
  const res = await apiPost<PosSessionResponse>(`/pos/sessions/${sessionId}/print-bill`);
  return res.data;
}

export async function shiftPosTable(
  sessionId: string,
  targetTableId: string
): Promise<PosSessionResponse> {
  const res = await apiPost<PosSessionResponse>(`/pos/sessions/${sessionId}/shift-table`, {
    target_table_id: targetTableId,
  });
  return res.data;
}

export async function settlePosSession(
  sessionId: string,
  payload: {
    payment_method?: PosPaymentMethod;
    amount_received?: number;
    payment_reference?: string;
    payments?: PosPaymentLegInput[];
    keep_table_booked?: boolean;
    discount_type?: "none" | "percent" | "flat";
    discount_value?: number;
    discount_reason?: string;
  }
): Promise<PosSessionResponse> {
  const res = await apiPost<PosSessionResponse>(`/pos/sessions/${sessionId}/settle`, payload);
  return res.data;
}

export async function recordPosReceiptReprint(
  sessionId: string
): Promise<{ session_id: string; print_count: number; is_duplicate: boolean }> {
  const res = await apiPost<{ session_id: string; print_count: number; is_duplicate: boolean }>(
    `/pos/sessions/${sessionId}/reprint`
  );
  return res.data;
}

export async function holdPosOrder(payload: {
  order_type: PosOrderType;
  table_id?: string;
  label?: string;
  customer_name?: string;
  customer_phone?: string;
  notes?: string;
  packaging_charge?: number;
  items: PosHeldOrderItem[];
}): Promise<{ id: string; label: string; held_orders: PosHeldOrder[] }> {
  const res = await apiPost<{ id: string; label: string; held_orders: PosHeldOrder[] }>(
    "/pos/held-orders",
    payload
  );
  return res.data;
}

export async function deletePosHeldOrder(
  id: string
): Promise<{ deleted: boolean; held_orders: PosHeldOrder[] }> {
  const res = await apiDelete<{ deleted: boolean; held_orders: PosHeldOrder[] }>(
    `/pos/held-orders/${id}`
  );
  return res.data;
}

export async function fetchPosFrequentlyOrdered(
  limit: number = 50
): Promise<PosFrequentlyOrderedItem[]> {
  const res = await apiGet<PosFrequentlyOrderedItem[]>(`/pos/frequently-ordered?limit=${limit}`);
  return res.data;
}

export async function reservePosTable(
  tableId: string,
  payload: {
    reservation_name: string;
    reservation_phone?: string;
    reservation_time?: string;
    reservation_notes?: string;
    reservation_pax?: number;
  }
): Promise<PosTableInfo> {
  const res = await apiPost<PosTableInfo>(`/tables/${tableId}/reserve`, payload);
  return res.data;
}

export async function cancelPosTableReservation(
  tableId: string
): Promise<PosTableInfo> {
  const res = await apiPost<PosTableInfo>(`/tables/${tableId}/cancel-reserve`, {});
  return res.data;
}

export async function checkInPosTableReservation(
  tableId: string
): Promise<PosTableInfo> {
  const res = await apiPost<PosTableInfo>(`/tables/${tableId}/check-in`, {});
  return res.data;
}
