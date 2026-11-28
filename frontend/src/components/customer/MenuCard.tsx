import { useState } from "react";
import { clsx } from "clsx";
import {
  Plus,
  Minus,
  Clock,
  ChevronDown,
  ChevronUp,
  Percent,
  Flame,
} from "lucide-react";
import type { MenuItem } from "../../types/menu";
import type { MenuItemVariant } from "../../types/posHierarchy";
import { formatCurrency } from "../../utils/formatters";
import { SPICE_LEVEL_CONFIG } from "../../utils/constants";
import { resolveDishImageUrl } from "../../utils/foodImageMap";
import Badge from "../common/Badge";

export interface MenuItemWithVariants extends MenuItem {
  variants?: MenuItemVariant[];
  subcategory?: string;
}

interface MenuCardProps {
  item: MenuItemWithVariants;
  cartQuantity: number;
  onAdd: (variant?: MenuItemVariant) => void;
  onRemove?: (variant?: MenuItemVariant) => void;
  getVariantQuantity?: (variant: MenuItemVariant) => number;
}

// Narrow helper — some backends send numeric fields as strings
const toNum = (v: unknown): number => {
  if (typeof v === "number") return v;
  if (typeof v === "string") {
    const n = parseFloat(v);
    return Number.isFinite(n) ? n : 0;
  }
  return 0;
};

