// src/store/slices/cartSlice.ts
import { createSlice, type PayloadAction } from "@reduxjs/toolkit";
import type { CartState, CartItem } from "../../types/round";
import type { MenuItem } from "../../types/menu";
import { isServiceItem } from "../../types/menu";
import { toNumber } from "../../utils/formatters";

export const MAX_ITEM_QUANTITY = 50;

const initialState: CartState = {
  items: [],
  specialInstructions: "",
  isSubmitting: false,
  error: null,
};

// ─── Helpers ─────────────────────────────────────────────────────────────────

/**
 * Coerce any incoming rate into a WHOLE percentage number.
 *   18       → 18
 *   "18"     → 18
 *   0.18     → 18   (treat 0 < n < 1 as fraction, promote to %)
 *   null/NaN → 0
 *
 * Single source of truth for rate normalization — UI and calc code can always
 * assume `tax_rate` / `discount_percent` are whole %.
 */
function normalizeRate(v: unknown): number {
  const n = toNumber(v);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return n < 1 ? n * 100 : n;
}

/**
 * Pick the first non-empty rate from a list of candidate field names.
 * Handles backends that use either `tax_rate` or `gst_rate`, etc.
 */
function pickRate(source: any, keys: string[]): number {
  for (const k of keys) {
    const v = source?.[k];
    if (v !== undefined && v !== null && v !== "") {
      return normalizeRate(v);
    }
  }
  return 0;
}

/**
 * Recompute derived amounts (discount, tax, line_total) for a cart item.
 *
 * Formula:
 *   gross            = qty × unit_price
 *   discount_amount  = gross × discount_percent / 100
 *   net              = gross − discount_amount
 *   tax_amount       = net × tax_rate / 100
 *   line_total       = net + tax_amount        ← includes tax
 *
 * Assumes tax_rate and discount_percent are stored as WHOLE percentages.
 * Persists normalized rates back so UI shows "18%" (never "0.18").
 */
function recomputeItem(item: CartItem): void {
  const qty         = toNumber(item.quantity);
  const price       = toNumber(item.unit_price);
  const discountPct = normalizeRate(item.discount_percent);
  const taxPct      = normalizeRate(item.tax_rate);

  // Persist normalized rates
  item.discount_percent = discountPct;
  item.tax_rate         = taxPct;

  const gross            = qty * price;
  const discountAmount   = (gross * discountPct) / 100;
  const netAfterDiscount = gross - discountAmount;
  const taxAmount        = (netAfterDiscount * taxPct) / 100;

  item.discount_amount = parseFloat(discountAmount.toFixed(2));
  item.tax_amount      = parseFloat(taxAmount.toFixed(2));
  item.line_total      = parseFloat((netAfterDiscount + taxAmount).toFixed(2));
}

/**
 * Build a fresh CartItem from a MenuItem, honoring alternate field names.
 */
function makeCartItem(menuItem: MenuItem, quantity = 1): CartItem {
  const newItem: CartItem = {
    busy_item_id:     String(menuItem.busy_item_id || (menuItem as any).id || "").trim(),
    item_name:        menuItem.name || "Item",
    item_category:    menuItem.category || "General",
    unit_price:       toNumber(menuItem.price),
    quantity,
    line_total:       0,
    item_notes:       "",
    is_vegetarian:    menuItem.is_vegetarian,
    image_url:        menuItem.image_url,
    unit:             (menuItem as any).alt_unit || menuItem.unit,
    tax_rate:         pickRate(menuItem, ["tax_rate", "gst_rate"]),
    discount_percent: pickRate(menuItem, ["discount_percent", "discount"]),
    discount_amount:  0,
    tax_amount:       0,
    stock_quantity:   toNumber(menuItem.stock_quantity ?? 0),
    is_service:       isServiceItem(menuItem),
    menuItem,
  };
  recomputeItem(newItem);
  return newItem;
}

// ─── Slice ───────────────────────────────────────────────────────────────────

