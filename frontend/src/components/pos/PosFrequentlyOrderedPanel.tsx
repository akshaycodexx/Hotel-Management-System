import { useState } from "react";
import type { PosFrequentlyOrderedItem, PosMenuItem } from "../../api/posApi";
import { formatCurrency } from "../../utils/formatters";
import PosFrequentlyOrderedModal from "./PosFrequentlyOrderedModal";
import DishImage from "./DishImage";
import {
  Zap,
  Plus,
  Minus,
  RefreshCw,
  Check,
  TrendingUp,
  ArrowRight,
  Star,
  Clock,
} from "lucide-react";
import { clsx } from "clsx";

interface PosFrequentlyOrderedPanelProps {
  items: PosFrequentlyOrderedItem[];
  cartQtyMap: Map<string, number>;
  onAddToCart: (item: PosMenuItem) => void;
  onUpdateQty?: (itemId: string, delta: number) => void;
  onRefresh?: () => void;
  isRefreshing?: boolean;
  className?: string;
  maxDisplay?: number;
}

export default function PosFrequentlyOrderedPanel({
  items,
  cartQtyMap,
  onAddToCart,
  onUpdateQty,
  onRefresh,
  isRefreshing = false,
  className = "",
  maxDisplay = 6,
}: PosFrequentlyOrderedPanelProps) {
  const [modalOpen, setModalOpen] = useState(false);

  // Take top 6 popular products initially as per requirement
  const displayItems = items.slice(0, maxDisplay);

  return (
    <>
      <div
        className={clsx(
          "pos-terminal-root h-full rounded-2xl bg-[#FFFFFF] dark:bg-[#1e293b] border border-[#E2E8F0] dark:border-slate-800 shadow-xs overflow-hidden flex flex-col",
          className
        )}
        data-pos-root
      >
        {/* Panel Header */}
        <div className="shrink-0 p-3.5 border-b border-[#E2E8F0] dark:border-slate-800 flex items-center justify-between gap-2 bg-[#FFFFFF] dark:bg-[#1e293b]">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-7 h-7 rounded-lg bg-[#EFF6FF] border border-[#2563EB]/20 flex items-center justify-center text-[#2563EB] shrink-0">
              <Zap className="w-4 h-4 fill-[#2563EB]/25 text-[#2563EB]" />
            </span>
            <h3 className="text-sm font-extrabold text-[#172033] tracking-tight truncate">
              Frequently Ordered
            </h3>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {onRefresh && (
              <button
                type="button"
                onClick={onRefresh}
                disabled={isRefreshing}
                title="Refresh popularity"
                className="w-7 h-7 rounded-lg bg-[#FFFFFF] border border-[#E2E8F0] flex items-center justify-center text-[#64748B] hover:text-[#172033] hover:border-[#2563EB] cursor-pointer transition-colors shadow-2xs"
              >
                <RefreshCw
                  className={clsx("w-3.5 h-3.5", isRefreshing && "animate-spin text-[#2563EB]")}
                />
              </button>
            )}

            <button
              type="button"
              onClick={() => setModalOpen(true)}
              title="See all frequently ordered products"
              className="inline-flex items-center gap-1 text-xs font-bold text-[#2563EB] hover:text-blue-700 transition-colors cursor-pointer"
            >
              <span>See All</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Popular Items List */}
        <div className="flex-1 min-h-0 overflow-y-auto p-2.5 sm:p-3 space-y-2 max-h-[340px] xl:max-h-none bg-[#FFFFFF] dark:bg-[#1e293b]">
          {displayItems.length === 0 ? (
            <div className="py-14 text-center px-4 space-y-2">
              <TrendingUp className="w-8 h-8 text-[#CBD5E1] mx-auto" />
              <p className="text-xs font-bold text-[#172033]">
                No Sales History Yet
              </p>
              <p className="text-[11px] text-[#64748B] leading-relaxed">
                As orders are placed and completed, popular items will automatically appear here.
              </p>
            </div>
          ) : (
            displayItems.map((item) => {
              const qty = cartQtyMap.get(item.id) || 0;
              const outOfStock = !item.is_available;
              const displayOrders =
                item.total_sold > 0
                  ? (item.total_sold === 1 ? "1 sold" : `${item.total_sold} sold`)
                  : item.formatted_order_count ||
                    (item.order_count > 0 ? (item.order_count === 1 ? "1 order" : `${item.order_count} orders`) : "Top Seller");

              return (
                <div
                  key={item.id}
                  onClick={() => !outOfStock && onAddToCart(item)}
                  className={clsx(
                    "flex items-center justify-between gap-2.5 p-2 rounded-xl border transition-all select-none group",
                    outOfStock
                      ? "opacity-50 border-[#E2E8F0] dark:border-slate-800 cursor-not-allowed bg-slate-50 dark:bg-slate-800/40"
                      : qty > 0
                        ? "border-[#2563EB] dark:border-blue-500 shadow-xs cursor-pointer ring-1 ring-[#2563EB]/40 bg-[#EFF6FF] dark:bg-blue-950/30"
                        : "bg-white dark:bg-slate-800/80 border-[#E2E8F0] dark:border-slate-700 hover:border-[#2563EB]/60 hover:bg-[#EFF6FF]/60 dark:hover:bg-slate-700/60 cursor-pointer shadow-2xs"
                  )}
                >
                  {/* Left: Thumbnail Image + Name + Order Count Pill */}
                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                    {/* Food Photo Thumbnail */}
                    <div className="relative w-10 h-10 rounded-xl overflow-hidden bg-white dark:bg-slate-900 border border-[#E2E8F0] dark:border-slate-700 shrink-0 flex items-center justify-center shadow-2xs">
                      <DishImage
                        name={item.name}
                        category={item.category}
                        imageUrl={item.image_url}
                        isVegetarian={item.is_vegetarian}
                        imgClassName="w-full h-full object-cover"
                      />
                      <span
                        className={clsx(
                          "absolute bottom-0.5 right-0.5 w-2.5 h-2.5 rounded-full border border-white dark:border-slate-800 shadow-2xs",
                          item.is_vegetarian ? "bg-[#16A34A]" : "bg-[#DC2626]"
                        )}
                        title={item.is_vegetarian ? "Vegetarian" : "Non-Vegetarian"}
                      />
                    </div>

                    {/* Details */}
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-bold text-[#172033] dark:text-[#f8fafc] truncate" title={item.name}>
                        {item.name}
                      </p>

                      <div className="flex items-center gap-1.5 mt-0.5">
                        <span className="inline-block text-[10px] font-semibold text-[#2563EB] dark:text-blue-400 bg-[#EFF6FF] dark:bg-blue-950/50 px-1.5 py-0.5 rounded-md">
                          {displayOrders}
                        </span>
                        {qty > 0 && (
                          <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-[#16A34A] dark:text-emerald-400">
                            <Check className="w-2.5 h-2.5" />
                            {qty}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Middle-Right: Price */}
                  <span className="text-xs font-extrabold text-[#172033] dark:text-[#f8fafc] tabular-nums shrink-0">
                    {formatCurrency(item.price)}
                  </span>

                  {/* Right: Prominent Stepper or Blue + Add Button */}
                  {qty > 0 ? (
                    <div
                      onClick={(e) => e.stopPropagation()}
                      className="inline-flex items-center rounded-lg border border-[#2563EB] dark:border-blue-500 bg-[#EFF6FF] dark:bg-blue-950/50 p-0.5 shrink-0 shadow-2xs"
                    >
                      <button
                        type="button"
                        onClick={() => onUpdateQty ? onUpdateQty(item.id, -1) : null}
                        className="w-6 h-6 rounded-md flex items-center justify-center text-[#2563EB] dark:text-blue-400 hover:bg-[#2563EB] hover:text-white dark:hover:bg-blue-600 transition-colors cursor-pointer"
                        title="Decrease quantity"
                      >
                        <Minus className="w-3 h-3" />
                      </button>
                      <span className="w-6 text-center text-xs font-black text-[#2563EB] dark:text-blue-300 tabular-nums">
                        {qty}
                      </span>
                      <button
                        type="button"
                        onClick={() => onAddToCart(item)}
                        className="w-6 h-6 rounded-md flex items-center justify-center text-[#2563EB] dark:text-blue-400 hover:bg-[#2563EB] hover:text-white dark:hover:bg-blue-600 transition-colors cursor-pointer"
                        title="Increase quantity"
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={outOfStock}
                      onClick={(e) => {
                        e.stopPropagation();
                        if (!outOfStock) {
                          onAddToCart(item);
                        }
                      }}
                      title={outOfStock ? "Out of stock" : `Add ${item.name} to cart`}
                      className={clsx(
                        "inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold shadow-xs transition-all cursor-pointer shrink-0",
                        outOfStock
                          ? "bg-slate-200 dark:bg-slate-700 text-[#64748B] dark:text-slate-400 cursor-not-allowed"
                          : "bg-[#2563EB] hover:bg-blue-700 active:scale-95 text-white"
                      )}
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add</span>
                    </button>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Bottom Banner: "Save Time! Add popular items with one click" */}
        <div className="shrink-0 p-3 border-t border-[#E2E8F0] dark:border-slate-800 bg-[#FFFFFF] dark:bg-[#1e293b]">
          <div className="pos-save-time-banner rounded-xl p-2.5 bg-blue-50/70 dark:bg-slate-800/90 border border-[#2563EB]/15 dark:border-slate-700/80 flex items-center justify-between gap-2 shadow-2xs">
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-7 h-7 rounded-lg bg-amber-100 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-700/50 flex items-center justify-center text-amber-600 dark:text-amber-400 shrink-0">
                <Star className="w-4 h-4 fill-amber-500" />
              </span>
              <div className="min-w-0">
                <p className="text-xs font-extrabold text-[#172033] dark:text-[#f8fafc] leading-tight">
                  Save Time!
                </p>
                <p className="text-[10px] text-[#64748B] dark:text-[#94a3b8] truncate">
                  Add popular items with one click
                </p>
              </div>
            </div>
            <Clock className="w-5 h-5 text-[#2563EB]/40 dark:text-blue-400/50 shrink-0" />
          </div>
        </div>
      </div>

      {/* Complete Ranked Modal */}
      <PosFrequentlyOrderedModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        items={items}
        cartQtyMap={cartQtyMap}
        onAddToCart={onAddToCart}
      />
    </>
  );
}
