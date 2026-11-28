// src/components/pos/PosFrequentlyOrderedSidebar.tsx
import { useState, useMemo } from "react";
import type { PosFrequentlyOrderedItem } from "../../api/posApi";
import type { HierarchicalFoodItem } from "../../types/posHierarchy";
import { formatCurrency } from "../../utils/formatters";
import { resolveDishImageUrl } from "../../utils/foodImageMap";
import { Flame, Plus, Search, X, Check } from "lucide-react";
import { clsx } from "clsx";

interface PosFrequentlyOrderedSidebarProps {
  items: PosFrequentlyOrderedItem[];
  hierarchicalItems: HierarchicalFoodItem[];
  onSelectItem: (item: HierarchicalFoodItem) => void;
  onQuickAddToCart?: (item: HierarchicalFoodItem) => void;
}

// Helper to normalize base dish name from portion variants (e.g. "Chicken Biryani (Full Plate)" -> "Chicken Biryani")
function extractBaseDishName(rawName: string): string {
  return rawName
    .replace(/\s*\([^)]*\)/g, "")
    .replace(/\s*[-·–—]\s*(full|half|quarter|family|plate|pc|piece|regular|large|small|medium).*$/i, "")
    .trim();
}

export default function PosFrequentlyOrderedSidebar({
  items,
  hierarchicalItems,
  onSelectItem,
  onQuickAddToCart,
}: PosFrequentlyOrderedSidebarProps) {
  const [search, setSearch] = useState("");
  const [addedItemIds, setAddedItemIds] = useState<Set<string>>(new Set());

  // Merge backend frequently ordered with rich hierarchy data & aggregate portion variants
  const mergedPopularList = useMemo(() => {
    const hierMap = new Map<string, HierarchicalFoodItem>();
    for (const h of hierarchicalItems) {
      hierMap.set(h.name.toLowerCase().trim(), h);
      hierMap.set(h.id.toLowerCase().trim(), h);
      const baseH = extractBaseDishName(h.name).toLowerCase();
      if (!hierMap.has(baseH)) {
        hierMap.set(baseH, h);
      }
    }

    interface AggregatedEntry {
      id: string;
      name: string;
      price: number;
      is_vegetarian: boolean;
      image_url: string;
      totalSold: number;
      orderCount: number;
      customerCount: number;
      badgeText: string;
      hierItem: HierarchicalFoodItem;
    }

    const groupMap = new Map<string, AggregatedEntry>();

    // 1. Process items from backend ranking (ordered by total sales quantity)
    for (const it of items) {
      const trimmedName = it.name.trim();
      const baseName = extractBaseDishName(trimmedName);

      // Try exact match first, then ID, then base dish name
      const match =
        hierMap.get(trimmedName.toLowerCase()) ||
        hierMap.get(it.id.toLowerCase().trim()) ||
        hierMap.get(baseName.toLowerCase());

      const hierItem = match || {
        id: it.id,
        busy_item_id: it.busy_item_id,
        name: trimmedName,
        category: it.category || "General",
        subcategory: "General",
        description: `${trimmedName} - freshly made to order.`,
        price: it.price,
        is_vegetarian: it.is_vegetarian,
        image_url: resolveDishImageUrl({ name: trimmedName, category: it.category, image_url: it.image_url }),
        is_available: it.is_available,
        tax_rate: it.tax_rate ?? 5,
        discount: it.discount ?? 0,
        variants: [
          { id: `var_${it.id}_std`, name: "Standard", price: it.price, is_default: true },
        ],
      };

      const groupKey = (hierItem.name || baseName || trimmedName).toLowerCase().trim();
      const itSold = Math.max(0, it.total_sold ?? 0);
      const itOrders = Math.max(0, it.order_count ?? 0);
      const itCust = Math.max(0, it.unique_customer_count ?? 0);

      const existing = groupMap.get(groupKey);
      if (existing) {
        existing.totalSold += (itSold > 0 ? itSold : 1);
        existing.orderCount += (itOrders > 0 ? itOrders : 1);
        existing.customerCount += (itCust > 0 ? itCust : 1);
        if (it.price > 0 && it.price < existing.price) {
          existing.price = it.price;
        }
      } else {
        groupMap.set(groupKey, {
          id: hierItem.id || it.id,
          name: hierItem.name,
          price: hierItem.price > 0 ? hierItem.price : it.price,
          is_vegetarian: hierItem.is_vegetarian,
          image_url: resolveDishImageUrl({
            name: hierItem.name,
            category: hierItem.category,
            image_url: hierItem.image_url || it.image_url,
          }),
          totalSold: itSold,
          orderCount: itOrders,
          customerCount: itCust,
          badgeText: "",
          hierItem,
        });
      }
    }

    const result: AggregatedEntry[] = Array.from(groupMap.values());

    // Compute intuitive restaurant sales badges
    for (const r of result) {
      if (r.totalSold > 0) {
        r.badgeText = r.totalSold === 1 ? "1 sold" : `${r.totalSold} sold`;
      } else if (r.orderCount > 0) {
        r.badgeText = r.orderCount === 1 ? "1 order" : `${r.orderCount} orders`;
      } else if (r.customerCount > 0) {
        r.badgeText = r.customerCount === 1 ? "1 customer" : `${r.customerCount} customers`;
      } else {
        r.badgeText = "Top Seller";
      }
    }

    // Sort by units sold DESC, then order count DESC, then customer count DESC
    result.sort((a, b) => {
      if (b.totalSold !== a.totalSold) return b.totalSold - a.totalSold;
      if (b.orderCount !== a.orderCount) return b.orderCount - a.orderCount;
      if (b.customerCount !== a.customerCount) return b.customerCount - a.customerCount;
      return a.name.localeCompare(b.name);
    });

    // 2. If backend has few or no sales records yet, fallback to popular hierarchical items
    if (result.length < 5) {
      for (const h of hierarchicalItems) {
        const hKey = h.name.toLowerCase().trim();
        if (h.is_popular && !groupMap.has(hKey)) {
          result.push({
            id: h.id,
            name: h.name,
            price: h.price,
            is_vegetarian: h.is_vegetarian,
            image_url: h.image_url,
            totalSold: 0,
            orderCount: 0,
            customerCount: 0,
            badgeText: "Recommended",
            hierItem: h,
          });
        }
      }
    }

    return result;
  }, [items, hierarchicalItems]);

  const filteredList = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return mergedPopularList;
    return mergedPopularList.filter((item) =>
      item.name.toLowerCase().includes(q)
    );
  }, [mergedPopularList, search]);

  const handleQuickAdd = (
    e: React.MouseEvent,
    hierItem: HierarchicalFoodItem
  ) => {
    e.stopPropagation();
    if (onQuickAddToCart) {
      onQuickAddToCart(hierItem);
    } else {
      onSelectItem(hierItem);
    }

    // Visual feedback
    setAddedItemIds((prev) => new Set(prev).add(hierItem.id));
    setTimeout(() => {
      setAddedItemIds((prev) => {
        const next = new Set(prev);
        next.delete(hierItem.id);
        return next;
      });
    }, 900);
  };

  return (
    <div className="w-full xl:w-60 2xl:w-64 shrink-0 flex flex-col bg-[#FFFFFF] rounded-2xl border border-[#E1E7EB] shadow-xs overflow-hidden h-full">
      {/* ─── Header: Flame Icon + Title ─── */}
      <div className="p-3 sm:p-3.5 border-b border-[#E1E7EB] bg-[#FFFFFF] shrink-0">
        <div className="flex items-center justify-between mb-2">
          <div className="flex items-center gap-1.5">
            <span className="w-7 h-7 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center shrink-0">
              <Flame className="w-4 h-4 text-amber-600 fill-amber-500" />
            </span>
            <div>
              <h3 className="text-xs sm:text-sm font-extrabold text-[#17212B] tracking-tight leading-tight">
                Fast Selling
              </h3>
              <p className="text-[10px] text-[#64748B]">
                Ranked by units sold
              </p>
            </div>
          </div>
          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#E9F7EB] text-[#087A24] border border-[#087A24]/20">
            {filteredList.length}
          </span>
        </div>

        {/* Quick Filter Search */}
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search popular..."
            className="w-full h-8 pl-8 pr-7 rounded-xl bg-[#F7F9FA] border border-[#E1E7EB] text-xs text-[#17212B] placeholder:text-[#64748B] focus:outline-none focus:border-[#087A24] transition-all"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch("")}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-[#64748B] hover:text-[#17212B] cursor-pointer"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      {/* ─── Scrollable Items List ─── */}
      <div className="flex-1 overflow-y-auto divide-y divide-[#E1E7EB] p-2 space-y-1.5 scrollbar-thin">
        {filteredList.length === 0 ? (
          <div className="py-10 text-center text-[#64748B] px-3">
            <p className="text-xs font-semibold">No popular dishes match "{search}"</p>
          </div>
        ) : (
          filteredList.map((dish) => {
            const isJustAdded = addedItemIds.has(dish.hierItem.id);
            const isOutOfStock = !dish.hierItem.is_available;

            return (
              <div
                key={dish.id}
                onClick={() => {
                  if (!isOutOfStock) onSelectItem(dish.hierItem);
                }}
                className={clsx(
                  "group p-2 rounded-xl bg-[#FFFFFF] border transition-all flex items-center justify-between gap-2.5 select-none",
                  isOutOfStock
                    ? "opacity-60 grayscale-[35%] cursor-not-allowed border-slate-200 bg-slate-50/60"
                    : "hover:bg-[#F7F9FA] border-transparent hover:border-[#E1E7EB] cursor-pointer"
                )}
              >
                {/* Dish Thumbnail */}
                <div className="w-11 h-11 rounded-xl overflow-hidden shrink-0 border border-[#E1E7EB] relative bg-[#F7F9FA]">
                  <img
                    src={dish.image_url}
                    alt={dish.name}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                    loading="lazy"
                  />
                  {/* Veg / Non-Veg Indicator Badge */}
                  <span
                    className={clsx(
                      "absolute top-1 left-1 w-2.5 h-2.5 rounded-full border border-white shrink-0 shadow-2xs",
                      dish.is_vegetarian ? "bg-emerald-600" : "bg-rose-600"
                    )}
                    title={dish.is_vegetarian ? "Vegetarian" : "Non-Vegetarian"}
                  />
                </div>

                {/* Name, Ranking & Price */}
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-bold text-[#17212B] truncate group-hover:text-[#087A24] transition-colors">
                    {dish.name}
                  </p>

                  <div className="flex items-center gap-1.5 mt-0.5">
                    {isOutOfStock ? (
                      <span className="text-[10px] font-extrabold text-rose-600 bg-rose-50 px-1.5 py-0.2 rounded border border-rose-200">
                        Sold Out
                      </span>
                    ) : (
                      <span className="text-[10px] font-semibold text-[#64748B] flex items-center gap-1 truncate">
                        <Flame className="w-2.5 h-2.5 shrink-0 text-amber-500 fill-amber-500" />
                        <span>{dish.badgeText}</span>
                      </span>
                    )}
                  </div>

                  <p
                    className={clsx(
                      "text-xs font-extrabold mt-0.5 tabular-nums",
                      isOutOfStock ? "text-slate-400 line-through" : "text-[#17212B]"
                    )}
                  >
                    {formatCurrency(dish.price)}
                  </p>
                </div>

                {/* Quick Add Button */}
                <button
                  type="button"
                  disabled={isOutOfStock}
                  onClick={(e) => {
                    if (!isOutOfStock) handleQuickAdd(e, dish.hierItem);
                  }}
                  title={isOutOfStock ? "Out of stock" : "Add to order"}
                  className={clsx(
                    "w-7 h-7 rounded-lg flex items-center justify-center shrink-0 transition-all shadow-2xs",
                    isOutOfStock
                      ? "bg-slate-100 text-slate-300 cursor-not-allowed"
                      : isJustAdded
                        ? "bg-[#087A24] text-white cursor-pointer"
                        : "bg-[#E9F7EB] text-[#087A24] hover:bg-[#087A24] hover:text-white cursor-pointer"
                  )}
                >
                  {isJustAdded ? (
                    <Check className="w-3.5 h-3.5 stroke-[3]" />
                  ) : (
                    <Plus className="w-3.5 h-3.5 stroke-[3]" />
                  )}
                </button>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
