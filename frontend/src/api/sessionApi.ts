import { apiGet, apiPost, apiPatch, apiDelete } from "./axios";
import { STORAGE_KEYS } from "../utils/constants";
import { setLocalStorage } from "../utils/helpers";
import type {
  DiningSession,
  SessionLookupParams,
  CreateSessionPayload,
  TableInfo,
  BillSummary,
  PaymentUpdatePayload,
  CustomerOrderHistoryResponse,
} from "../types/session";

const SESSION_ENDPOINTS = {
  LOOKUP: "/sessions/lookup",
  CREATE: "/sessions",
  LIST: "/sessions",
  DETAIL: (id: string) => `/sessions/${id}`,
  BILL: (id: string) => `/sessions/${id}/bill`,
  REQUEST_BILL: (id: string) => `/sessions/${id}/request-bill`,
  PAYMENT: (id: string) => `/sessions/${id}/payment`,
  CLOSE: (id: string) => `/sessions/${id}/close`,
  CANCEL: (id: string) => `/sessions/${id}/cancel`,
  ARCHIVE: (id: string) => `/sessions/${id}/archive`,
  LEAVE: (id: string) => `/sessions/${id}/leave`,
  TABLES: "/tables",
  TABLE_DETAIL: (id: string) => `/tables/${id}`,
  ACTIVE_SESSIONS: "/sessions/active",
  BUSY_SYNC: (id: string) => `/sessions/${id}/busy-sync`,
} as const;

/**
 * Look up an existing active session by table + phone + date
 */
export async function lookupSession(
  params: SessionLookupParams
): Promise<DiningSession | null> {
  try {
    const response = await apiGet<DiningSession | null>(
      SESSION_ENDPOINTS.LOOKUP,
      params
    );
    if (response.data?.session_token) {
      setLocalStorage(STORAGE_KEYS.CUSTOMER_SESSION_TOKEN, response.data.session_token);
    }
    return response.data;
  } catch {
    return null;
  }
}

/**
 * Create a new dining session
 */
export async function createSession(
  payload: CreateSessionPayload
): Promise<DiningSession> {
  const response = await apiPost<DiningSession>(
    SESSION_ENDPOINTS.CREATE,
    payload
  );
  if (response.data?.session_token) {
    setLocalStorage(STORAGE_KEYS.CUSTOMER_SESSION_TOKEN, response.data.session_token);
  }
  return response.data;
}

/**
 * Get a specific session by ID
 */
export async function getSessionById(
  sessionId: string
): Promise<DiningSession> {
  const response = await apiGet<DiningSession>(
    SESSION_ENDPOINTS.DETAIL(sessionId)
  );
  return response.data;
}

/** GET /api/sessions — paginated */
export async function getSessions(filters?: {
  status?: string;
  table_id?: string;
  business_date?: string;
  payment_status?: string;
  search?: string;
}): Promise<{ sessions: DiningSession[]; total: number }> {
  const params = new URLSearchParams();
  if (filters?.status) params.append("status", filters.status);
  if (filters?.table_id) params.append("table_id", filters.table_id);
  if (filters?.business_date) params.append("business_date", filters.business_date);
  if (filters?.payment_status) params.append("payment_status", filters.payment_status);
  if (filters?.search) params.append("search", filters.search);

  const query = params.toString();
  const url = query ? `/sessions?${query}` : "/sessions";
  const response = await apiGet<any>(url);

  // Backend uses Response::paginated → { data: [...], meta: { total, page, per_page } }
  // Handle multiple possible shapes defensively:
  const sessions =
    (Array.isArray(response.data) && response.data) ||     // paginated
    (Array.isArray(response.data?.data) && response.data.data) ||  // nested
    (Array.isArray(response.data?.sessions) && response.data.sessions) || // legacy
    [];

  const total =
    response.meta?.total ??
    response.data?.meta?.total ??
    sessions.length;

  return { sessions, total };
}

/**
 * Get all currently active sessions
 */
/** GET /api/sessions/active */
export async function getActiveSessions(): Promise<DiningSession[]> {
  const response = await apiGet<any>("/sessions/active");
  // Handle both { data: [...] } and raw [...] shapes
  return Array.isArray(response.data) ? response.data : [];
}


function normalizeBill(raw: any): BillSummary {
  return {
    ...raw,
    subtotal:        Number(raw?.subtotal ?? 0),
    discount_amount: Number(raw?.discount_amount ?? 0),
    tax_amount:      Number(raw?.tax_amount ?? 0),
    cgst_amount:     Number(raw?.cgst_amount ?? (raw?.tax_amount ? raw.tax_amount / 2 : 0)),
    sgst_amount:     Number(raw?.sgst_amount ?? (raw?.tax_amount ? raw.tax_amount / 2 : 0)),
    tax_rate:        Number(raw?.tax_rate ?? 0.05),
    net_subtotal:    Number(raw?.net_subtotal ?? 0),
    grand_total:     Number(raw?.grand_total ?? 0),
    items: Array.isArray(raw?.items)
      ? raw.items.map((it: any) => ({
          ...it,
          unit_price: Number(it.unit_price ?? 0),
          quantity:   Number(it.quantity ?? 1),
          line_total: Number(it.line_total ?? 0),
          tax_amount: Number(it.tax_amount ?? 0),
        }))
      : [],
    rounds_breakdown: Array.isArray(raw?.rounds_breakdown)
      ? raw.rounds_breakdown.map((r: any) => ({
          ...r,
          round_number: Number(r.round_number ?? 0),
          items_count:  Number(r.items_count ?? 0),
          round_total:  Number(r.round_total ?? 0),
          items: Array.isArray(r.items)
            ? r.items.map((it: any) => ({
                ...it,
                unit_price: Number(it.unit_price ?? 0),
                quantity:   Number(it.quantity ?? 1),
                line_total: Number(it.line_total ?? 0),
                tax_amount: Number(it.tax_amount ?? 0),
              }))
            : [],
        }))
      : [],
  };
}

