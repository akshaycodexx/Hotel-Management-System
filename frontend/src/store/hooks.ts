import {
  useDispatch,
  useSelector,
  useStore,
  type TypedUseSelectorHook,
} from "react-redux";
import { useMemo } from "react";
import type { RootState, AppDispatch } from "./index";
import { toNumber } from "../utils/formatters";

/**
 * Typed dispatch hook — use instead of plain useDispatch
 */
export const useAppDispatch = () => useDispatch<AppDispatch>();

/**
 * Typed selector hook — use instead of plain useSelector
 */
export const useAppSelector: TypedUseSelectorHook<RootState> = useSelector;

/**
 * Typed store hook
 */
export const useAppStore = () => useStore<RootState>();

// ─── Auth Selectors ──────────────────────────────────────────────────────────

export const useCurrentUser = () =>
  useAppSelector((state) => state.auth.user);

export const useIsAuthenticated = () =>
  useAppSelector((state) => state.auth.isAuthenticated);

export const useAuthLoading = () =>
  useAppSelector((state) => state.auth.isLoading);

export const useIsImpersonating = () =>
  useAppSelector((state) => Boolean(state.auth.user?.impersonation?.active));

export const useImpersonationMeta = () =>
  useAppSelector((state) => state.auth.user?.impersonation ?? null);

// ─── Cart Selectors ──────────────────────────────────────────────────────────

export const useCartItems = () =>
  useAppSelector((state) => state.cart.items);

export const useCartItemCount = () =>
  useAppSelector((state) =>
    state.cart.items.reduce((sum, item) => sum + toNumber(item.quantity), 0)
  );

/**
 * @deprecated Use `useCartTotals().subtotal` for pre-tax total or
 * `useCartTotals().grandTotal` for the final amount.
 * Returns the pre-tax subtotal (after discount).
 */
export const useCartTotal = () =>
  useAppSelector((state) =>
    state.cart.items.reduce(
      (sum, item) => sum + toNumber(item.line_total),
      0
    )
  );

// ─── NEW: Full Cart Totals with tax & discount breakdown ─────────────────────

export interface CartTotals {
  itemCount: number;      // total qty across items
  lineCount: number;      // number of distinct items
  grossAmount: number;    // Σ (unit_price × qty)
  discountAmount: number; // Σ (discount_amount)
  subtotal: number;       // gross − discount   (pre-tax)
  taxAmount: number;      // Σ (tax_amount)
  grandTotal: number;     // subtotal + tax
}

/**
 * Comprehensive cart totals hook with per-item tax + discount from BUSY.
 * Use this in CartPanel and Bill views.
 */
export function useCartTotals(): CartTotals {
  const items = useAppSelector((state) => state.cart.items);

  return useMemo(() => {
    let grossAmount = 0;
    let discountAmount = 0;
    let taxAmount = 0;
    let itemCount = 0;

    items.forEach((item) => {
      const qty = toNumber(item.quantity);
      const price = toNumber(item.unit_price);
      itemCount += qty;
      grossAmount += qty * price;
      discountAmount += toNumber(item.discount_amount);
      taxAmount += toNumber(item.tax_amount);
    });

    const subtotal = grossAmount - discountAmount;
    const grandTotal = subtotal + taxAmount;

    return {
      itemCount,
      lineCount: items.length,
      grossAmount: parseFloat(grossAmount.toFixed(2)),
      discountAmount: parseFloat(discountAmount.toFixed(2)),
      subtotal: parseFloat(subtotal.toFixed(2)),
      taxAmount: parseFloat(taxAmount.toFixed(2)),
      grandTotal: parseFloat(grandTotal.toFixed(2)),
    };
  }, [items]);
}

// ─── Session Selectors ───────────────────────────────────────────────────────

export const useCurrentSession = () =>
  useAppSelector((state) => state.session.currentSession);

export const useSessionLoading = () =>
  useAppSelector((state) => state.session.isLoading);

// ─── Menu Selectors ──────────────────────────────────────────────────────────

export const useMenuItems = () =>
  useAppSelector((state) => state.menu.items);

export const useMenuLoading = () =>
  useAppSelector((state) => state.menu.isLoading);

// ─── Kitchen Selectors ───────────────────────────────────────────────────────

export const useKitchenOrders = () =>
  useAppSelector((state) => state.kitchen.orders);

// ─── Notification Selectors ──────────────────────────────────────────────────

export const useUnreadNotificationCount = () =>
  useAppSelector((state) => state.notifications.unread_count);

export const useNotifications = () =>
  useAppSelector((state) => state.notifications.notifications);

// ─── UI Selectors ────────────────────────────────────────────────────────────

export const useSidebarOpen = () =>
  useAppSelector((state) => state.ui.sidebarOpen);

export const useActiveModal = () =>
  useAppSelector((state) => state.ui.activeModal);

export const useTheme = () =>
  useAppSelector((state) => state.ui.theme);