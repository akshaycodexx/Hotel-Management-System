// src/types/menu.ts

export type SpiceLevel = "mild" | "medium" | "hot" | "extra_hot";

export interface MenuItem {
  id: number;
  busy_item_id: string;
  name: string;
  category: string;
  price: number;
  is_available?: boolean;

  // Descriptive
  alias?: string;                 // print/short name
  description?: string;
  image_url?: string;
  is_vegetarian?: boolean;
  spice_level?: SpiceLevel;
  preparation_time?: number;      // minutes
  item_code?: string;

  // Units
  unit?: string;                  // primary unit (e.g. "PLATE", "KG")
  alt_unit?: string;              // secondary unit (e.g. "PC")

  // Inventory
  is_service?: boolean;           // true = no stock tracking
  stock_quantity?: number;
  reorder_level?: number;

  // Pricing extras
  tax_rate?: number;              // %, e.g. 5, 18 (GST %)
  gst_rate?: number;              // Alias or legacy mapping if needed
  discount_percent?: number;      // %, e.g. 15, 10 (Discount %)
  discount?: number;              // %, e.g. 10 (may arrive as string from API)

  // Timestamps
  created_at?: string;
  updated_at?: string;
}

export interface MenuCategory {
  id: string;
  name: string;
  display_name: string;
  icon?: string;
  sort_order: number;
  item_count: number;
  active_item_count?: number;
  color?: string;
  busy_group_code?: string;
}

export interface MenuState {
  items: MenuItem[];
  categories: MenuCategory[];
  selectedCategory: string | null;
  searchQuery: string;
  isLoading: boolean;
  lastSyncedAt: string | null;
  error: string | null;
  isSyncing: boolean;
}

export interface MenuFilters {
  category?: string;
  search?: string;
  vegetarian_only?: boolean;
  available_only?: boolean;
  in_stock?: boolean;
  price_min?: number;
  price_max?: number;
  table_id?: string;
  tenant_id?: string;
}

/**
 * Helper to reliably test if an item is a service item (no stock tracking).
 * Crucial: MySQL / PDO may return "0" (string) or 0 (int) or false, which JavaScript
 * Boolean("0") evaluates to TRUE. Only explicitly truthy values should be true.
 */
export function isServiceItem(item: any): boolean {
  if (!item) return false;
  const val = item.is_service ?? item.busy_is_service;
  return val === true || val === 1 || val === "1" || val === "true";
}
