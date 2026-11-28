import { useState, useMemo } from "react";
import Modal from "../common/Modal";
import type { PosFrequentlyOrderedItem, PosMenuItem } from "../../api/posApi";
import { formatCurrency } from "../../utils/formatters";
import DishImage from "./DishImage";
import { Search, X, Plus, Flame, Check } from "lucide-react";
import { clsx } from "clsx";

interface PosFrequentlyOrderedModalProps {
  isOpen: boolean;
  onClose: () => void;
  items: PosFrequentlyOrderedItem[];
  cartQtyMap: Map<string, number>;
  onAddToCart: (item: PosMenuItem) => void;
}

export default function PosFrequentlyOrderedModal({
  isOpen,
  onClose,
  items,
  cartQtyMap,
  onAddToCart,
}: PosFrequentlyOrderedModalProps) {
  const [search, setSearch] = useState("");

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (it) =>
        it.name.toLowerCase().includes(q) ||
        it.category.toLowerCase().includes(q) ||
        (it.alias || "").toLowerCase().includes(q)
    );
  }, [items, search]);

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Frequently Ordered Products"
      description={`Ranked by total sales history across all completed orders (${items.length} items)`}
      size="xl"
    >
      <div className="pos-terminal-root space-y-3.5" data-pos-root>
        {/* Search Bar */}
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search popular products by name or category..."
            className="w-full h-10 pl-9 pr-8 rounded-xl bg-[#FFFFFF] border border-[#E2E8F0] text-xs sm:text-sm text-[#172033] placeholder:text-[#64748B] focus:outline-none focus:border-[#2563EB]"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch("")}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#64748B] hover:text-[#172033] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Product Grid / Rows */}
        <div className="max-h-[60vh] overflow-y-auto pr-1 space-y-2">
          {filtered.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-400">
              No products found matching &ldquo;{search}&rdquo;.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {filtered.map((item, idx) => {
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
                    className={clsx(
                      "flex items-center justify-between gap-3 p-3 rounded-xl border transition-all select-none bg-white",
                      outOfStock
                        ? "opacity-50 bg-slate-50 border-slate-200 cursor-not-allowed"
                        : qty > 0
                          ? "bg-blue-50/20 border-[#2563eb] shadow-xs"
                          : "border-slate-200/80 hover:border-[#2563eb]/60 hover:bg-blue-50/20 shadow-2xs"
                    )}
                  >
                    {/* Rank Badge + Thumbnail + Details */}
                    <div className="flex items-center gap-2.5 min-w-0">
                      {/* Rank Badge */}
                      <span
                        className={clsx(
                          "w-6 h-6 rounded-md flex items-center justify-center text-[10px] font-extrabold shrink-0",
                          idx === 0
                            ? "bg-amber-500 text-white shadow-xs"
                            : idx === 1
                              ? "bg-slate-200 text-slate-800"
                              : idx === 2
                                ? "bg-amber-100 text-amber-800"
                                : "bg-slate-100 text-slate-600 border border-slate-200"
                        )}
                      >
                        #{idx + 1}
                      </span>

                      {/* Image / Thumbnail */}
                      <div className="relative w-11 h-11 rounded-lg overflow-hidden bg-slate-50 border border-slate-200 shrink-0 flex items-center justify-center shadow-2xs">
                        <DishImage
                          name={item.name}
                          category={item.category}
                          imageUrl={item.image_url}
                          isVegetarian={item.is_vegetarian}
                          imgClassName="w-full h-full object-cover"
                        />
                        <span
                          className={clsx(
                            "absolute bottom-0.5 right-0.5 w-2.5 h-2.5 rounded-full border border-white",
                            item.is_vegetarian ? "bg-emerald-500" : "bg-rose-500"
                          )}
                          title={item.is_vegetarian ? "Vegetarian" : "Non-Vegetarian"}
                        />
                      </div>

                      {/* Product Name & Stats */}
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-[#172033] dark:text-[#f8fafc] truncate">
                          {item.name}
                        </p>
                        <div className="flex items-center gap-1.5 mt-0.5">
                          <span className="text-xs font-extrabold text-[#172033] dark:text-[#f8fafc] tabular-nums">
                            {formatCurrency(item.price)}
                          </span>
                          <span className="text-[10px] text-slate-400">•</span>
                          <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-amber-600">
                            <Flame className="w-3 h-3 shrink-0" />
                            <span>{displayOrders}</span>
                          </span>
                        </div>
                        {qty > 0 && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-600 mt-0.5">
                            <Check className="w-2.5 h-2.5" />
                            In Cart: {qty}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Direct + Add Button */}
                    <button
                      type="button"
                      disabled={outOfStock}
                      onClick={(e) => {
                        e.stopPropagation();
                        if (!outOfStock) {
                          onAddToCart(item);
                        }
                      }}
                      className={clsx(
                        "inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold shadow-xs transition-all cursor-pointer shrink-0",
                        outOfStock
                          ? "bg-slate-200 text-slate-400 cursor-not-allowed"
                          : "bg-[#2563eb] hover:bg-[#1d4ed8] active:scale-95 text-white"
                      )}
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>{qty > 0 ? `Add (${qty})` : "Add"}</span>
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}
