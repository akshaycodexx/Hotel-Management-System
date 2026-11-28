// src/api/reportApi.ts
import { apiGet, apiPost } from "./axios";
import type {
  DateRange,
  ReportFilter,
  AuditLogEntry,
  PaginatedRequest,
} from "../types";

// ─── Endpoints ───────────────────────────────────────────────────────────────

const REPORT_ENDPOINTS = {
  DAILY_SALES:         "/reports/daily-sales",
  TABLE_UTILIZATION:   "/reports/table-utilization",
  ITEM_POPULARITY:     "/reports/item-popularity",
  ROUND_ANALYTICS:     "/reports/round-analytics",
  PAYMENT_BREAKDOWN:   "/reports/payment-breakdown",
  REJECTION_REPORT:    "/reports/rejections",
  KITCHEN_PERFORMANCE: "/reports/kitchen-performance",
  BUSY_RECONCILIATION: "/reports/busy-reconciliation",
  SESSION_DURATION:    "/reports/session-duration",
  AUDIT_LOGS:          "/audit-logs",
  DASHBOARD_STATS:     "/reports/dashboard-stats",
  DASHBOARD_ANALYTICS: "/reports/dashboard-analytics",
  EXPORT:              "/reports/export",
} as const;

// ─── Types ───────────────────────────────────────────────────────────────────

export interface DailySalesReport {
  date: string;
  total_revenue: number;
  total_sessions: number;
  total_rounds: number;
  avg_order_value: number;
  peak_hour: string;
  revenue_by_category: Record<string, number>;
  hourly_breakdown: { hour: number; revenue: number; sessions: number }[];
}

export interface TableUtilizationReport {
  table_id: string;
  table_code: string;
  table_name: string;
  total_sessions: number;
  total_hours_occupied: number;
  utilization_rate: number;
  session_share?: number;
  avg_session_duration_minutes: number;
  revenue_generated: number;
}

export interface ItemPopularityReport {
  busy_item_id: string;
  item_name: string;
  category: string;
  total_ordered: number;
  total_revenue: number;
  order_frequency: number;
  avg_quantity_per_order: number;
  rank: number;
}

export interface KitchenPerformanceReport {
  date: string;
  total_rounds_prepared: number;
  avg_preparation_time_minutes: number;
  min_preparation_time_minutes: number;
  max_preparation_time_minutes: number;
  rounds_within_target: number;
  rounds_exceeded_target: number;
  performance_rate: number;
}

export interface DashboardStats {
  active_sessions: number;
  tables_occupied: number;
  total_tables: number;
  pending_approvals: number;
  todays_revenue: number;
  todays_sessions: number;
  avg_session_duration_minutes: number;
  kitchen_queue_count: number;
  todays_rounds: number;
  payment_pending_count: number;
}

export interface PaymentBreakdownReport {
  total_amount: number;
  breakdown: {
    method: string;
    count: number;
    amount: number;
    percentage: number;
  }[];
}

export interface RejectionReport {
  total_rejections: number;
  by_reason: { reason: string; count: number; percentage: number }[];
  by_table: { table_code: string; rejection_count: number }[];
}

