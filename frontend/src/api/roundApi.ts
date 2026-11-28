// src/api/roundApi.ts
import { apiGet, apiPost, apiPatch } from "./axios";
import type {
  OrderRound,
  RoundItem,
  LockRoundPayload,
  ApproveRoundPayload,
  RejectRoundPayload,
  UpdateRoundStatusPayload,
} from "../types/round";

// ─── Normalizers ─────────────────────────────────────────────────────────────
// SQL Server via PDO returns decimal/int/bit as strings. Coerce to real types.

function normalizeItem(raw: any): RoundItem {
  return {
    ...raw,
    unit_price: Number(raw.unit_price ?? 0),
    quantity: Number(raw.quantity ?? 0),
    line_total: Number(raw.line_total ?? 0),
    is_vegetarian:
      raw.is_vegetarian != null ? Boolean(Number(raw.is_vegetarian)) : undefined,
  };
}

function normalizeRound(raw: any): OrderRound {
  return {
    ...raw,
    round_number: Number(raw.round_number ?? 0),
    round_subtotal: Number(raw.round_subtotal ?? 0),
    items: Array.isArray(raw.items) ? raw.items.map(normalizeItem) : [],
  };
}

// ─── Customer / Session API ──────────────────────────────────────────────────

/** GET /api/sessions/{sessionId}/rounds */
export async function getSessionRounds(sessionId: string): Promise<OrderRound[]> {
  const response = await apiGet<any[]>(`/sessions/${sessionId}/rounds`);
  return (response.data ?? []).map(normalizeRound);
}

/** GET /api/rounds/{roundId} */
export async function getRoundById(roundId: string): Promise<OrderRound> {
  const response = await apiGet<any>(`/rounds/${roundId}`);
  return normalizeRound(response.data);
}

/** POST /api/rounds/lock */
export async function lockOrderRound(payload: LockRoundPayload): Promise<OrderRound> {
  const response = await apiPost<any>("/rounds/lock", payload);
  return normalizeRound(response.data);
}

// ─── Accountant API ──────────────────────────────────────────────────────────

/**
 * GET /api/rounds/pending
 * Fetch all rounds awaiting accountant approval.
 * Optional filters: table_id, business_date
 */
export async function getPendingApprovalRounds(filters?: {
  table_id?: string;
  business_date?: string;
}): Promise<OrderRound[]> {
  const params = new URLSearchParams();
  if (filters?.table_id) params.append("table_id", filters.table_id);
  if (filters?.business_date) params.append("business_date", filters.business_date);

  const query = params.toString();
  const url = query
    ? `/rounds/pending-approval?${query}`   // ✅ Matches backend route
    : "/rounds/pending-approval";

  const response = await apiGet<any[]>(url);
  return (response.data ?? []).map(normalizeRound);
}

/** POST /api/rounds/{id}/approve */
export async function approveRound(payload: ApproveRoundPayload): Promise<OrderRound> {
  const response = await apiPost<any>(
    `/rounds/${payload.round_id}/approve`,
    { approved_by: payload.approved_by }
  );
  return normalizeRound(response.data);
}

/** POST /api/rounds/{id}/reject */
export async function rejectRound(payload: RejectRoundPayload): Promise<OrderRound> {
  const response = await apiPost<any>(
    `/rounds/${payload.round_id}/reject`,
    {
      rejection_reason: payload.rejection_reason,
      rejection_code: payload.rejection_code,
      rejected_by: payload.rejected_by,
    }
  );
  return normalizeRound(response.data);
}

// ─── Kitchen API ─────────────────────────────────────────────────────────────

/** PATCH /api/rounds/{id}/status */
export async function updateRoundStatus(
  payload: UpdateRoundStatusPayload
): Promise<OrderRound> {
  const response = await apiPatch<any>(
    `/rounds/${payload.round_id}/status`,
    { status: payload.status, updated_by: payload.updated_by }
  );
  return normalizeRound(response.data);
}