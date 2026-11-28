import { apiGet, apiPost, apiPut, apiDelete } from "./axios";
import type { MenuItem, MenuCategory, MenuFilters } from "../types/menu";
import type { PaginatedRequest } from "../types";

const MENU_ENDPOINTS = {
  ITEMS: "/menu/items",
  CATEGORIES: "/menu/categories",
  ITEM_DETAIL: (id: string | number) => `/menu/items/${id}`,
  SYNC: "/menu/sync",
  SYNC_STATUS: "/menu/sync/status",
  SEARCH: "/menu/search",
  AVAILABILITY: "/menu/availability",
} as const;

/**
 * Fetch all available menu items with optional filters
 */
export async function getMenuItems(
  filters?: MenuFilters,
  pagination?: PaginatedRequest
): Promise<{ items: MenuItem[]; total: number }> {
  const params = {
    ...filters,
    ...pagination,
  };

  const response = await apiGet<{ items: MenuItem[]; total: number }>(
    MENU_ENDPOINTS.ITEMS,
    params
  );
  return response.data;
}

/**
 * Fetch all menu categories
 */
export async function getMenuCategories(params?: { table_id?: string; tenant_id?: string }): Promise<MenuCategory[]> {
  const response = await apiGet<MenuCategory[]>(MENU_ENDPOINTS.CATEGORIES, params as Record<string, unknown>);
  return response.data;
}

/**
 * Create a new menu item manually
 */
export async function createMenuItem(data: Partial<MenuItem>): Promise<MenuItem> {
  const response = await apiPost<MenuItem>(MENU_ENDPOINTS.ITEMS, data);
  return response.data;
}

/**
 * Update an existing menu item manually
 */
export async function updateMenuItem(id: string | number, data: Partial<MenuItem>): Promise<MenuItem> {
  const response = await apiPut<MenuItem>(MENU_ENDPOINTS.ITEM_DETAIL(id), data);
  return response.data;
}

/**
 * Delete a menu item manually
 */
export async function deleteMenuItem(id: string | number): Promise<void> {
  await apiDelete(MENU_ENDPOINTS.ITEM_DETAIL(id));
}

/**
 * Create a new menu category manually
 */
export async function createMenuCategory(data: Partial<MenuCategory> & { image_url?: string }): Promise<MenuCategory> {
  const response = await apiPost<MenuCategory>(MENU_ENDPOINTS.CATEGORIES, data);
  return response.data;
}

/**
 * Update an existing menu category manually
 */
export async function updateMenuCategory(id: string, data: Partial<MenuCategory> & { image_url?: string }): Promise<MenuCategory> {
  const response = await apiPut<MenuCategory>(`${MENU_ENDPOINTS.CATEGORIES}/${id}`, data);
  return response.data;
}

/**
 * Delete a menu category manually
 */
export async function deleteMenuCategory(id: string): Promise<void> {
  await apiDelete(`${MENU_ENDPOINTS.CATEGORIES}/${id}`);
}

/**
 * Get a single menu item by ID
 */
export async function getMenuItemById(itemId: string): Promise<MenuItem> {
  const response = await apiGet<MenuItem>(MENU_ENDPOINTS.ITEM_DETAIL(itemId));
  return response.data;
}

/**
 * Search menu items by query
 */
export async function searchMenuItems(
  query: string,
  filters?: Omit<MenuFilters, "search">
): Promise<MenuItem[]> {
  const params = { query, ...filters };
  const response = await apiGet<MenuItem[]>(
    MENU_ENDPOINTS.SEARCH,
    params
  );
  return response.data;
}

/**
 * Trigger a sync with BUSY stock master
 */
export async function triggerBusyMenuSync(): Promise<{
  synced_count: number;
  updated_count: number;
  removed_count: number;
  synced_at: string;
}> {
  const response = await apiPost<{
    synced_count: number;
    updated_count: number;
    removed_count: number;
    synced_at: string;
  }>(MENU_ENDPOINTS.SYNC);
  return response.data;
}

/**
 * Get the last sync status
 */
export async function getSyncStatus(): Promise<{
  last_synced_at: string | null;
  sync_status: "idle" | "syncing" | "success" | "failed";
  error_message?: string;
  item_count: number;
}> {
  const response = await apiGet<{
    last_synced_at: string | null;
    sync_status: "idle" | "syncing" | "success" | "failed";
    error_message?: string;
    item_count: number;
  }>(MENU_ENDPOINTS.SYNC_STATUS);
  return response.data;
}

/**
 * Bulk update item availability
 */
export async function updateItemAvailability(
  updates: { busy_item_id: string; is_available: boolean }[]
): Promise<{ updated_count: number }> {
  const response = await apiPost<{ updated_count: number }>(
    MENU_ENDPOINTS.AVAILABILITY,
    { updates }
  );
  return response.data;
}