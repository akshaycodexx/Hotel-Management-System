import { useCallback, useState } from "react";
import {
  useAppDispatch,
  useAppSelector,
  useCartItems,
  useCartTotals,
} from "../../store/hooks";
import {
  addItem,
  removeItem,
  deleteItem,
  updateItemNotes,
  setSpecialInstructions,
  clearCart,
} from "../../store/slices/cartSlice";
import CartItem from "./CartItem";
import Button from "../common/Button";
import EmptyState from "../common/EmptyState";
import { useNotification } from "../../hooks/useNotification";
import { formatCurrency } from "../../utils/formatters";
import { validateCart } from "../../utils/validators";
import {
  ShoppingCart,
  Send,
  Trash2,
  MessageSquare,
  ChevronDown,
  ChevronUp,
  ArrowLeft,
  Tag,
  Receipt,
} from "lucide-react";
import type { MenuItem } from "../../types/menu";

interface CartPanelProps {
  onSubmitRound: () => void;
  onBackToMenu: () => void;
  isSubmitting?: boolean;
}

export default function CartPanel({
  onSubmitRound,
  onBackToMenu,
  isSubmitting = false,
}: CartPanelProps) {
  const dispatch = useAppDispatch();
  const cartItems = useCartItems();
  const totals = useCartTotals();
  const specialInstructions = useAppSelector(
    (state) => state.cart.specialInstructions
  );
  const { notifyWarning } = useNotification();
  const [showInstructions, setShowInstructions] = useState(false);
  const [showBreakdown, setShowBreakdown] = useState(false);

  const handleIncrease = useCallback(
    (busyItemId: string) => {
      const targetId = String(busyItemId || "").trim();
      const item = cartItems.find((ci) => String(ci.busy_item_id || "").trim() === targetId);
      if (item) {
        dispatch(
          addItem({
            busy_item_id: item.busy_item_id,
            name: item.item_name,
            category: item.item_category,
            price: item.unit_price,
            tax_rate: item.tax_rate,
            discount_percent: item.discount_percent,
            is_available: true,
            is_vegetarian: item.is_vegetarian,
            image_url: item.image_url,
            unit: item.unit,
            is_service: true,
          } as MenuItem)
        );
      }
    },
    [dispatch, cartItems]
  );

  const handleDecrease = useCallback(
    (busyItemId: string) => {
      dispatch(removeItem(String(busyItemId || "").trim()));
    },
    [dispatch]
  );

  const handleDelete = useCallback(
    (busyItemId: string) => {
      dispatch(deleteItem(String(busyItemId || "").trim()));
    },
    [dispatch]
  );

  const handleNotesChange = useCallback(
    (busyItemId: string, notes: string) => {
      dispatch(updateItemNotes({ busy_item_id: String(busyItemId || "").trim(), notes }));
    },
    [dispatch]
  );

  const handleClearCart = useCallback(() => {
    dispatch(clearCart());
  }, [dispatch]);

  const handleSubmit = useCallback(() => {
    const validation = validateCart(cartItems);
    if (!validation.valid) {
      notifyWarning("Cannot Place Order", validation.message || "Please check your items.");
      return;
    }

    onSubmitRound();
  }, [cartItems, onSubmitRound, notifyWarning]);

  if (cartItems.length === 0) {
    return (
      <EmptyState
        icon={<ShoppingCart className="w-8 h-8 text-slate-400" />}
        title="Your Cart is Empty"
        description="Browse the menu and add items to start ordering"
        action={{
          label: "Browse Menu",
          onClick: onBackToMenu,
          icon: <ArrowLeft className="w-4 h-4" />,
        }}
      />
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <ShoppingCart className="w-5 h-5 text-orange-400" />
          <h2 className="text-base font-bold text-slate-100">Your Order</h2>
          <span className="px-2 py-0.5 rounded-full bg-orange-500/20 text-orange-400 text-xs font-bold">
            {totals.lineCount} {totals.lineCount === 1 ? "item" : "items"}
          </span>
        </div>
        <button
          onClick={handleClearCart}
          className="flex items-center gap-1.5 text-xs text-red-400 hover:text-red-300 transition-colors"
        >
          <Trash2 className="w-3.5 h-3.5" />
          Clear All
        </button>
      </div>

      {/* Cart Items */}
      <div className="space-y-2">
        {cartItems.map((item) => (
          <CartItem
            key={item.busy_item_id}
            item={item}
            onIncrease={() => handleIncrease(item.busy_item_id)}
            onDecrease={() => handleDecrease(item.busy_item_id)}
            onDelete={() => handleDelete(item.busy_item_id)}
            onNotesChange={(notes) =>
              handleNotesChange(item.busy_item_id, notes)
            }
          />
        ))}
      </div>

      {/* Special Instructions */}
      <div className="bg-slate-800/40 border border-slate-700/30 rounded-xl overflow-hidden">
        <button
          onClick={() => setShowInstructions(!showInstructions)}
          className="w-full flex items-center justify-between px-4 py-2.5 text-xs font-medium text-slate-400 hover:text-slate-300 transition-colors"
        >
          <span className="flex items-center gap-2">
            <MessageSquare className="w-3.5 h-3.5" />
            Special Instructions
            {specialInstructions && (
              <span className="w-1.5 h-1.5 rounded-full bg-orange-400" />
            )}
          </span>
          {showInstructions ? (
            <ChevronUp className="w-3.5 h-3.5" />
          ) : (
            <ChevronDown className="w-3.5 h-3.5" />
          )}
        </button>
        {showInstructions && (
          <div className="px-4 pb-3">
            <textarea
              value={specialInstructions}
              onChange={(e) =>
                dispatch(setSpecialInstructions(e.target.value))
              }
              placeholder="Any special requests? (e.g., allergies, spice level)"
              rows={2}
              className="w-full bg-slate-700/50 border border-slate-600/40 rounded-lg px-3 py-2 text-sm text-slate-100 placeholder-slate-500 outline-none focus:border-orange-500/50 resize-none"
              maxLength={500}
            />
          </div>
        )}
      </div>

      {/* Bill Summary */}
      <div className="bg-slate-800/60 border border-slate-700/40 rounded-2xl p-4 space-y-3">
        {/* Gross Subtotal */}
        <div className="flex items-center justify-between text-sm">
          <span className="text-slate-400">
            Subtotal ({totals.itemCount} {totals.itemCount === 1 ? "item" : "items"})
          </span>
          <span className="text-slate-200 font-medium">
            {formatCurrency(totals.grossAmount)}
          </span>
        </div>

        {/* Discount */}
        {totals.discountAmount > 0 && (
          <div className="flex items-center justify-between text-sm">
            <span className="text-emerald-400 flex items-center gap-1.5">
              <Tag className="w-3.5 h-3.5" />
              Discount
            </span>
            <span className="text-emerald-400 font-medium">
              − {formatCurrency(totals.discountAmount)}
            </span>
          </div>
        )}

        {/* Net Subtotal (only shown if discount applied) */}
        {totals.discountAmount > 0 && (
          <div className="flex items-center justify-between text-sm border-t border-slate-700/30 pt-2">
            <span className="text-slate-400">Net Subtotal</span>
            <span className="text-slate-200 font-medium">
              {formatCurrency(totals.subtotal)}
            </span>
          </div>
        )}

        {/* Tax */}
        {totals.taxAmount > 0 && (
          <div className="flex items-center justify-between text-sm">
            <span className="text-slate-400 flex items-center gap-1.5">
              <Receipt className="w-3.5 h-3.5" />
              Tax (GST)
            </span>
            <span className="text-slate-200 font-medium">
              {formatCurrency(totals.taxAmount)}
            </span>
          </div>
        )}

        {/* Grand Total */}
        <div className="border-t border-slate-700/40 pt-3">
          <div className="flex items-center justify-between">
            <span className="text-base font-bold text-slate-100">
              Estimated Total
            </span>
            <span className="text-lg font-bold text-orange-400">
              {formatCurrency(totals.grandTotal)}
            </span>
          </div>
        </div>

        {/* Per-item Breakdown Toggle */}
        <button
          onClick={() => setShowBreakdown(!showBreakdown)}
          className="w-full flex items-center justify-center gap-1.5 text-xs text-slate-500 hover:text-slate-300 transition-colors pt-2"
        >
          {showBreakdown ? "Hide" : "View"} tax & discount breakdown
          {showBreakdown ? (
            <ChevronUp className="w-3 h-3" />
          ) : (
            <ChevronDown className="w-3 h-3" />
          )}
        </button>

        {showBreakdown && (
          <div className="border-t border-slate-700/30 pt-3 space-y-2">
            {cartItems.map((item) => {
              const gross =
                (Number(item.unit_price) || 0) * (Number(item.quantity) || 0);
              const disc = Number(item.discount_amount) || 0;
              const tax = Number(item.tax_amount) || 0;
              const total = gross - disc + tax;

              return (
                <div
                  key={item.busy_item_id}
                  className="text-xs text-slate-400 space-y-0.5 pb-2 border-b border-slate-800/60 last:border-b-0"
                >
                  <div className="flex justify-between text-slate-300 font-medium">
                    <span className="truncate max-w-[60%]">
                      {item.item_name} × {item.quantity}
                    </span>
                    <span>{formatCurrency(total)}</span>
                  </div>
                  <div className="flex justify-between pl-2">
                    <span>Base</span>
                    <span>{formatCurrency(gross)}</span>
                  </div>
                  {disc > 0 && (
                    <div className="flex justify-between pl-2 text-emerald-400/80">
                      <span>Discount ({item.discount_percent}%)</span>
                      <span>− {formatCurrency(disc)}</span>
                    </div>
                  )}
                  {tax > 0 && (
                    <div className="flex justify-between pl-2">
                      <span>GST ({item.tax_rate}%)</span>
                      <span>{formatCurrency(tax)}</span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Submit Button */}
      <Button
        variant="primary"
        size="lg"
        fullWidth
        onClick={handleSubmit}
        isLoading={isSubmitting}
        loadingText="Placing Order..."
        leftIcon={<Send className="w-4 h-4" />}
      >
        Place Order Round
      </Button>

      {/* Back to Menu Link */}
      <button
        onClick={onBackToMenu}
        className="flex items-center justify-center gap-2 text-sm text-slate-400 hover:text-slate-300 transition-colors"
      >
        <ArrowLeft className="w-3.5 h-3.5" />
        Add More Items
      </button>
    </div>
  );
}