const cartSlice = createSlice({
  name: "cart",
  initialState,
  reducers: {
    /**
     * Add a menu item. Increments qty if it already exists (up to MAX_ITEM_QUANTITY = 50).
     * Also refreshes rates from the menu item (in case menu master changed).
     */
    addItem: (state, action: PayloadAction<MenuItem>) => {
      const menuItem = action.payload;
      const targetId = String(menuItem.busy_item_id || (menuItem as any).id || "").trim();
      if (!targetId) return;

      const existingIndex = state.items.findIndex(
        (item) => String(item.busy_item_id || "").trim() === targetId
      );

      if (existingIndex >= 0) {
        const existing = state.items[existingIndex];
        const currentQty = toNumber(existing.quantity);
        if (currentQty >= MAX_ITEM_QUANTITY) {
          return;
        }
        existing.quantity         = currentQty + 1;
        existing.unit_price       = toNumber(menuItem.price);
        existing.tax_rate         = pickRate(menuItem, ["tax_rate", "gst_rate"]);
        existing.discount_percent = pickRate(menuItem, ["discount_percent", "discount"]);
        recomputeItem(existing);
      } else {
        state.items.push(makeCartItem(menuItem, 1));
      }
    },

    /**
     * Decrement qty by 1. Removes item if qty hits 0.
     */
    removeItem: (state, action: PayloadAction<string>) => {
      const targetId = String(action.payload || "").trim();
      const existingIndex = state.items.findIndex(
        (item) => String(item.busy_item_id || "").trim() === targetId
      );
      if (existingIndex >= 0) {
        const existing = state.items[existingIndex];
        const qty = toNumber(existing.quantity);
        if (qty > 1) {
          existing.quantity = qty - 1;
          recomputeItem(existing);
        } else {
          state.items.splice(existingIndex, 1);
        }
      }
    },

    /**
     * Fully remove an item regardless of quantity.
     */
    deleteItem: (state, action: PayloadAction<string>) => {
      const targetId = String(action.payload || "").trim();
      state.items = state.items.filter(
        (item) => String(item.busy_item_id || "").trim() !== targetId
      );
    },

    /**
     * Set an exact quantity for an item (clamped between 1 and MAX_ITEM_QUANTITY).
     */
    setItemQuantity: (
      state,
      action: PayloadAction<{ busy_item_id: string; quantity: number }>
    ) => {
      const targetId = String(action.payload.busy_item_id || "").trim();
      const requestedQty = toNumber(action.payload.quantity);
      const existingIndex = state.items.findIndex(
        (item) => String(item.busy_item_id || "").trim() === targetId
      );
      if (existingIndex >= 0) {
        const item = state.items[existingIndex];
        if (requestedQty <= 0) {
          state.items.splice(existingIndex, 1);
        } else {
          item.quantity = Math.min(requestedQty, MAX_ITEM_QUANTITY);
          recomputeItem(item);
        }
      }
    },

    /**
     * Update per-item note.
     */
    updateItemNotes: (
      state,
      action: PayloadAction<{ busy_item_id: string; notes: string }>
    ) => {
      const targetId = String(action.payload.busy_item_id || "").trim();
      const existingIndex = state.items.findIndex(
        (item) => String(item.busy_item_id || "").trim() === targetId
      );
      if (existingIndex >= 0) {
        state.items[existingIndex].item_notes = action.payload.notes;
      }
    },

    setSpecialInstructions: (state, action: PayloadAction<string>) => {
      state.specialInstructions = action.payload;
    },

    clearCart: (state) => {
      state.items = [];
      state.specialInstructions = "";
      state.error = null;
    },

    setSubmitting: (state, action: PayloadAction<boolean>) => {
      state.isSubmitting = action.payload;
    },

    setCartError: (state, action: PayloadAction<string | null>) => {
      state.error = action.payload;
    },

    /**
     * One-shot recompute — useful after loading persisted cart state that
     * predates the current pricing formula.
     */
    recomputeAll: (state) => {
      state.items.forEach(recomputeItem);
    },
  },
});

export const {
  addItem,
  removeItem,
  deleteItem,
  setItemQuantity,
  updateItemNotes,
  setSpecialInstructions,
  clearCart,
  setSubmitting,
  setCartError,
  recomputeAll,
} = cartSlice.actions;

export default cartSlice.reducer;