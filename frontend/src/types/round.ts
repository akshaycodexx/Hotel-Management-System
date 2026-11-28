// src/types/round.ts

// ─── Round Status (matches dbo.order_rounds.status exactly) ─────────

export type RoundStatus =
  | "Draft"
  | "Locked"
  | "Pending Approval"
  | "Approved"
  | "Rejected"
  | "Kitchen Accepted"
  | "Preparing"
  | "Prepared"
  | "Ready"
  | "Served"
  | "Cancelled";

// ─── Order Item (as stored in dbo.order_items) ─────────────────────

export interface OrderItem {
  id: string;
  round_id: string;
  busy_item_id: string | null;
  item_name: string;
  item_category: string | null;
  unit_price: number;
  quantity: number;
  line_total: number;
  item_notes: string | null;
  is_vegetarian: boolean;
  image_url: string | null;
  created_at: string;
}

// ─── Order Round (as stored in dbo.order_rounds) ───────────────────

export interface OrderRound {
  id: string;
  round_code: string;
  session_id: string;
  round_number: number;
  status: RoundStatus;

  special_instructions: string | null;
  rejection_reason: string | null;
  rejection_code: string | null;
  rejected_by: string | null;
  approved_by: string | null;

  round_subtotal: number;

  // BUSY sync tracking
  busy_sync_status: string | null;
  busy_sync_error: string | null;
  busy_synced_at: string | null;

  // Lifecycle timestamps
  locked_at: string | null;
  approved_at: string | null;
  rejected_at: string | null;
  kitchen_accepted_at: string | null;
  prepared_at: string | null;
  ready_at: string | null;
  served_at: string | null;
  created_at: string;
  updated_at: string;

  // Populated by API (not columns)
  items: OrderItem[];
  item_count?: number;
}

// ─── Cart (client-side only, before locking) ───────────────────────

export interface CartItem {
  busy_item_id: string;
  item_name: string;
  item_category: string;
  unit_price: number;          // MRP before discount
  quantity: number;
  line_total: number;          // = unit_price * qty  (after discount, before tax)

  item_notes?: string;
  is_vegetarian?: boolean;
  image_url?: string;
  unit?: string;

  tax_rate?: number;           // GST %  (e.g. 5)
  discount_percent?: number;   // Discount %  (e.g. 15)
  discount_amount?: number;    // Computed absolute discount
  tax_amount?: number;         // Computed absolute tax

  stock_quantity?: number;     // Available stock from BUSY
  is_service?: boolean;        // true = service item (no stock tracking)

  /** Full menu item reference — client-side only, never sent to API */
  menuItem?: import("./menu").MenuItem;
}

export interface CartState {
  items: CartItem[];
  specialInstructions: string;
  isSubmitting: boolean;
  error: string | null;
}

// ─── Lock Round Payload (sent to backend) ──────────────────────────

/**
 * Exact shape sent to POST /api/rounds/lock.
 * Explicit type (not Omit<CartItem>) so client-only fields never leak.
 */
export interface LockRoundItemPayload {
  busy_item_id: string;
  item_name: string;
  item_category: string;
  unit_price: number;
  quantity: number;
  line_total: number;

  item_notes?: string;
  is_vegetarian?: boolean;
  image_url?: string;

  tax_rate?: number;
  discount_percent?: number;
  discount_amount?: number;
  tax_amount?: number;
}

export interface LockRoundPayload {
  session_id: string;
  items: LockRoundItemPayload[];
  special_instructions?: string;
}

// ─── Rejection ────────────────────────────────────────────────────

export type RoundItem = OrderItem;

export interface ApproveRoundPayload {
  round_id: string;
  approved_by?: string;
}

export interface UpdateRoundStatusPayload {
  round_id: string;
  status: RoundStatus;
  updated_by?: string;
}

export type RejectionCode =
  | "OUT_OF_STOCK"
  | "PRICE_MISMATCH"
  | "INVALID_QUANTITY"
  | "DUPLICATE_ROUND"
  | "CUSTOM";

export interface RejectRoundPayload {
  round_id: string;
  rejection_reason: string;
  rejection_code: RejectionCode;
  rejected_by: string;
}

export const REJECTION_REASONS: Record<RejectionCode, string> = {
  OUT_OF_STOCK:     "One or more items are currently unavailable",
  PRICE_MISMATCH:   "Price discrepancy detected",
  INVALID_QUANTITY: "Quantity exceeds available stock",
  DUPLICATE_ROUND:  "Possible duplicate submission detected",
  CUSTOM:           "Custom reason",
};

// ─── Status → Tailwind color map ──────────────────────────────────

export const ROUND_STATUS_COLORS: Record<RoundStatus, string> = {
  Draft:              "bg-slate-500/20 text-slate-400 border-slate-500/30",
  Locked:             "bg-blue-500/20 text-blue-400 border-blue-500/30",
  "Pending Approval": "bg-amber-500/20 text-amber-400 border-amber-500/30",
  Approved:           "bg-emerald-500/20 text-emerald-400 border-emerald-500/30",
  Rejected:           "bg-red-500/20 text-red-400 border-red-500/30",
  "Kitchen Accepted": "bg-cyan-500/20 text-cyan-400 border-cyan-500/30",
  Preparing:          "bg-orange-500/20 text-orange-400 border-orange-500/30",
  Prepared:           "bg-purple-500/20 text-purple-400 border-purple-500/30",
  Ready:              "bg-lime-500/20 text-lime-400 border-lime-500/30",
  Served:             "bg-teal-500/20 text-teal-400 border-teal-500/30",
  Cancelled:          "bg-red-500/20 text-red-400 border-red-500/30",
};

// ─── Status progression order (for UI stepper) ────────────────────

export const ROUND_STATUS_ORDER: RoundStatus[] = [
  "Draft",
  "Locked",
  "Pending Approval",
  "Approved",
  "Kitchen Accepted",
  "Preparing",
  "Prepared",
  "Ready",
  "Served",
];

// Terminal / active helpers — shared everywhere
export const ACTIVE_ROUND_STATUSES: RoundStatus[] = [
  "Draft",
  "Locked",
  "Pending Approval",
  "Approved",
  "Kitchen Accepted",
  "Preparing",
  "Prepared",
  "Ready",
];

export const TERMINAL_ROUND_STATUSES: RoundStatus[] = [
  "Served",
  "Rejected",
  "Cancelled",
];

// ─── Helpers ──────────────────────────────────────────────────────

/**
 * Strip client-only fields (menuItem, unit) before POSTing a round.
 */
export function toLockRoundItems(cartItems: CartItem[]): LockRoundItemPayload[] {
  return cartItems.map((item) => ({
    busy_item_id:     String(item.busy_item_id || "").trim(),
    item_name:        item.item_name || "Item",
    item_category:    item.item_category || "General",
    unit_price:       Number(item.unit_price) || 0,
    quantity:         Math.max(1, Number(item.quantity) || 1),
    line_total:       Number(item.line_total) || 0,
    item_notes:       item.item_notes || undefined,
    is_vegetarian:    Boolean(item.is_vegetarian),
    image_url:        item.image_url || undefined,
    tax_rate:         Number(item.tax_rate) || 0,
    discount_percent: Number(item.discount_percent) || 0,
    discount_amount:  Number(item.discount_amount) || 0,
    tax_amount:       Number(item.tax_amount) || 0,
  }));
}