export default function MenuCard({
  item,
  cartQuantity,
  onAdd,
  onRemove,
  getVariantQuantity,
}: MenuCardProps) {
  const [expanded, setExpanded] = useState(false);
  const variants = item.variants && item.variants.length > 0 ? item.variants : [];
  const [selectedVariantIdx, setSelectedVariantIdx] = useState(0);
  const currentVariant = variants[selectedVariantIdx] || variants[0];

  const currentPrice = currentVariant ? currentVariant.price : toNum(item.price);
  const activeCartQty = currentVariant && getVariantQuantity
    ? getVariantQuantity(currentVariant)
    : cartQuantity;

  // ✅ Type-safe spice config lookup
  const spiceConfig =
    item.spice_level && item.spice_level in SPICE_LEVEL_CONFIG
      ? SPICE_LEVEL_CONFIG[item.spice_level]
      : null;

  const isAvailProp = item.is_available === undefined ? true : Boolean(item.is_available);
  const isOutOfStock = !isAvailProp;
  const MAX_ITEM_QTY = 50;
  const isMaxQtyReached = activeCartQty >= MAX_ITEM_QTY;

  const gstRate = toNum(item.gst_rate || item.tax_rate);
  const discountRate = toNum(item.discount || item.discount_percent);

  return (
    <div
      className={clsx(
        "group bg-slate-800/90 border rounded-2xl overflow-hidden transition-all duration-200 shadow-2xs",
        activeCartQty > 0
          ? "border-[#087A24] bg-[#087A24]/5"
          : "border-slate-700/60 hover:border-[#087A24]/40",
        isOutOfStock && "opacity-60"
      )}
    >
      <div className="flex gap-3 p-3">
        {/* Image (Local High-Res Fallback) */}
        <div className="w-20 h-20 rounded-xl overflow-hidden shrink-0 bg-slate-900 border border-slate-700/50 relative">
          <img
            src={resolveDishImageUrl({ name: item.name, category: item.category, image_url: item.image_url })}
            alt={item.name}
            className="w-full h-full object-cover"
            loading="lazy"
          />
        </div>

        {/* Content */}
        <div className="flex-1 min-w-0">
          {/* Name Row */}
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 w-full">
              <div className="flex items-center gap-2">
                {item.is_vegetarian === true && (
                  <span className="w-3.5 h-3.5 rounded-sm border-2 border-emerald-600 flex items-center justify-center shrink-0">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-600" />
                  </span>
                )}
                {item.is_vegetarian === false && (
                  <span className="w-3.5 h-3.5 rounded-sm border-2 border-rose-600 flex items-center justify-center shrink-0">
                    <span className="w-1.5 h-1.5 rounded-full bg-rose-600" />
                  </span>
                )}
                <h3 className="text-sm font-bold text-slate-100 truncate">
                  {item.name}
                </h3>
              </div>

              {/* Subcategory / Alias */}
              <p className="text-[11px] font-medium text-slate-400 mt-0.5 truncate">
                {item.category} {item.subcategory ? `· ${item.subcategory}` : ""}
              </p>

              {/* Tags Row */}
              <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                {isOutOfStock && (
                  <Badge size="xs" variant="danger" pill>
                    Out of Stock
                  </Badge>
                )}

                {gstRate > 0 && (
                  <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-700/25 text-slate-300 border border-slate-700/50">
                    <Percent className="w-2.5 h-2.5" />
                    <span>GST {gstRate}%</span>
                  </span>
                )}

                {spiceConfig && (
                  <span className={clsx("inline-flex items-center gap-0.5 text-[10px] font-medium px-1.5 py-0.5 rounded-full border border-current/25 bg-current/5", spiceConfig.color)}>
                    <Flame className="w-2.5 h-2.5" />
                    <span>{spiceConfig.label}</span>
                  </span>
                )}

                {item.preparation_time && (
                  <span className="flex items-center gap-0.5 text-[10px] text-slate-400 font-medium">
                    <Clock className="w-2.5 h-2.5" />
                    <span>{item.preparation_time}m</span>
                  </span>
                )}
              </div>

              {/* Portion Variants Selection (if multiple variants exist) */}
              {variants.length > 1 && (
                <div className="flex flex-wrap items-center gap-1.5 mt-2">
                  {variants.map((v, idx) => {
                    const isSelected = selectedVariantIdx === idx;
                    const vQty = getVariantQuantity ? getVariantQuantity(v) : 0;
                    return (
                      <button
                        key={v.id || v.name}
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedVariantIdx(idx);
                        }}
                        className={clsx(
                          "px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all border cursor-pointer flex items-center gap-1.5",
                          isSelected
                            ? "bg-[#087A24] text-white border-[#087A24] shadow-xs"
                            : "bg-slate-700/20 text-slate-200 border-slate-700/60 hover:border-[#087A24]/60 hover:text-[#087A24]"
                        )}
                      >
                        <span>{v.name}</span>
                        <span className={isSelected ? "text-white/90 font-medium" : "text-slate-400 font-medium"}>
                          ₹{v.price}
                        </span>
                        {vQty > 0 && (
                          <span
                            className={clsx(
                              "ml-0.5 px-1.5 py-0.2 rounded-full text-[9px] font-extrabold",
                              isSelected
                                ? "bg-white text-[#087A24]"
                                : "bg-[#087A24] text-white"
                            )}
                          >
                            {vQty}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Price + Add Button Row */}
          <div className="flex items-center justify-between mt-2.5 pt-2 border-t border-slate-700/30">
            <div className="flex flex-col">
              <p className="text-base font-extrabold text-[#087A24] dark:text-emerald-400 tabular-nums">
                {formatCurrency(currentPrice)}
              </p>
              {discountRate > 0 && (
                <p className="text-[10px] text-emerald-600 dark:text-emerald-400 font-semibold">
                  {discountRate}% off
                </p>
              )}
            </div>

            {/* Add / Quantity Controls */}
            {isOutOfStock ? (
              <span className="text-xs text-red-500 font-semibold px-2.5 py-1 rounded-lg bg-red-500/10 border border-red-500/30">
                Out of Stock
              </span>
            ) : activeCartQty === 0 ? (
              <button
                type="button"
                onClick={() => onAdd(currentVariant)}
                className="flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-[#087A24] text-white text-xs font-bold hover:bg-[#075C1B] active:scale-95 transition-all shadow-xs cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>ADD</span>
              </button>
            ) : (
              <div className="flex items-center gap-0 rounded-xl border border-[#087A24] bg-[#087A24]/10 overflow-hidden shadow-2xs">
                <button
                  type="button"
                  onClick={() => onRemove && onRemove(currentVariant)}
                  className="p-1.5 hover:bg-[#087A24]/20 text-[#087A24] dark:text-emerald-400 transition-colors cursor-pointer"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <span className="w-7 text-center text-xs font-extrabold text-slate-100">
                  {activeCartQty}
                </span>
                <button
                  type="button"
                  onClick={() => (!isMaxQtyReached ? onAdd(currentVariant) : undefined)}
                  disabled={isMaxQtyReached}
                  title={isMaxQtyReached ? `Maximum quantity (${MAX_ITEM_QTY}) reached` : "Add one more"}
                  className={clsx(
                    "p-1.5 transition-colors cursor-pointer",
                    isMaxQtyReached
                      ? "opacity-30 cursor-not-allowed text-slate-500"
                      : "hover:bg-[#087A24]/20 text-[#087A24] dark:text-emerald-400"
                  )}
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Expandable Details */}
      <button
        type="button"
        onClick={() => setExpanded(!expanded)}
        className="w-full px-3 py-1.5 flex items-center justify-center gap-1 text-[10px] font-medium text-slate-400 hover:text-slate-200 transition-colors border-t border-slate-700/30 cursor-pointer"
      >
        {expanded ? (
          <>
            Less Details <ChevronUp className="w-3 h-3" />
          </>
        ) : (
          <>
            More Details <ChevronDown className="w-3 h-3" />
          </>
        )}
      </button>

      {expanded && (
        <div className="px-3 pb-3 pt-2 space-y-2 animate-slide-up bg-slate-900/40 border-t border-slate-700/30">
          {item.description && (
            <div>
              <p className="text-[10px] text-slate-400 uppercase font-semibold mb-0.5">
                Description
              </p>
              <p className="text-xs text-slate-300 leading-relaxed">
                {item.description}
              </p>
            </div>
          )}

          <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-700/30">
            <div>
              <p className="text-[9px] text-slate-400 uppercase font-semibold">Category</p>
              <p className="text-xs text-slate-200 font-medium truncate">
                {item.category}
              </p>
            </div>
            <div>
              <p className="text-[9px] text-slate-400 uppercase font-semibold">Subcategory</p>
              <p className="text-xs text-slate-200 font-medium truncate">
                {item.subcategory || "General"}
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}