export interface BusyReconciliationReport {
  date: string;
  local_total: number;
  busy_total: number;
  discrepancy: number;
  sessions_with_issues: {
    session_code: string;
    local_total: number;
    busy_total: number;
    difference: number;
  }[];
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

const toNum = (v: unknown, fallback = 0): number => {
  if (typeof v === "number") return Number.isFinite(v) ? v : fallback;
  if (typeof v === "string") {
    const n = parseFloat(v);
    return Number.isFinite(n) ? n : fallback;
  }
  return fallback;
};

/**
 * Extract array data from any of these shapes:
 *   { data: [...] }
 *   { data: { items: [...] } }
 *   { data: { data: [...] } }
 *   { data: { <key>: [...] } }
 *   [...]
 */
function extractArray<T>(response: any, ...keys: string[]): T[] {
  if (Array.isArray(response)) return response;
  if (Array.isArray(response?.data)) return response.data;

  for (const k of keys) {
    if (Array.isArray(response?.data?.[k])) return response.data[k];
    if (Array.isArray(response?.[k])) return response[k];
  }

  // Handle double-nested { data: { data: [...] } }
  if (Array.isArray(response?.data?.data)) return response.data.data;

  return [];
}

/** Extract a total count from various shapes. */
function extractTotal(response: any, fallback = 0): number {
  return (
    toNum(response?.meta?.total, NaN) ||
    toNum(response?.data?.total, NaN) ||
    toNum(response?.data?.meta?.total, NaN) ||
    toNum(response?.total, NaN) ||
    fallback
  );
}

/** Extract the object from response.data (or response itself as fallback). */
function extractObject(response: any): any {
  return response?.data ?? response ?? {};
}

// ─── Dashboard ───────────────────────────────────────────────────────────────

/**
 * Get dashboard statistics.
 * Returns safe defaults if API fails.
 */
export async function getDashboardStats(): Promise<DashboardStats> {
  try {
    const response = await apiGet<any>(REPORT_ENDPOINTS.DASHBOARD_STATS);

    // Check for backend-level failure
    if (response?.success === false) {
      throw new Error(response?.message || "Dashboard stats service failed");
    }

    const d = extractObject(response);

    return {
      active_sessions:              toNum(d.active_sessions),
      todays_sessions:              toNum(d.todays_sessions),
      tables_occupied:              toNum(d.tables_occupied),
      total_tables:                 toNum(d.total_tables),
      pending_approvals:            toNum(d.pending_approvals),
      todays_revenue:               toNum(d.todays_revenue),
      kitchen_queue_count:          toNum(d.kitchen_queue_count),
      avg_session_duration_minutes: toNum(d.avg_session_duration_minutes),
      todays_rounds:                toNum(d.todays_rounds),
      payment_pending_count:        toNum(d.payment_pending_count),
    };
  } catch (err) {
    console.warn("getDashboardStats failed:", err);
    throw err; // Let caller decide what to do (Dashboard.tsx has fallback)
  }
}

// ─── Reports ─────────────────────────────────────────────────────────────────

export async function getDailySalesReport(
  filters: ReportFilter
): Promise<DailySalesReport[]> {
  try {
    const response = await apiGet<any>(REPORT_ENDPOINTS.DAILY_SALES, filters);
    return extractArray<DailySalesReport>(response, "reports", "sales");
  } catch (err) {
    console.warn("getDailySalesReport failed:", err);
    throw err;
  }
}

export async function getTableUtilizationReport(
  filters: DateRange
): Promise<TableUtilizationReport[]> {
  try {
    const response = await apiGet<any>(REPORT_ENDPOINTS.TABLE_UTILIZATION, filters);
    return extractArray<TableUtilizationReport>(response, "reports", "tables");
  } catch (err) {
    console.warn("getTableUtilizationReport failed:", err);
    throw err;
  }
}

export async function getItemPopularityReport(
  filters: DateRange & { category?: string; limit?: number }
): Promise<ItemPopularityReport[]> {
  try {
    const response = await apiGet<any>(REPORT_ENDPOINTS.ITEM_POPULARITY, filters);
    return extractArray<ItemPopularityReport>(response, "reports", "items");
  } catch (err) {
    console.warn("getItemPopularityReport failed:", err);
    throw err;
  }
}

export async function getKitchenPerformanceReport(
  filters: DateRange
): Promise<KitchenPerformanceReport[]> {
  try {
    const response = await apiGet<any>(REPORT_ENDPOINTS.KITCHEN_PERFORMANCE, filters);
    return extractArray<KitchenPerformanceReport>(response, "reports", "performance");
  } catch (err) {
    console.warn("getKitchenPerformanceReport failed:", err);
    throw err;
  }
}

export async function getPaymentBreakdownReport(
  filters: DateRange
): Promise<PaymentBreakdownReport> {
  try {
    const response = await apiGet<any>(REPORT_ENDPOINTS.PAYMENT_BREAKDOWN, filters);
    const d = extractObject(response);

    return {
      total_amount: toNum(d.total_amount),
      breakdown: Array.isArray(d.breakdown)
        ? d.breakdown.map((b: any) => ({
            method:     String(b.method || "Unknown"),
            count:      toNum(b.count),
            amount:     toNum(b.amount),
            percentage: toNum(b.percentage),
          }))
        : [],
    };
  } catch (err) {
    console.warn("getPaymentBreakdownReport failed:", err);
    return { total_amount: 0, breakdown: [] };
  }
}

export async function getRejectionReport(
  filters: DateRange
): Promise<RejectionReport> {
  try {
    const response = await apiGet<any>(REPORT_ENDPOINTS.REJECTION_REPORT, filters);
    const d = extractObject(response);

    return {
      total_rejections: toNum(d.total_rejections),
      by_reason: Array.isArray(d.by_reason)
        ? d.by_reason.map((r: any) => ({
            reason:     String(r.reason || "Unknown"),
            count:      toNum(r.count),
            percentage: toNum(r.percentage),
          }))
        : [],
      by_table: Array.isArray(d.by_table)
        ? d.by_table.map((t: any) => ({
            table_code:      String(t.table_code || ""),
            rejection_count: toNum(t.rejection_count),
          }))
        : [],
    };
  } catch (err) {
    console.warn("getRejectionReport failed:", err);
    return { total_rejections: 0, by_reason: [], by_table: [] };
  }
}

export async function getBusyReconciliationReport(
  date: string
): Promise<BusyReconciliationReport> {
  try {
    const response = await apiGet<any>(REPORT_ENDPOINTS.BUSY_RECONCILIATION, {
      date,
    });
    const d = extractObject(response);

    return {
      date:         String(d.date || date),
      local_total:  toNum(d.local_total),
      busy_total:   toNum(d.busy_total),
      discrepancy:  toNum(d.discrepancy),
      sessions_with_issues: Array.isArray(d.sessions_with_issues)
        ? d.sessions_with_issues.map((s: any) => ({
            session_code: String(s.session_code || ""),
            local_total:  toNum(s.local_total),
            busy_total:   toNum(s.busy_total),
            difference:   toNum(s.difference),
          }))
        : [],
    };
  } catch (err) {
    console.warn("getBusyReconciliationReport failed:", err);
    return {
      date,
      local_total: 0,
      busy_total: 0,
      discrepancy: 0,
      sessions_with_issues: [],
    };
  }
}

// ─── Audit Logs ──────────────────────────────────────────────────────────────

/**
 * Get audit logs with filters.
 * ✅ ALWAYS returns { logs: [], total: 0 } even on API failure — never undefined.
 */
export async function getAuditLogs(
  filters?: {
    event_type?: string;
    session_id?: string;
    performed_by?: string;
    date_from?: string;
    date_to?: string;
  },
  pagination?: PaginatedRequest
): Promise<{ logs: AuditLogEntry[]; total: number }> {
  try {
    const params: Record<string, unknown> = { ...filters, ...pagination };

    // Remove undefined/empty params so they don't clutter query string
    Object.keys(params).forEach((k) => {
      if (params[k] === undefined || params[k] === null || params[k] === "") {
        delete params[k];
      }
    });

    const response = await apiGet<any>(REPORT_ENDPOINTS.AUDIT_LOGS, params);

    // Check for backend-level failure
    if (response?.success === false) {
      console.warn("Audit logs API returned success:false:", response?.message);
      return { logs: [], total: 0 };
    }

    // Extract logs — handle multiple shapes
    const logs = extractArray<AuditLogEntry>(response, "logs", "items", "entries");
    const total = extractTotal(response, logs.length);

    return { logs, total };
  } catch (err) {
    console.warn("getAuditLogs failed:", err);
    // ✅ ALWAYS return safe shape — never let caller receive undefined
    return { logs: [], total: 0 };
  }
}

// ─── Export ──────────────────────────────────────────────────────────────────

export async function exportReport(payload: {
  report_type: string;
  format: "csv" | "pdf";
  filters: ReportFilter;
}): Promise<{ download_url: string; filename: string }> {
  try {
    const response = await apiPost<any>(REPORT_ENDPOINTS.EXPORT, payload);
    const d = extractObject(response);

    return {
      download_url: String(d.download_url || ""),
      filename:     String(d.filename || "report"),
    };
  } catch (err) {
    console.warn("exportReport failed:", err);
    throw err; // caller handles; download without URL is meaningless
  }
}

// ─── Structured CA-Grade Billing & History Excel Export ──────────────────────

export interface BillingExportFilters {
  date?: string;
  date_from?: string;
  date_to?: string;
  month?: string | number;
  year?: string | number;
  time_from?: string;
  time_to?: string;
  source?: "ALL" | "POS" | "QR";
  order_type?: string;
  payment_method?: string;
  payment_status?: string;
  search?: string;
}

export interface BillingExportBillRow {
  sno: number;
  date: string;
  time: string;
  bill_no: string;
  token: string;
  source: string;
  order_type: string;
  table: string;
  customer_name: string;
  customer_phone: string;
  cashier_name: string;
  total_qty: number;
  subtotal: number;
  discount: number;
  discount_reason: string;
  cgst: number;
  sgst: number;
  gst_total: number;
  packaging: number;
  grand_total: number;
  payment_status: string;
  payment_method: string;
  payment_ref: string;
  print_count: number;
}

export interface BillingExportResponse {
  meta: {
    restaurant: {
      name: string;
      address: string;
      phone: string;
      gst: string;
    };
    exported_by: string;
    exported_role: string;
    exported_at: string;
    filters_label: string;
    total_bills: number;
    truncated: boolean;
    include_audit: boolean;
  };
  summary: {
    total_bills: number;
    paid_bills: number;
    unpaid_bills: number;
    refunded_waived_bills: number;
    total_items_sold: number;
    gross_subtotal: number;
    total_discount: number;
    taxable_value: number;
    total_cgst: number;
    total_sgst: number;
    total_gst: number;
    total_packaging: number;
    net_grand_total: number;
    paid_revenue: number;
    unpaid_amount: number;
    avg_bill_value: number;
  };
  gst_slabs: Array<{
    gst_rate: number;
    slab_label: string;
    taxable_value: number;
    cgst: number;
    sgst: number;
    total_tax: number;
  }>;
  payment_breakdown: Array<{
    method: string;
    bills: number;
    amount: number;
    share_pct: number;
  }>;
  source_breakdown: Array<{
    source: string;
    bills: number;
    amount: number;
  }>;
  order_type_breakdown: Array<{
    order_type: string;
    bills: number;
    amount: number;
  }>;
  bills: BillingExportBillRow[];
  items_summary: Array<{
    item_code: string;
    item_name: string;
    category: string;
    total_qty: number;
    avg_rate: number;
    gross_sales: number;
    share_pct: number;
  }>;
  items_register: Array<{
    date: string;
    time: string;
    bill_no: string;
    token_or_table: string;
    order_type: string;
    item_code: string;
    item_name: string;
    category: string;
    quantity: number;
    unit_price: number;
    line_total: number;
    item_notes: string;
  }>;
  daily_breakdown: Array<{
    date: string;
    bills: number;
    paid_bills: number;
    cash: number;
    upi: number;
    card: number;
    discount: number;
    gst: number;
    total_revenue: number;
  }>;
  hourly_breakdown: Array<{
    hour: number;
    hour_slot: string;
    bills: number;
    items_qty: number;
    revenue: number;
  }>;
  cashier_collection: Array<{
    cashier_name: string;
    bills: number;
    cash: number;
    upi: number;
    card: number;
    total_collected: number;
    discounts_given: number;
    reprints: number;
  }>;
  audit_events: Array<{
    date_time: string;
    event_type: string;
    bill_no: string;
    performed_by: string;
    details: string;
  }>;
}

export async function fetchBillingExportData(
  filters: BillingExportFilters = {}
): Promise<BillingExportResponse> {
  const cleanParams: Record<string, string | number> = {};
  Object.entries(filters).forEach(([k, v]) => {
    if (v !== undefined && v !== null && String(v).trim() !== "") {
      cleanParams[k] = v as string | number;
    }
  });
  const res = await apiGet<BillingExportResponse>("/reports/billing-export", cleanParams);
  return res.data;
}

export interface DashboardAnalytics {
  period: "today" | "7d" | "30d" | "monthly";
  kpis: {
    period: string;
    start_date: string;
    end_date: string;
    total_revenue: number;
    total_orders: number;
    avg_order_value: number;
    top_category: string;
    top_item: string;
  };
  sales_trend: {
    label: string;
    date?: string;
    hour?: number;
    month_key?: string;
    revenue: number;
    orders: number;
    avg_order_value: number;
    customers?: number;
  }[];
  top_items: {
    item_name: string;
    category: string;
    is_veg: number;
    total_quantity: number;
    total_revenue: number;
  }[];
  category_distribution: {
    name: string;
    revenue: number;
    quantity: number;
    percentage: number;
  }[];
  hourly_rush: {
    hour: number;
    hour_label: string;
    orders: number;
    revenue: number;
    is_peak: boolean;
    peak_title: string;
  }[];
  monthly_users: {
    month: string;
    month_key: string;
    total_diners: number;
    unique_customers: number;
    repeat_diners: number;
    revenue: number;
  }[];
  payment_modes: {
    name: string;
    count: number;
    amount: number;
    percentage: number;
  }[];
  order_channels: {
    name: string;
    count: number;
    amount: number;
    percentage: number;
  }[];
}

export async function getDashboardAnalytics(
  period: "today" | "7d" | "30d" | "monthly" | "custom" = "7d",
  fromDate?: string,
  toDate?: string
): Promise<DashboardAnalytics> {
  const params: Record<string, string> = { period };
  if (fromDate) params.from_date = fromDate;
  if (toDate) params.to_date = toDate;
  const res = await apiGet<DashboardAnalytics>(REPORT_ENDPOINTS.DASHBOARD_ANALYTICS, params);
  return res.data;
}
