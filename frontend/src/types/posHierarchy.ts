// src/types/posHierarchy.ts
/**
 * Data structures for the 6-Step Hierarchical POS Menu system.
 * Strictly local, offline-first, type-safe.
 */

export interface MenuItemVariant {
  id: string;
  name: string; // e.g. "Half Plate", "Full Plate", "Family Pack", "Medium", "1 Piece"
  price: number; // e.g. 120, 220, 399
  is_default?: boolean;
}

export interface HierarchicalFoodItem {
  id: string;
  busy_item_id?: string;
  name: string;
  category: string; // Main category name, e.g. "Chicken"
  subcategory: string; // Subcategory name, e.g. "Biryani"
  description: string;
  price: number; // Base starting price
  is_vegetarian: boolean;
  image_url: string; // Local /images/food/... path
  is_available: boolean;
  tax_rate: number;
  discount: number;
  variants: MenuItemVariant[];
  is_popular?: boolean;
}

export interface HierarchicalSubcategory {
  id: string;
  name: string;
  image_url: string;
  description?: string;
  item_count?: number;
}

export interface HierarchicalCategory {
  id: string;
  name: string;
  image_url: string;
  subcategories: HierarchicalSubcategory[];
}

export type MenuHierarchyLevel =
  | "MAIN_CATEGORIES" // Step 1
  | "SUBCATEGORIES" // Step 2
  | "FOOD_ITEMS" // Step 3
  | "VARIANT_SELECTION"; // Step 4