export async function getSessionBill(sessionId: string): Promise<BillSummary> {
  const response = await apiGet<any>(`/sessions/${sessionId}/bill`);
  return normalizeBill(response.data);
}

/**
 * Customer requests the final bill
 */
export async function requestBill(sessionId: string): Promise<DiningSession> {
  const response = await apiPost<DiningSession>(
    SESSION_ENDPOINTS.REQUEST_BILL(sessionId)
  );
  return response.data;
}

/**
 * Update payment status (admin/accountant)
 */
export async function updatePayment(
  payload: PaymentUpdatePayload
): Promise<DiningSession> {
  const response = await apiPost<DiningSession>(
    SESSION_ENDPOINTS.PAYMENT(payload.session_id),
    payload
  );
  return response.data;
}

/**
 * Close a dining session after payment
 */
export async function closeSession(
  sessionId: string
): Promise<DiningSession> {
  const response = await apiPost<DiningSession>(
    SESSION_ENDPOINTS.CLOSE(sessionId)
  );
  return response.data;
}

/**
 * Cancel a dining session
 */
export async function cancelSession(
  sessionId: string,
  reason: string
): Promise<DiningSession> {
  const response = await apiPost<DiningSession>(
    SESSION_ENDPOINTS.CANCEL(sessionId),
    { reason }
  );
  return response.data;
}

/**
 * Archive a closed session
 */
export async function archiveSession(
  sessionId: string
): Promise<DiningSession> {
  const response = await apiPost<DiningSession>(
    SESSION_ENDPOINTS.ARCHIVE(sessionId)
  );
  return response.data;
}

/**
 * Customer departs / leaves table. Closes the session and frees the table.
 */
export async function leaveTableSession(
  sessionId: string
): Promise<{ success: boolean; message: string }> {
  try {
    const response = await apiPost<{ success: boolean; message: string }>(
      SESSION_ENDPOINTS.LEAVE(sessionId)
    );
    return response.data;
  } catch (error) {
    console.error("Failed to leave table session:", error);
    return { success: false, message: "Failed to leave table" };
  }
}

/**
 * Get all tables
 */
export async function getTables(filters?: {
  status?: string;
  location?: string;
}): Promise<TableInfo[]> {
  const response = await apiGet<TableInfo[]>(SESSION_ENDPOINTS.TABLES, filters);
  return response.data;
}

/**
 * Get a specific table by ID
 */
export async function getTableById(tableId: string): Promise<TableInfo> {
  const response = await apiGet<TableInfo>(
    SESSION_ENDPOINTS.TABLE_DETAIL(tableId)
  );
  return response.data;
}

/**
 * Update a table's details
 */
export async function updateTable(
  tableId: string,
  data: Partial<TableInfo>
): Promise<TableInfo> {
  const response = await apiPatch<TableInfo>(
    SESSION_ENDPOINTS.TABLE_DETAIL(tableId),
    data
  );
  return response.data;
}

/**
 * Manually trigger BUSY sync for a session
 */
export async function syncSessionToBusy(
  sessionId: string
): Promise<{ synced: boolean; message: string }> {
  const response = await apiPost<{ synced: boolean; message: string }>(
    SESSION_ENDPOINTS.BUSY_SYNC(sessionId)
  );
  return response.data;
}


// Append this to sessionApi.ts

/**
 * Verify session exists on the backend and is active.
 * Throws if the session is missing or closed.
 */
export async function validateSession(
  sessionId: string
): Promise<DiningSession> {
  const response = await apiGet<DiningSession>(
    SESSION_ENDPOINTS.DETAIL(sessionId)
  );
  const session = response.data;
  if (!session) {
    const err = new Error("Session not found") as any;
    err.code = "SESSION_NOT_FOUND";
    err.status = 404;
    throw err;
  }
  const status = String(session.status || "").toLowerCase();
  const validStates = ["active", "created", "billed"];
  if (!validStates.includes(status)) {
    const err = new Error(`Session is ${session.status}, cannot place new orders`) as any;
    err.code = "SESSION_CLOSED";
    err.status = 409;
    throw err;
  }
  return session;
}

/**
 * Fetch customer's active order and complete order history by phone number
 */
export async function getCustomerOrderHistory(
  phone: string
): Promise<CustomerOrderHistoryResponse> {
  const response = await apiGet<CustomerOrderHistoryResponse>(
    "/customer/orders",
    { phone }
  );
  return response.data;
}

/**
 * Delete a past order history entry for a customer
 */
export async function deleteCustomerOrderHistory(
  sessionId: string,
  phone: string
): Promise<boolean> {
  const response = await apiDelete<{ deleted: boolean }>(
    `/customer/orders/${sessionId}?phone=${encodeURIComponent(phone)}`
  );
  return !!response.data?.deleted;
}

/**
 * Clear all past completed order history entries for a customer
 */
export async function clearCustomerOrderHistory(
  phone: string
): Promise<boolean> {
  const response = await apiPost<{ cleared: boolean }>(
    "/customer/orders/clear",
    { phone }
  );
  return !!response.data?.cleared;
}

