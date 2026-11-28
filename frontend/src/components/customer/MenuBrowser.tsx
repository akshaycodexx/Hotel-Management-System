import { useState, useEffect, useMemo, useCallback } from "react";
import { useParams } from "react-router-dom";
import { clsx } from "clsx";
import { useAppDispatch, useAppSelector } from "../../store/hooks";
import { fetchMenuItems, fetchMenuCategories, setSelectedCategory, setSearchQuery } from "../../store/slices/menuSlice";
import { addItem, removeItem } from "../../store/slices/cartSlice";
import type { MenuItem } from "../../types/menu";
import MenuCard, { type MenuItemWithVariants } from "./MenuCard";
import MenuCategoryFilter, { type CustomerMenuCategoryItem } from "./MenuCategoryFilter";
import SearchBar from "../common/SearchBar";
import ChefLoader from "../ChefLoader";
import EmptyState from "../common/EmptyState";
import { UtensilsCrossed, RefreshCw } from "lucide-react";
import { buildMergedHierarchy } from "../../utils/posHierarchyData";
import type { MenuItemVariant } from "../../types/posHierarchy";

export default function MenuBrowser() {
  const { tableId } = useParams<{ tableId: string }>();
  const dispatch = useAppDispatch();
  const session = useAppSelector((state) => state.session.currentSession);
  const { items, selectedCategory, searchQuery, isLoading, error } =
    useAppSelector((state) => state.menu);
  const cartItems = useAppSelector((state) => state.cart.items);
  const [vegFilter, setVegFilter] = useState<"all" | "veg" | "non-veg">("all");

  const activeTableId = tableId || session?.table_id || undefined;
  const activeTenantId = session?.tenant_id || undefined;

  useEffect(() => {
    dispatch(fetchMenuItems({ table_id: activeTableId, tenant_id: activeTenantId }));
    dispatch(fetchMenuCategories({ table_id: activeTableId, tenant_id: activeTenantId }));
  }, [dispatch, activeTableId, activeTenantId]);

  // Merge backend items with rich hierarchical categories, photos, and portion variants
  const { categories: allHierarchyCategories, items: allHierarchyItems } = useMemo(() => {
    return buildMergedHierarchy(items as any);
  }, [items]);

  // Convert hierarchical food items to MenuItemWithVariants
  const convertedItems: MenuItemWithVariants[] = useMemo(() => {
    return allHierarchyItems.map((h) => ({
      id: h.id as any,
      busy_item_id: h.busy_item_id || h.id,
      name: h.name,
      category: h.category,
      subcategory: h.subcategory,
      description: h.description,
      price: h.price,
      is_vegetarian: h.is_vegetarian,
      image_url: h.image_url,
      is_available: h.is_available,
      tax_rate: h.tax_rate,
      discount: h.discount,
      variants: h.variants,
    }));
  }, [allHierarchyItems]);

  // Build display categories with photo thumbnails and live item counts
  const displayCategories: CustomerMenuCategoryItem[] = useMemo(() => {
    return allHierarchyCategories.map((c) => {
      const count = convertedItems.filter(
        (it) => it.category.toLowerCase() === c.name.toLowerCase()
      ).length;
      return {
        id: c.id,
        name: c.name,
        display_name: c.name,
        image_url: c.image_url,
        item_count: count,
      };
    });
  }, [allHierarchyCategories, convertedItems]);

  // Filter items by category, veg status and search
  const filteredItems = useMemo(() => {
    let result = convertedItems;

    if (selectedCategory) {
      result = result.filter(
        (item) => item.category.toLowerCase() === selectedCategory.toLowerCase()
      );
    }

    if (vegFilter === "veg") {
      result = result.filter((item) => Boolean(item.is_vegetarian));
    } else if (vegFilter === "non-veg") {
      result = result.filter((item) => !Boolean(item.is_vegetarian));
    }

    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      result = result.filter(
        (item) =>
          item.name.toLowerCase().includes(q) ||
          item.category.toLowerCase().includes(q) ||
          (item.subcategory && item.subcategory.toLowerCase().includes(q)) ||
          (item.description && item.description.toLowerCase().includes(q))
      );
    }

    return result;
  }, [convertedItems, selectedCategory, vegFilter, searchQuery]);

  // Group items by category for display
  const groupedItems = useMemo(() => {
    if (selectedCategory || searchQuery) return { "": filteredItems };

    const groups: Record<string, MenuItemWithVariants[]> = {};
    filteredItems.forEach((item) => {
      const cat = item.category || "General";
      if (!groups[cat]) groups[cat] = [];
      groups[cat].push(item);
    });
    return groups;
  }, [filteredItems, selectedCategory, searchQuery]);

  // Helper for variant cart ID
  const getVariantCartId = (item: MenuItemWithVariants, variant?: MenuItemVariant) => {
    const baseId = String(item.busy_item_id || item.id || "").trim();
    if (!variant || variant.name === "Standard") return baseId;
    return `${baseId}__${variant.name}`;
  };

  // Add item with chosen portion variant
  const handleAddToCart = useCallback(
    (item: MenuItemWithVariants, variant?: MenuItemVariant) => {
      const chosenVar = variant || (item.variants && item.variants.length > 0 ? item.variants[0] : undefined);
      const varSuffix = chosenVar && chosenVar.name !== "Standard" ? ` (${chosenVar.name})` : "";
      const cartId = getVariantCartId(item, chosenVar);
      const price = chosenVar ? chosenVar.price : item.price;

      const itemToAdd: MenuItem = {
        ...item,
        busy_item_id: cartId,
        name: `${item.name}${varSuffix}`,
        price,
      };

      dispatch(addItem(itemToAdd));
    },
    [dispatch]
  );

  // Remove item or variant from cart
  const handleDecrease = useCallback(
    (item: MenuItemWithVariants, variant?: MenuItemVariant) => {
      const chosenVar = variant || (item.variants && item.variants.length > 0 ? item.variants[0] : undefined);
      const cartId = getVariantCartId(item, chosenVar);
      dispatch(removeItem(cartId));
    },
    [dispatch]
  );

  // Get cart quantity for specific variant
  const getVariantQuantity = useCallback(
    (item: MenuItemWithVariants, variant: MenuItemVariant) => {
      const cartId = getVariantCartId(item, variant);
      const cartItem = cartItems.find((ci) => String(ci.busy_item_id || "").trim() === cartId);
      return cartItem?.quantity || 0;
    },
    [cartItems]
  );

  // Total quantity across all variants of this dish
  const getItemTotalQuantity = useCallback(
    (item: MenuItemWithVariants) => {
      const baseId = String(item.busy_item_id || item.id || "").trim();
      return cartItems
        .filter((ci) => {
          const cId = String(ci.busy_item_id || "").trim();
          return cId === baseId || cId.startsWith(`${baseId}__`);
        })
        .reduce((sum, ci) => sum + (ci.quantity || 0), 0);
    },
    [cartItems]
  );

  if (isLoading && items.length === 0) {
    return (
      <div className="flex-1 flex items-center justify-center min-h-64">
        <ChefLoader variant="inline" />
      </div>
    );
  }

  if (error && items.length === 0) {
    return (
      <EmptyState
        emoji="⚠️"
        title="Failed to Load Menu"
        description={error}
        action={{
          label: "Retry",
          onClick: () => {
            dispatch(fetchMenuItems());
            dispatch(fetchMenuCategories());
          },
          icon: <RefreshCw className="w-4 h-4" />,
        }}
      />
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {/* Search */}
      <SearchBar
        value={searchQuery}
        onChange={(val) => dispatch(setSearchQuery(val))}
        placeholder="Search dishes, categories..."
        size="md"
        variant="filled"
      />

      {/* Veg / Non-Veg Quick Filter Switch */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => setVegFilter("all")}
          className={clsx(
            "px-3 py-1.5 rounded-xl text-xs font-bold transition-all border cursor-pointer",
            vegFilter === "all"
              ? "bg-[#087A24] text-white border-[#087A24] shadow-xs"
              : "bg-slate-800/80 text-slate-200 border-slate-700/60 hover:text-emerald-500"
          )}
        >
          All Dishes
        </button>
        <button
          type="button"
          onClick={() => setVegFilter("veg")}
          className={clsx(
            "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all border cursor-pointer",
            vegFilter === "veg"
              ? "bg-[#E9F7EB] dark:bg-emerald-950/40 text-[#087A24] dark:text-emerald-400 border-[#087A24] shadow-xs"
              : "bg-slate-800/80 text-slate-200 border-slate-700/60 hover:text-emerald-600"
          )}
        >
          <span className="w-2.5 h-2.5 rounded-full bg-emerald-600 shrink-0" />
          <span>Veg Only</span>
        </button>
        <button
          type="button"
          onClick={() => setVegFilter("non-veg")}
          className={clsx(
            "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all border cursor-pointer",
            vegFilter === "non-veg"
              ? "bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-400 border-rose-400 shadow-xs"
              : "bg-slate-800/80 text-slate-200 border-slate-700/60 hover:text-rose-600"
          )}
        >
          <span className="w-2.5 h-2.5 rounded-full bg-rose-600 shrink-0" />
          <span>Non-Veg</span>
        </button>
      </div>

      {/* Category Filter with Photo Thumbnails */}
      <MenuCategoryFilter
        categories={displayCategories}
        selectedCategory={selectedCategory}
        onSelect={(cat) => dispatch(setSelectedCategory(cat))}
      />

      {/* Items */}
      {filteredItems.length === 0 ? (
        <EmptyState
          icon={<UtensilsCrossed className="w-8 h-8 text-slate-400" />}
          title="No Dishes Found"
          description={
            searchQuery
              ? `No items matching "${searchQuery}"`
              : "No items available in this category"
          }
          size="sm"
          action={
            searchQuery || selectedCategory
              ? {
                label: "Clear Filters",
                onClick: () => {
                  dispatch(setSearchQuery(""));
                  dispatch(setSelectedCategory(null));
                },
                variant: "outline",
              }
              : undefined
          }
        />
      ) : (
        <div className="space-y-6">
          {Object.entries(groupedItems).map(([category, categoryItems]) => (
            <div key={category || "all"}>
              {category && !selectedCategory && !searchQuery && (
                <h2 className="text-sm font-extrabold text-slate-100 uppercase tracking-wider mb-3 flex items-center gap-2">
                  <span className="w-1.5 h-4 rounded-full bg-[#087A24]" />
                  <span>{category}</span>
                  <span className="text-xs text-slate-400 font-semibold normal-case">
                    ({categoryItems.length} items)
                  </span>
                </h2>
              )}
              <div className="grid grid-cols-1 gap-3">
                {categoryItems.map((item) => (
                  <MenuCard
                    key={item.id}
                    item={item}
                    cartQuantity={getItemTotalQuantity(item)}
                    getVariantQuantity={(v) => getVariantQuantity(item, v)}
                    onAdd={(variant) => handleAddToCart(item, variant)}
                    onRemove={(variant) => handleDecrease(item, variant)}
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Loading indicator for menu refresh */}
      {isLoading && items.length > 0 && (
        <div className="flex justify-center py-2">
          <ChefLoader variant="inline" className="!min-h-24 py-2 [&>svg]:w-24" />
        </div>
      )}
    </div>
  );
}