// src/components/pos/PosHierarchicalMenu.tsx
import { useState, useMemo, useEffect } from "react";
import type {
  HierarchicalCategory,
  HierarchicalFoodItem,
  HierarchicalSubcategory,
  MenuItemVariant,
  MenuHierarchyLevel,
} from "../../types/posHierarchy";
import { formatCurrency } from "../../utils/formatters";
import {
  Home,
  ChevronRight,
  ArrowLeft,
  Search,
  X,
  Plus,
  Minus,
  ShoppingBag,
  CheckCircle,
} from "lucide-react";
import { clsx } from "clsx";

interface PosHierarchicalMenuProps {
  categories: HierarchicalCategory[];
  items: HierarchicalFoodItem[];
  onAddToCart: (
    item: HierarchicalFoodItem,
    variant: MenuItemVariant,
    quantity: number
  ) => void;
  onQuickAddItem?: (item: HierarchicalFoodItem) => void;
  selectedItemOverride?: HierarchicalFoodItem | null;
  onClearItemOverride?: () => void;
}

export default function PosHierarchicalMenu({
  categories,
  items,
  onAddToCart,
  selectedItemOverride,
  onClearItemOverride,
}: PosHierarchicalMenuProps) {
  // Navigation State
  const [level, setLevel] = useState<MenuHierarchyLevel>("MAIN_CATEGORIES");
  const [selectedCategory, setSelectedCategory] = useState<HierarchicalCategory | null>(null);
  const [selectedSubcategory, setSelectedSubcategory] = useState<HierarchicalSubcategory | null>(null);
  const [selectedItem, setSelectedItem] = useState<HierarchicalFoodItem | null>(null);

  // Variant & Quantity Selection State (Step 4)
  const [selectedVariant, setSelectedVariant] = useState<MenuItemVariant | null>(null);
  const [quantity, setQuantity] = useState<number>(1);

  // Search & Veg/Non-Veg Filter State
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [vegFilter, setVegFilter] = useState<"all" | "veg" | "non-veg">("all");

  // ─── Filtered Items & Categories ─────────────────────────────────────────
  // All items belonging to the selected category
  const itemsForSelectedCategory = useMemo(() => {
    if (!selectedCategory) return [];
    const catName = selectedCategory.name.toLowerCase().trim();
    return items.filter((item) => {
      const itemCat = (item.category || "").toLowerCase().trim();
      return (
        itemCat === catName ||
        itemCat.includes(catName) ||
        catName.includes(itemCat)
      );
    });
  }, [items, selectedCategory]);

  // Subcategories for the selected category (preset + dynamically discovered from items)
  const subcategoriesForSelectedCategory = useMemo(() => {
    if (!selectedCategory) return [];
    const baseSubs = selectedCategory.subcategories || [];
    const seen = new Set<string>();
    const res: HierarchicalSubcategory[] = [];

    // First add from base preset
    for (const s of baseSubs) {
      const key = s.name.toLowerCase().trim();
      if (!seen.has(key)) {
        seen.add(key);
        res.push(s);
      }
    }

    // Then add any unique subcategory from actual items in this category
    for (const item of itemsForSelectedCategory) {
      if (item.subcategory && item.subcategory.toLowerCase().trim() !== "general") {
        const key = item.subcategory.toLowerCase().trim();
        if (!seen.has(key)) {
          seen.add(key);
          res.push({
            id: `sub_${selectedCategory.id}_${key.replace(/\s+/g, "_")}`,
            name: item.subcategory,
            image_url: item.image_url || selectedCategory.image_url,
          });
        }
      }
    }

    return res;
  }, [selectedCategory, itemsForSelectedCategory]);

  // Items filtered by selected subcategory (or all if none selected)
  const itemsForSelectedSubcategory = useMemo(() => {
    if (!selectedCategory) return [];
    if (!selectedSubcategory || selectedSubcategory.name.toLowerCase().trim() === "all") {
      return itemsForSelectedCategory;
    }
    const subName = selectedSubcategory.name.toLowerCase().trim();

    const filtered = itemsForSelectedCategory.filter((item) => {
      const itemSub = (item.subcategory || "").toLowerCase().trim();
      return (
        itemSub === subName ||
        itemSub.includes(subName) ||
        subName.includes(itemSub)
      );
    });

    // Fallback: If no dishes match the exact subcategory name, show all items so screen is never blank!
    return filtered.length > 0 ? filtered : itemsForSelectedCategory;
  }, [itemsForSelectedCategory, selectedCategory, selectedSubcategory]);

  // Popular items in the selected category
  const popularItems = useMemo(() => {
    if (itemsForSelectedCategory.length > 0) {
      const popular = itemsForSelectedCategory.filter((i) => i.is_popular);
      return popular.length > 0 ? popular : itemsForSelectedCategory.slice(0, 4);
    }
    return [];
  }, [itemsForSelectedCategory]);

  // Global search across all items
  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return items.filter(
      (i) =>
        i.name.toLowerCase().includes(q) ||
        i.category.toLowerCase().includes(q) ||
        i.subcategory.toLowerCase().includes(q)
    );
  }, [items, searchQuery]);

  // Veg/Non-Veg Filtered collections
  const displayedCategories = useMemo(() => {
    if (vegFilter === "all") return categories;
    return categories.filter((cat) => {
      const catItems = items.filter((it) => {
        const c1 = it.category.toLowerCase().trim();
        const c2 = cat.name.toLowerCase().trim();
        return c1 === c2 || c1.includes(c2) || c2.includes(c1);
      });
      if (catItems.length === 0) return true;
      return vegFilter === "veg"
        ? catItems.some((it) => it.is_vegetarian)
        : catItems.some((it) => !it.is_vegetarian);
    });
  }, [categories, items, vegFilter]);

  const displayedItemsForSelectedSubcategory = useMemo(() => {
    if (vegFilter === "all") return itemsForSelectedSubcategory;
    return itemsForSelectedSubcategory.filter((i) =>
      vegFilter === "veg" ? i.is_vegetarian : !i.is_vegetarian
    );
  }, [itemsForSelectedSubcategory, vegFilter]);

  const displayedPopularItems = useMemo(() => {
    if (vegFilter === "all") return popularItems;
    return popularItems.filter((i) =>
      vegFilter === "veg" ? i.is_vegetarian : !i.is_vegetarian
    );
  }, [popularItems, vegFilter]);

  const displayedSearchResults = useMemo(() => {
    if (vegFilter === "all") return searchResults;
    return searchResults.filter((i) =>
      vegFilter === "veg" ? i.is_vegetarian : !i.is_vegetarian
    );
  }, [searchResults, vegFilter]);

  // ─── Navigation Handlers ─────────────────────────────────────────────────
  const handleSelectCategory = (cat: HierarchicalCategory) => {
    setSelectedCategory(cat);
    setSelectedSubcategory(null); // Defaults to "All" dishes
    setLevel("FOOD_ITEMS"); // Immediately display all dishes in 3-column grid with horizontal subcategory pills!
  };

  const handleSelectSubcategory = (sub: HierarchicalSubcategory | null) => {
    setSelectedSubcategory(sub);
    setLevel("FOOD_ITEMS");
  };

  const handleSelectItem = (item: HierarchicalFoodItem) => {
    setSelectedItem(item);
    const defaultVar =
      item.variants.find((v) => v.is_default) || item.variants[0] || {
        id: `var_${item.id}_default`,
        name: "Standard",
        price: item.price,
      };
    setSelectedVariant(defaultVar);
    setQuantity(1);
    setLevel("VARIANT_SELECTION");
  };

  // External trigger (e.g. clicking an item from Frequently Ordered sidebar)
  useEffect(() => {
    if (selectedItemOverride) {
      handleSelectItem(selectedItemOverride);
      if (onClearItemOverride) {
        onClearItemOverride();
      }
    }
  }, [selectedItemOverride]);

  const handleBack = () => {
    if (level === "VARIANT_SELECTION") {
      setLevel("FOOD_ITEMS");
    } else if (level === "FOOD_ITEMS" || level === "SUBCATEGORIES") {
      setLevel("MAIN_CATEGORIES");
      setSelectedCategory(null);
      setSelectedSubcategory(null);
      setSelectedItem(null);
    }
  };

  const handleBreadcrumbClick = (target: "home" | "category" | "subcategory") => {
    if (target === "home") {
      setLevel("MAIN_CATEGORIES");
      setSelectedCategory(null);
      setSelectedSubcategory(null);
      setSelectedItem(null);
    } else if (target === "category" && selectedCategory) {
      setLevel("FOOD_ITEMS");
      setSelectedSubcategory(null);
      setSelectedItem(null);
    } else if (target === "subcategory" && selectedSubcategory) {
      setLevel("FOOD_ITEMS");
      setSelectedItem(null);
    }
  };

  // Add to cart action
  const handleConfirmAddToCart = () => {
    if (!selectedItem || !selectedVariant) return;
    onAddToCart(selectedItem, selectedVariant, quantity);
    setLevel("FOOD_ITEMS");
  };

  const currentVariantPrice = selectedVariant?.price ?? selectedItem?.price ?? 0;
  const currentTotalAmount = currentVariantPrice * quantity;

  return (
    <div className="flex-1 flex flex-col h-full bg-[#FFFFFF] rounded-2xl border border-[#E1E7EB] shadow-xs overflow-hidden">
      {/* ══════════════════════════════════════════════════════════════════════
          TOP BREADCRUMB & HEADER CONTROLS BAR
         ══════════════════════════════════════════════════════════════════════ */}
      <div className="shrink-0 px-4 py-3 sm:px-5 sm:py-3.5 border-b border-[#E1E7EB] flex items-center justify-between gap-3 bg-[#FFFFFF]">
        {/* Left: Breadcrumbs or Food Categories Title */}
        <div className="flex items-center gap-2 min-w-0">
          {level === "MAIN_CATEGORIES" ? (
            <h2 className="text-base sm:text-lg font-bold text-[#17212B] tracking-tight">
              Food Categories
            </h2>
          ) : (
            <div className="flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-[#64748B] overflow-x-auto scrollbar-hide py-0.5">
              <button
                type="button"
                onClick={() => handleBreadcrumbClick("home")}
                className="inline-flex items-center gap-1 hover:text-[#087A24] text-[#17212B] transition-colors cursor-pointer shrink-0"
              >
                <Home className="w-4 h-4 text-[#087A24]" />
              </button>

              {selectedCategory && (
                <>
                  <ChevronRight className="w-3.5 h-3.5 text-[#64748B] shrink-0" />
                  <button
                    type="button"
                    onClick={() => handleBreadcrumbClick("category")}
                    className={clsx(
                      "hover:text-[#087A24] transition-colors cursor-pointer shrink-0 truncate max-w-[120px]",
                      level === "SUBCATEGORIES" ? "text-[#087A24] font-bold" : "text-[#17212B]"
                    )}
                  >
                    {selectedCategory.name}
                  </button>
                </>
              )}

              {selectedSubcategory && (level === "FOOD_ITEMS" || level === "VARIANT_SELECTION") && (
                <>
                  <ChevronRight className="w-3.5 h-3.5 text-[#64748B] shrink-0" />
                  <button
                    type="button"
                    onClick={() => handleBreadcrumbClick("subcategory")}
                    className={clsx(
                      "hover:text-[#087A24] transition-colors cursor-pointer shrink-0 truncate max-w-[120px]",
                      level === "FOOD_ITEMS" ? "text-[#087A24] font-bold" : "text-[#17212B]"
                    )}
                  >
                    {selectedSubcategory.name}
                  </button>
                </>
              )}

              {selectedItem && level === "VARIANT_SELECTION" && (
                <>
                  <ChevronRight className="w-3.5 h-3.5 text-[#64748B] shrink-0" />
                  <span className="text-[#087A24] font-bold truncate max-w-[160px]">
                    {selectedItem.name}
                  </span>
                </>
              )}
            </div>
          )}
        </div>

        {/* Right: Veg/Non-Veg Filter + Search Input + Back Button */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {level !== "MAIN_CATEGORIES" && (
            <button
              type="button"
              onClick={handleBack}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#E1E7EB] bg-[#FFFFFF] hover:bg-[#F7F9FA] text-xs font-bold text-[#17212B] transition-all cursor-pointer shadow-2xs active:scale-[0.98]"
            >
              <ArrowLeft className="w-3.5 h-3.5 text-[#17212B]" />
              <span>Back</span>
            </button>
          )}

          {/* ─── Veg / Non-Veg Quick Filter Switch ─── */}
          <div className="inline-flex items-center p-0.5 rounded-xl bg-[#F7F9FA] border border-[#E1E7EB]">
            <button
              type="button"
              onClick={() => setVegFilter("all")}
              className={clsx(
                "px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer",
                vegFilter === "all"
                  ? "bg-[#087A24] text-white shadow-2xs"
                  : "text-[#64748B] hover:text-[#17212B]"
              )}
            >
              All
            </button>
            <button
              type="button"
              onClick={() => setVegFilter("veg")}
              className={clsx(
                "inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer",
                vegFilter === "veg"
                  ? "bg-[#E9F7EB] text-[#087A24] border border-[#087A24]/30 shadow-2xs"
                  : "text-[#64748B] hover:text-emerald-700"
              )}
            >
              <span className="w-2 h-2 rounded-full bg-emerald-600 shrink-0" />
              <span>Veg</span>
            </button>
            <button
              type="button"
              onClick={() => setVegFilter("non-veg")}
              className={clsx(
                "inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer",
                vegFilter === "non-veg"
                  ? "bg-rose-50 text-rose-700 border border-rose-300 shadow-2xs"
                  : "text-[#64748B] hover:text-rose-700"
              )}
            >
              <span className="w-2 h-2 rounded-full bg-rose-600 shrink-0" />
              <span>Non-Veg</span>
            </button>
          </div>

          {/* Quick Search Bar */}
          <div className="relative w-36 sm:w-48">
            <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search category..."
              className="w-full h-8 sm:h-9 pl-8 pr-7 rounded-xl bg-[#F7F9FA] border border-[#E1E7EB] text-xs text-[#17212B] placeholder:text-[#64748B] focus:outline-none focus:border-[#087A24] focus:ring-1 focus:ring-[#087A24]/20 transition-all"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-[#64748B] hover:text-[#17212B] cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* ══════════════════════════════════════════════════════════════════════
          MAIN CONTENT AREA (STEPS 1 TO 4 OR SEARCH RESULTS - 3x3 GRID)
         ══════════════════════════════════════════════════════════════════════ */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-5">
        {/* ─── LIVE SEARCH RESULTS VIEW ─── */}
        {searchQuery.trim() !== "" ? (
          <div>
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#64748B]">
                Search Results ({displayedSearchResults.length})
              </h3>
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className="text-xs font-semibold text-[#087A24] hover:underline cursor-pointer"
              >
                Clear Search
              </button>
            </div>

            {displayedSearchResults.length === 0 ? (
              <div className="py-12 text-center text-[#64748B]">
                <p className="text-sm font-semibold">No food items found matching "{searchQuery}"</p>
                <p className="text-xs mt-1 text-[#64748B]/70">Try searching for chicken, biryani, roti, etc.</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3.5 sm:gap-4">
                {displayedSearchResults.map((item) => (
                  <ItemCard
                    key={item.id}
                    item={item}
                    isSelected={selectedItem?.id === item.id}
                    onClick={() => {
                      setSearchQuery("");
                      handleSelectItem(item);
                    }}
                  />
                ))}
              </div>
            )}
          </div>
        ) : level === "MAIN_CATEGORIES" ? (
          /* ══════════════════════════════════════════════════════════════════
             SCREEN 1: MAIN CATEGORIES (STEP 1)
             3-Column (3x3) Grid of Categories
             ══════════════════════════════════════════════════════════════════ */
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3.5 sm:gap-4">
            {displayedCategories.map((cat) => {
              const isSelected = selectedCategory?.id === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => handleSelectCategory(cat)}
                  className={clsx(
                    "flex flex-col items-center justify-between p-3.5 sm:p-4 rounded-2xl border transition-all text-center select-none cursor-pointer group min-h-[140px] sm:min-h-[155px]",
                    isSelected
                      ? "border-[#087A24] bg-[#E9F7EB] ring-2 ring-[#087A24]/30 shadow-sm"
                      : "border-[#E1E7EB] bg-[#FFFFFF] hover:border-[#087A24]/60 hover:shadow-md hover:-translate-y-0.5"
                  )}
                >
                  <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-xl flex items-center justify-center overflow-hidden shrink-0">
                    <img
                      src={cat.image_url}
                      alt={cat.name}
                      className="w-full h-full object-cover rounded-xl group-hover:scale-105 transition-transform duration-200"
                      loading="lazy"
                    />
                  </div>
                  <span
                    className={clsx(
                      "mt-2 text-xs sm:text-sm font-bold tracking-tight block truncate w-full",
                      isSelected ? "text-[#087A24]" : "text-[#17212B]"
                    )}
                  >
                    {cat.name}
                  </span>
                </button>
              );
            })}
          </div>
        ) : level === "SUBCATEGORIES" || level === "FOOD_ITEMS" ? (
          /* ══════════════════════════════════════════════════════════════════
             SCREEN 2 & 3: FOOD ITEMS GRID WITH HORIZONTAL SUBCATEGORY PILLS
             ══════════════════════════════════════════════════════════════════ */
          <div className="space-y-4">
            {/* Header: Category Name + Subcategories Filter Bar */}
            <div className="flex flex-col gap-2.5 pb-2 border-b border-[#E1E7EB]">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <h3 className="text-base sm:text-lg font-bold text-[#17212B] tracking-tight">
                    {selectedCategory?.name}
                  </h3>
                  {selectedSubcategory && (
                    <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-[#E9F7EB] text-[#087A24] border border-[#087A24]/30">
                      {selectedSubcategory.name}
                    </span>
                  )}
                </div>
                <span className="text-xs font-semibold text-[#64748B]">
                  {displayedItemsForSelectedSubcategory.length}{" "}
                  {displayedItemsForSelectedSubcategory.length === 1 ? "dish" : "dishes"}
                </span>
              </div>

              {/* Subcategories Horizontal Filter Bar */}
              {subcategoriesForSelectedCategory.length > 0 && (
                <div className="flex items-center gap-2 overflow-x-auto pb-1 pt-0.5 scrollbar-hide">
                  {/* "All" Filter Pill */}
                  <button
                    type="button"
                    onClick={() => setSelectedSubcategory(null)}
                    className={clsx(
                      "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all shrink-0 cursor-pointer shadow-2xs",
                      !selectedSubcategory || selectedSubcategory.name.toLowerCase() === "all"
                        ? "bg-[#087A24] text-white ring-2 ring-[#087A24]/20 shadow-xs"
                        : "bg-[#F7F9FA] text-[#64748B] hover:text-[#17212B] border border-[#E1E7EB] hover:bg-white"
                    )}
                  >
                    <span>All</span>
                    <span
                      className={clsx(
                        "text-[10px] px-1.5 py-0.2 rounded-full font-extrabold",
                        !selectedSubcategory || selectedSubcategory.name.toLowerCase() === "all"
                          ? "bg-white/25 text-white"
                          : "bg-slate-200 text-slate-700"
                      )}
                    >
                      {itemsForSelectedCategory.length}
                    </span>
                  </button>

                  {/* Individual Subcategory Pills */}
                  {subcategoriesForSelectedCategory.map((sub) => {
                    const isSelected =
                      selectedSubcategory?.id === sub.id ||
                      selectedSubcategory?.name.toLowerCase().trim() === sub.name.toLowerCase().trim();

                    const count = itemsForSelectedCategory.filter((it) => {
                      const itemSub = (it.subcategory || "").toLowerCase().trim();
                      const sName = sub.name.toLowerCase().trim();
                      return itemSub === sName || itemSub.includes(sName) || sName.includes(itemSub);
                    }).length;

                    return (
                      <button
                        key={sub.id}
                        type="button"
                        onClick={() => {
                          if (isSelected) {
                            setSelectedSubcategory(null); // Deselect back to all
                          } else {
                            handleSelectSubcategory(sub);
                          }
                        }}
                        className={clsx(
                          "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all shrink-0 cursor-pointer shadow-2xs",
                          isSelected
                            ? "bg-[#087A24] text-white ring-2 ring-[#087A24]/20 shadow-xs"
                            : "bg-[#F7F9FA] text-[#64748B] hover:text-[#17212B] border border-[#E1E7EB] hover:bg-white"
                        )}
                      >
                        <span>{sub.name}</span>
                        {count > 0 && (
                          <span
                            className={clsx(
                              "text-[10px] px-1.5 py-0.2 rounded-full font-extrabold",
                              isSelected ? "bg-white/25 text-white" : "bg-slate-200 text-slate-700"
                            )}
                          >
                            {count}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Dishes Grid (3-Column 3x3 POS Grid) */}
            {displayedItemsForSelectedSubcategory.length === 0 ? (
              <div className="py-14 text-center text-[#64748B] space-y-2">
                <p className="text-sm font-bold text-[#17212B]">
                  No {vegFilter !== "all" ? vegFilter : ""} dishes found
                </p>
                <p className="text-xs text-[#64748B]">
                  {vegFilter !== "all"
                    ? `There are no ${vegFilter} items in this category.`
                    : `No items available under ${selectedCategory?.name}.`}
                </p>
                {vegFilter !== "all" && (
                  <button
                    type="button"
                    onClick={() => setVegFilter("all")}
                    className="mt-2 inline-flex items-center px-3 py-1.5 rounded-xl bg-[#087A24] text-white text-xs font-bold shadow-xs cursor-pointer hover:bg-[#075C1B]"
                  >
                    Show All Items
                  </button>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3.5 sm:gap-4">
                {displayedItemsForSelectedSubcategory.map((item) => (
                  <ItemCard
                    key={item.id}
                    item={item}
                    isSelected={selectedItem?.id === item.id}
                    onClick={() => handleSelectItem(item)}
                  />
                ))}
              </div>
            )}
          </div>
        ) : (
          /* ══════════════════════════════════════════════════════════════════
             SCREEN 4: VARIANT / PORTION SELECTION (STEP 4)
             Spacious, Responsive Layout with Zero Overflow or Clipping
             ══════════════════════════════════════════════════════════════════ */
          selectedItem && (
            <div className="flex flex-col p-4 sm:p-6 bg-[#FFFFFF] rounded-2xl border border-[#E1E7EB] shadow-xs space-y-6">
              {/* Top Row: Dish Photo + Title + Badge + Description */}
              <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4 sm:gap-5 pb-5 border-b border-[#E1E7EB]">
                {/* Dish Photo */}
                <div className="w-24 h-24 sm:w-28 sm:h-28 rounded-2xl overflow-hidden shrink-0 border border-[#E1E7EB] shadow-xs bg-[#F7F9FA]">
                  <img
                    src={selectedItem.image_url}
                    alt={selectedItem.name}
                    className="w-full h-full object-cover"
                  />
                </div>

                {/* Dish Details */}
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1.5 flex-wrap">
                    <span
                      className={clsx(
                        "w-4 h-4 rounded-xs border flex items-center justify-center shrink-0",
                        selectedItem.is_vegetarian
                          ? "border-emerald-600 bg-white"
                          : "border-rose-600 bg-white"
                      )}
                      title={selectedItem.is_vegetarian ? "Vegetarian" : "Non-Vegetarian"}
                    >
                      <span
                        className={clsx(
                          "w-2 h-2 rounded-full",
                          selectedItem.is_vegetarian ? "bg-emerald-600" : "bg-rose-600"
                        )}
                      />
                    </span>
                    <span className="text-xs font-semibold text-[#64748B]">
                      {selectedItem.is_vegetarian ? "Vegetarian" : "Non-Vegetarian"}
                    </span>
                    <span className="text-xs text-[#64748B]">•</span>
                    <span className="text-xs font-semibold text-[#087A24]">
                      {selectedItem.category}
                    </span>
                  </div>

                  <h2 className="text-lg sm:text-xl font-extrabold text-[#17212B] tracking-tight truncate">
                    {selectedItem.name}
                  </h2>

                  <p className="text-xs sm:text-sm text-[#64748B] leading-relaxed mt-1 line-clamp-2">
                    {selectedItem.description}
                  </p>
                </div>
              </div>

              {/* Middle Section: Choose Portion */}
              <div>
                <h4 className="text-xs font-bold uppercase tracking-wider text-[#17212B] mb-3">
                  Choose Portion
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
                  {selectedItem.variants.map((v) => {
                    const isVarSelected = selectedVariant?.id === v.id;
                    return (
                      <button
                        key={v.id}
                        type="button"
                        onClick={() => setSelectedVariant(v)}
                        className={clsx(
                          "flex items-center justify-between p-3.5 rounded-xl border transition-all cursor-pointer text-left select-none",
                          isVarSelected
                            ? "border-[#087A24] bg-[#E9F7EB] ring-1 ring-[#087A24] shadow-2xs"
                            : "border-[#E1E7EB] bg-[#FFFFFF] hover:border-[#087A24]/40 hover:bg-[#F7F9FA]"
                        )}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className={clsx(
                              "w-4 h-4 rounded-full border flex items-center justify-center shrink-0 transition-colors",
                              isVarSelected
                                ? "border-[#087A24] bg-[#087A24]"
                                : "border-[#64748B]/40 bg-white"
                            )}
                          >
                            {isVarSelected && (
                              <span className="w-1.5 h-1.5 rounded-full bg-white" />
                            )}
                          </span>
                          <span
                            className={clsx(
                              "text-xs font-bold truncate",
                              isVarSelected ? "text-[#087A24]" : "text-[#17212B]"
                            )}
                          >
                            {v.name}
                          </span>
                        </div>
                        <span
                          className={clsx(
                            "text-xs font-extrabold shrink-0 tabular-nums ml-2",
                            isVarSelected ? "text-[#087A24]" : "text-[#17212B]"
                          )}
                        >
                          {formatCurrency(v.price)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Bottom Row: Quantity Controller + Big Green Add to Order CTA Button */}
              <div className="pt-4 border-t border-[#E1E7EB] flex items-center gap-3">
                {/* Quantity Counter */}
                <div className="inline-flex items-center border border-[#E1E7EB] rounded-xl bg-[#F7F9FA] p-1 shadow-2xs shrink-0">
                  <button
                    type="button"
                    onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                    disabled={quantity <= 1}
                    className="w-9 h-9 rounded-lg flex items-center justify-center text-[#17212B] hover:bg-white active:bg-slate-200 disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer transition-colors"
                    title="Decrease quantity"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <span className="w-10 text-center text-sm font-extrabold text-[#17212B] tabular-nums select-none">
                    {quantity}
                  </span>
                  <button
                    type="button"
                    onClick={() => setQuantity((q) => Math.min(99, q + 1))}
                    className="w-9 h-9 rounded-lg flex items-center justify-center text-[#17212B] hover:bg-white active:bg-slate-200 cursor-pointer transition-colors"
                    title="Increase quantity"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* Big Green Add to Order Button */}
                <button
                  type="button"
                  onClick={handleConfirmAddToCart}
                  className="flex-1 min-w-0 h-11 sm:h-12 px-4 sm:px-6 rounded-xl bg-[#087A24] hover:bg-[#075C1B] active:scale-[0.99] text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-all cursor-pointer shadow-sm shadow-emerald-800/15"
                >
                  <ShoppingBag className="w-4 h-4 stroke-[2.5] shrink-0" />
                  <span className="truncate">
                    Add to Order:  {formatCurrency(currentTotalAmount)}
                  </span>
                </button>
              </div>
            </div>
          )
        )}
      </div>
    </div>
  );
}

// ─── Sub-Component: Item Card ──────────────────────────────────────────────
interface ItemCardProps {
  item: HierarchicalFoodItem;
  isSelected?: boolean;
  onClick: () => void;
}

function ItemCard({ item, isSelected = false, onClick }: ItemCardProps) {
  const isOutOfStock = !item.is_available;

  return (
    <button
      type="button"
      onClick={isOutOfStock ? undefined : onClick}
      disabled={isOutOfStock}
      className={clsx(
        "flex flex-col justify-between p-3 rounded-2xl border transition-all text-left select-none group bg-[#FFFFFF] min-h-[175px] relative",
        isOutOfStock
          ? "border-slate-200 opacity-60 grayscale-[35%] cursor-not-allowed bg-slate-50/80"
          : isSelected
            ? "border-[#087A24] bg-[#E9F7EB] ring-2 ring-[#087A24]/30 shadow-sm cursor-pointer"
            : "border-[#E1E7EB] hover:border-[#087A24]/60 hover:shadow-md hover:-translate-y-0.5 cursor-pointer"
      )}
    >
      {/* Top Veg/Non-Veg Badge & Sold Out Badge */}
      <div className="flex items-center justify-between mb-1.5 w-full">
        <span
          className={clsx(
            "w-3.5 h-3.5 rounded-xs border flex items-center justify-center shrink-0",
            item.is_vegetarian ? "border-emerald-600 bg-white" : "border-rose-600 bg-white"
          )}
          title={item.is_vegetarian ? "Vegetarian" : "Non-Vegetarian"}
        >
          <span
            className={clsx(
              "w-1.5 h-1.5 rounded-full",
              item.is_vegetarian ? "bg-emerald-600" : "bg-rose-600"
            )}
          />
        </span>
        {isOutOfStock ? (
          <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-rose-100 text-rose-700 border border-rose-200 shrink-0">
            Sold Out
          </span>
        ) : isSelected ? (
          <CheckCircle className="w-3.5 h-3.5 text-[#087A24]" />
        ) : null}
      </div>

      {/* Dish Photo */}
      <div className="w-full h-24 rounded-xl flex items-center justify-center overflow-hidden shrink-0 relative">
        <img
          src={item.image_url}
          alt={item.name}
          className={clsx(
            "w-full h-full object-cover rounded-xl transition-transform duration-200",
            !isOutOfStock && "group-hover:scale-105"
          )}
          loading="lazy"
        />
        {isOutOfStock && (
          <div className="absolute inset-0 bg-slate-900/35 backdrop-blur-[1px] flex items-center justify-center">
            <span className="px-2.5 py-1 rounded-md bg-rose-600/95 text-white font-black text-[11px] uppercase tracking-wider shadow">
              Out of Stock
            </span>
          </div>
        )}
      </div>

      {/* Title & Starting Price */}
      <div className="mt-2 w-full">
        <p className="text-xs font-bold text-[#17212B] truncate block">{item.name}</p>
        <p
          className={clsx(
            "text-xs font-extrabold mt-0.5 tabular-nums",
            isOutOfStock ? "text-slate-400 line-through" : "text-[#17212B]"
          )}
        >
          {formatCurrency(item.price)}
        </p>
      </div>
    </button>
  );
}
