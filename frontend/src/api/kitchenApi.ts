import { apiGet, apiPost } from "./axios";
import type { KitchenOrderCard, KitchenStats } from "../types/kitchen";
import type { RoundStatus } from "../types/round";

const KITCHEN_ENDPOINTS = {
  QUEUE: "/kitchen/queue",
  STATS: "/kitchen/stats",
  ACCEPT: (roundId: string) => `/kitchen/rounds/${roundId}/accept`,
  MARK_PREPARING: (roundId: string) =>
    `/kitchen/rounds/${roundId}/preparing`,
  MARK_READY: (roundId: string) => `/kitchen/rounds/${roundId}/ready`,
  MARK_SERVED: (roundId: string) => `/kitchen/rounds/${roundId}/served`,
  HISTORY: "/kitchen/history",
  BULK_UPDATE: "/kitchen/bulk-update",
} as const;

/**
 * Get all orders currently in kitchen queue
 */
export async function getKitchenQueue(filters?: {
  status_filter?: string[];
  table_id?: string;
}): Promise<KitchenOrderCard[]> {
  const response = await apiGet<KitchenOrderCard[]>(
    KITCHEN_ENDPOINTS.QUEUE,
    { ...filters, status_filter: filters?.status_filter?.join(",") }
  );
  return response.data;
}

/**
 * Get kitchen statistics for the current business day
 */
export async function getKitchenStats(): Promise<KitchenStats> {
  const response = await apiGet<KitchenStats>(KITCHEN_ENDPOINTS.STATS);
  return response.data;
}

/**
 * Kitchen accepts a queued order round
 */
export async function acceptRound(roundId: string): Promise<{ success: boolean }> {
  const response = await apiPost<{ success: boolean }>(
    KITCHEN_ENDPOINTS.ACCEPT(roundId)
  );
  return response.data;
}

/**
 * Mark round as currently being prepared
 */
export async function markPreparing(
  roundId: string
): Promise<{ success: boolean }> {
  const response = await apiPost<{ success: boolean }>(
    KITCHEN_ENDPOINTS.MARK_PREPARING(roundId)
  );
  return response.data;
}

/**
 * Mark round as ready for serving
 */
export async function markReady(
  roundId: string
): Promise<{ success: boolean }> {
  const response = await apiPost<{ success: boolean }>(
    KITCHEN_ENDPOINTS.MARK_READY(roundId)
  );
  return response.data;
}

/**
 * Mark round as served by waiter
 */
export async function markServed(
  roundId: string
): Promise<{ success: boolean }> {
  const response = await apiPost<{ success: boolean }>(
    KITCHEN_ENDPOINTS.MARK_SERVED(roundId)
  );
  return response.data;
}

/**
 * Get kitchen order history (served rounds)
 */
export async function getKitchenHistory(filters?: {
  business_date?: string;
  table_id?: string;
  limit?: number;
}): Promise<KitchenOrderCard[]> {
  const response = await apiGet<KitchenOrderCard[]>(
    KITCHEN_ENDPOINTS.HISTORY,
    filters
  );
  return response.data;
}

/**
 * Bulk status update for multiple rounds
 */
export async function bulkUpdateRoundStatus(
  updates: { round_id: string; status: RoundStatus }[]
): Promise<{ updated_count: number }> {
  const response = await apiPost<{ updated_count: number }>(
    KITCHEN_ENDPOINTS.BULK_UPDATE,
    { updates }
  );
  return response.data;
}