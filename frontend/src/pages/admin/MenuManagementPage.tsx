// src/pages/admin/MenuManagementPage.tsx
import React, { useState, useEffect, useMemo, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { useAppSelector, useAppDispatch } from "../../store/hooks";
import { fetchMenuItems, fetchMenuCategories } from "../../store/slices/menuSlice";
import { apiGet, apiPost } from "../../api/axios";
import {
  createMenuItem,
  updateMenuItem,
  deleteMenuItem,
  createMenuCategory,
  updateMenuCategory,
  deleteMenuCategory,
} from "../../api/menuApi";
import {
  buildMergedHierarchy,
  saveCustomCategory,
  deleteCustomCategory,
  saveCustomFoodItem,
  deleteCustomFoodItem,
} from "../../utils/posHierarchyData";
import { LOCAL_FOOD_PRESETS } from "../../utils/foodImageMap";
import type { HierarchicalCategory, HierarchicalFoodItem } from "../../types/posHierarchy";
import { formatCurrency, formatDateTime } from "../../utils/formatters";
import {
  UtensilsCrossed,
  Plus,
  Edit2,
  Trash2,
  Search,
  Check,
  FolderPlus,
  Layers,
  ArrowLeft,
  X,
  RefreshCw,
  Database,
  Terminal,
} from "lucide-react";
import { clsx } from "clsx";
import toast from "react-hot-toast";

type MenuTab = "items" | "categories" | "sync";

export default function MenuManagementPage() {
  const navigate = useNavigate();
  const dispatch = useAppDispatch();

  const { items: rawMenuItems } = useAppSelector(
    (s) => s.menu
  );

  const [activeTab, setActiveTab] = useState<MenuTab>("items");
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [vegFilter, setVegFilter] = useState<"all" | "veg" | "non-veg">("all");
  const [refreshKey, setRefreshKey] = useState(0);

  // Dish Form State
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<HierarchicalFoodItem | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formData, setFormData] = useState({
    name: "",
    category: "Chicken",
    subcategory: "Biryani",
    price: 120,
    is_vegetarian: false,
    description: "",
    image_url: "/images/food/chicken-biryani.jpg",
    is_available: true,
    variants: [
      { name: "Half Plate", price: 120 },
      { name: "Full Plate", price: 220 },
    ],
  });

  // Category Form State
  const [isCatFormOpen, setIsCatFormOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState<HierarchicalCategory | null>(null);
  const [catFormData, setCatFormData] = useState({
    name: "",
    image_url: "/images/food/chicken-dish.jpg",
    subcategories: ["General"],
    newSubName: "",
  });

  // BUSY ERP Sync State
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncStatus, setSyncStatus] = useState<any>(null);

  // Load menu items and categories on mount
  useEffect(() => {
    dispatch(fetchMenuItems());
    dispatch(fetchMenuCategories());
    loadSyncStatus();
  }, [dispatch, refreshKey]);

  const loadSyncStatus = async () => {
    try {
      const res = await apiGet<any>("/menu/sync/status");
      setSyncStatus(res.data);
    } catch {
      // silent
    }
  };

  const handleRefresh = useCallback(() => {
    dispatch(fetchMenuItems());
    dispatch(fetchMenuCategories());
    setRefreshKey((k) => k + 1);
  }, [dispatch]);

  // Merge backend items with rich hierarchical categories, photos, and portion variants
  const { categories, items } = useMemo(() => {
    return buildMergedHierarchy((rawMenuItems as any) || []);
  }, [rawMenuItems, refreshKey]);

  // Filtered dishes list
  const filteredDishes = useMemo(() => {
    let result = items;
    if (categoryFilter) {
      result = result.filter(
        (i) => i.category.toLowerCase() === categoryFilter.toLowerCase()
      );
    }
    if (vegFilter === "veg") {
      result = result.filter((i) => i.is_vegetarian);
    } else if (vegFilter === "non-veg") {
      result = result.filter((i) => !i.is_vegetarian);
    }
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      result = result.filter(
        (i) =>
          i.name.toLowerCase().includes(q) ||
          i.category.toLowerCase().includes(q) ||
          i.subcategory.toLowerCase().includes(q)
      );
    }
    return result;
  }, [items, categoryFilter, vegFilter, search]);

  // ─── Dish Actions ──────────────────────────────────────────────────────────
  const handleOpenAddForm = () => {
    setEditingItem(null);
    setFormData({
      name: "",
      category: categories[0]?.name || "Chicken",
      subcategory: "Biryani",
      price: 120,
      is_vegetarian: false,
      description: "",
      image_url: "/images/food/chicken-biryani.jpg",
      is_available: true,
      variants: [
        { name: "Half Plate", price: 120 },
        { name: "Full Plate", price: 220 },
      ],
    });
    setIsFormOpen(true);
  };

  const handleOpenEditForm = (item: HierarchicalFoodItem) => {
    setEditingItem(item);
    setFormData({
      name: item.name,
      category: item.category,
      subcategory: item.subcategory,
      price: item.price,
      is_vegetarian: item.is_vegetarian,
      description: item.description || "",
      image_url: item.image_url || "/images/food/others.jpg",
      is_available: item.is_available,
      variants:
        item.variants.length > 0
          ? item.variants.map((v) => ({ name: v.name, price: v.price }))
          : [{ name: "Standard", price: item.price }],
    });
    setIsFormOpen(true);
  };

  const handleAddVariantRow = () => {
    setFormData((prev) => ({
      ...prev,
      variants: [
        ...prev.variants,
        { name: "Family Pack", price: Math.round(prev.price * 1.8) },
      ],
    }));
  };

  const handleRemoveVariantRow = (index: number) => {
    setFormData((prev) => ({
      ...prev,
      variants: prev.variants.filter((_, i) => i !== index),
    }));
  };

  const handleVariantChange = (
    index: number,
    field: "name" | "price",
    value: string | number
  ) => {
    setFormData((prev) => {
      const nextVars = [...prev.variants];
      if (field === "name") {
        nextVars[index].name = String(value);
      } else {
        nextVars[index].price = Math.max(0, parseFloat(String(value)) || 0);
      }
      return { ...prev, variants: nextVars };
    });
  };

  const handleSubmitItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name.trim()) {
      toast.error("Dish name is required");
      return;
    }

    setIsSubmitting(true);
    try {
      const payload: any = {
        name: formData.name.trim(),
        category: formData.category.trim(),
        price: parseFloat(String(formData.price)) || 0,
        is_vegetarian: formData.is_vegetarian ? 1 : 0,
        description: formData.description.trim(),
        image_url: formData.image_url,
        is_available: formData.is_available ? 1 : 0,
        stock_quantity: 100,
        tax_rate: 5.0,
      };

      let savedId = editingItem?.id;
      if (editingItem) {
        const res: any = await updateMenuItem(editingItem.id, payload);
        if (res?.data?.id) savedId = res.data.id;
        toast.success(`Dish "${formData.name}" updated successfully!`);
      } else {
        const res: any = await createMenuItem(payload);
        if (res?.data?.id) savedId = res.data.id;
        toast.success(`New dish "${formData.name}" added successfully!`);
      }

      // Save custom portion sizes and variants in local hierarchy storage
      const updatedItemObj: HierarchicalFoodItem = {
        id: savedId || editingItem?.id || `item_${Date.now()}`,
        busy_item_id: editingItem?.busy_item_id || `ITM-${Date.now()}`,
        name: formData.name.trim(),
        category: formData.category.trim(),
        subcategory: formData.subcategory.trim() || "General",
        description: formData.description.trim(),
        price: parseFloat(String(formData.price)) || 0,
        is_vegetarian: formData.is_vegetarian,
        image_url: formData.image_url,
        is_available: formData.is_available,
        tax_rate: 5.0,
        discount: 0,
        variants: formData.variants.map((v, i) => ({
          id: `var_${Date.now()}_${i}`,
          name: v.name,
          price: v.price,
          is_default: i === 0,
        })),
      };
      saveCustomFoodItem(updatedItemObj);

      setIsFormOpen(false);
      handleRefresh();
    } catch (err: unknown) {
      const e = err as { message?: string };
      toast.error(e.message || "Failed to save menu item");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteItem = async (item: HierarchicalFoodItem) => {
    if (
      !window.confirm(
        `Are you sure you want to delete "${item.name}" from the menu?`
      )
    ) {
      return;
    }

    try {
      await deleteMenuItem(item.id);
    } catch {
      // Backend may fail if it was only a local preset, continue local removal
    }
    deleteCustomFoodItem(item.id);
    deleteCustomFoodItem(item.name);
    toast.success(`Dish "${item.name}" removed from menu.`);
    handleRefresh();
  };

  // ─── Category Actions ──────────────────────────────────────────────────────
  const handleOpenAddCategory = () => {
    setEditingCategory(null);
    setCatFormData({
      name: "",
      image_url: "/images/food/chicken-dish.jpg",
      subcategories: ["General"],
      newSubName: "",
    });
    setIsCatFormOpen(true);
  };

  const handleOpenEditCategory = (cat: HierarchicalCategory) => {
    setEditingCategory(cat);
    setCatFormData({
      name: cat.name,
      image_url: cat.image_url || "/images/food/others.jpg",
      subcategories: cat.subcategories?.length
        ? cat.subcategories.map((s) => s.name)
        : ["General"],
      newSubName: "",
    });
    setIsCatFormOpen(true);
  };

  const handleAddSubcategory = () => {
    const trimmed = catFormData.newSubName.trim();
    if (!trimmed) return;
    if (
      catFormData.subcategories.some(
        (s) => s.toLowerCase() === trimmed.toLowerCase()
      )
    ) {
      toast.error("Subcategory already added");
      return;
    }
    setCatFormData({
      ...catFormData,
      subcategories: [...catFormData.subcategories, trimmed],
      newSubName: "",
    });
  };

  const handleRemoveSubcategory = (nameToRemove: string) => {
    if (catFormData.subcategories.length <= 1) {
      toast.error("A category must have at least one subcategory");
      return;
    }
    setCatFormData({
      ...catFormData,
      subcategories: catFormData.subcategories.filter((s) => s !== nameToRemove),
    });
  };

  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    const catName = catFormData.name.trim();
    if (!catName) {
      toast.error("Category name is required");
      return;
    }

    setIsSubmitting(true);
    try {
      const subcategoryObjects = catFormData.subcategories.map(
        (subName, idx) => ({
          id: `sub_${catName.toLowerCase().replace(/\s+/g, "_")}_${idx}`,
          name: subName,
          image_url: catFormData.image_url,
        })
      );

      if (editingCategory) {
        try {
          await updateMenuCategory(editingCategory.id, {
            name: catName,
            display_name: catName,
            image_url: catFormData.image_url,
            icon: catFormData.image_url,
          });
        } catch {
          // fallback
        }

        saveCustomCategory({
          id: editingCategory.id,
          name: catName,
          image_url: catFormData.image_url,
          subcategories: subcategoryObjects,
        });

        toast.success(`Category "${catName}" updated successfully!`);
      } else {
        let createdId = `cat_${catName.toLowerCase().replace(/\s+/g, "_")}`;
        try {
          const res = await createMenuCategory({
            name: catName,
            display_name: catName,
            image_url: catFormData.image_url,
            icon: catFormData.image_url,
          });
          if (res?.id) createdId = res.id;
        } catch {
          // fallback
        }

        saveCustomCategory({
          id: createdId,
          name: catName,
          image_url: catFormData.image_url,
          subcategories: subcategoryObjects,
        });

        toast.success(`Category "${catName}" created successfully!`);
      }

      setIsCatFormOpen(false);
      setEditingCategory(null);
      handleRefresh();
    } catch (err: unknown) {
      const e = err as { message?: string };
      toast.error(e.message || "Failed to save category");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteCategory = async (cat: HierarchicalCategory) => {
    if (
      !window.confirm(
        `Are you sure you want to delete category "${cat.name}"? Active dishes under this category will be moved to "Others".`
      )
    ) {
      return;
    }

    try {
      try {
        await deleteMenuCategory(cat.id);
      } catch {
        // fallback
      }
      deleteCustomCategory(cat.id);
      deleteCustomCategory(cat.name);

      toast.success(`Category "${cat.name}" deleted.`);
      if (editingCategory?.id === cat.id) {
        setIsCatFormOpen(false);
        setEditingCategory(null);
      }
      handleRefresh();
    } catch (err: unknown) {
      const e = err as { message?: string };
      toast.error(e.message || "Failed to delete category");
    }
  };

  // ─── BUSY Sync Action ──────────────────────────────────────────────────────
  const handleTriggerBusySync = async () => {
    setIsSyncing(true);
    try {
      const res = await apiPost<any>("/menu/sync");
      toast.success(res.message || "Menu sync triggered with BUSY ERP!");
      loadSyncStatus();
      handleRefresh();
    } catch (err: any) {
      toast.error(err?.message || "Failed to sync with BUSY");
    } finally {
      setIsSyncing(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* ─── Top Page Header & Navigation ─────────────────────────────────── */}
      <div className="bg-white rounded-2xl border border-[#E1E7EB] p-4 sm:p-5 shadow-2xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          {/* Title + Subtitle */}
          <div className="flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-2xl bg-[#E9F7EB] border border-[#087A24]/20 flex items-center justify-center shrink-0 shadow-xs">
              <UtensilsCrossed className="w-5 h-5 text-[#087A24]" />
            </div>
            <div>
              <h1 className="text-lg sm:text-xl font-extrabold text-[#17212B] tracking-tight">
                Menu Management
              </h1>
              <p className="text-xs text-[#64748B] mt-0.5">
                Create, edit, and organize restaurant food dishes, portion sizes, and categories
              </p>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex items-center gap-2.5 flex-wrap">
            {/* View Switcher Tabs */}
            <div className="inline-flex items-center p-1 rounded-xl bg-[#F7F9FA] border border-[#E1E7EB]">
              <button
                type="button"
                onClick={() => {
                  setActiveTab("items");
                  setIsFormOpen(false);
                }}
                className={clsx(
                  "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer",
                  activeTab === "items"
                    ? "bg-[#087A24] text-white shadow-2xs"
                    : "text-[#64748B] hover:text-[#17212B]"
                )}
              >
                <UtensilsCrossed className="w-3.5 h-3.5" />
                <span>Food Items ({items.length})</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveTab("categories");
                  setIsCatFormOpen(false);
                }}
                className={clsx(
                  "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer",
                  activeTab === "categories"
                    ? "bg-[#087A24] text-white shadow-2xs"
                    : "text-[#64748B] hover:text-[#17212B]"
                )}
              >
                <Layers className="w-3.5 h-3.5" />
                <span>Categories ({categories.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("sync")}
                className={clsx(
                  "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer",
                  activeTab === "sync"
                    ? "bg-[#087A24] text-white shadow-2xs"
                    : "text-[#64748B] hover:text-[#17212B]"
                )}
              >
                <Database className="w-3.5 h-3.5" />
                <span>BUSY ERP Sync</span>
              </button>
            </div>

            {/* Quick Action Buttons */}
            {activeTab === "items" && !isFormOpen && (
              <button
                type="button"
                onClick={handleOpenAddForm}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#087A24] hover:bg-[#075C1B] text-white text-xs font-bold transition-all shadow-xs cursor-pointer"
              >
                <Plus className="w-4 h-4 stroke-[2.5]" />
                <span>Add Food Item</span>
              </button>
            )}

            {activeTab === "categories" && !isCatFormOpen && (
              <button
                type="button"
                onClick={handleOpenAddCategory}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#087A24] hover:bg-[#075C1B] text-white text-xs font-bold transition-all shadow-xs cursor-pointer"
              >
                <FolderPlus className="w-4 h-4" />
                <span>Add Category</span>
              </button>
            )}

            {/* Return to POS Terminal Shortcut */}
            <button
              type="button"
              onClick={() => navigate("/admin/pos")}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#E1E7EB] bg-white hover:bg-[#F7F9FA] text-[#17212B] text-xs font-bold transition-all cursor-pointer shadow-2xs"
              title="Open POS Terminal"
            >
              <Terminal className="w-3.5 h-3.5 text-[#087A24]" />
              <span className="hidden sm:inline">POS Terminal</span>
            </button>
          </div>
        </div>
      </div>

      {/* ─── Main Content Views ───────────────────────────────────────────── */}
      {activeTab === "items" && (
        <div className="bg-white rounded-2xl border border-[#E1E7EB] shadow-2xs overflow-hidden">
          {isFormOpen ? (
            /* ══════════════════════════════════════════════════════════════════
               DISH FORM: PREVIEW (LEFT) | INPUT FIELDS (RIGHT)
               ══════════════════════════════════════════════════════════════════ */
            <form onSubmit={handleSubmitItem} className="flex flex-col">
              {/* Form Subheader with Back Button */}
              <div className="px-6 py-3 bg-[#F7F9FA] border-b border-[#E1E7EB] flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => setIsFormOpen(false)}
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-[#64748B] hover:text-[#17212B] cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Back to Dishes List</span>
                </button>
                <span className="text-xs font-extrabold text-[#17212B]">
                  {editingItem ? `Editing: ${editingItem.name}` : "Create Food Item"}
                </span>
              </div>

              {/* 2-Column Split Body */}
              <div className="p-6 grid grid-cols-1 md:grid-cols-12 gap-8">
                {/* ── Left Column (5 Cols): Live Card Preview & Preset Photo Picker ── */}
                <div className="md:col-span-5 space-y-5">
                  <div>
                    <label className="text-xs font-bold text-[#17212B] block mb-2">
                      Menu Card Live Preview
                    </label>
                    <div className="p-4 rounded-2xl border border-[#E1E7EB] bg-white shadow-xs space-y-3">
                      <div className="w-full aspect-4/3 rounded-xl overflow-hidden border border-[#E1E7EB] relative bg-[#F7F9FA]">
                        <img
                          src={formData.image_url}
                          alt="Preview"
                          className="w-full h-full object-cover"
                        />
                        <span
                          className={clsx(
                            "absolute top-2 left-2 w-4 h-4 rounded-xs border flex items-center justify-center bg-white shadow-2xs",
                            formData.is_vegetarian
                              ? "border-emerald-600"
                              : "border-rose-600"
                          )}
                        >
                          <span
                            className={clsx(
                              "w-1.5 h-1.5 rounded-full",
                              formData.is_vegetarian
                                ? "bg-emerald-600"
                                : "bg-rose-600"
                            )}
                          />
                        </span>
                      </div>
                      <div>
                        <p className="text-sm font-bold text-[#17212B] truncate">
                          {formData.name || "Dish Name"}
                        </p>
                        <p className="text-xs text-[#64748B] truncate mt-0.5">
                          {formData.category} · {formData.subcategory || "General"}
                        </p>
                        <p className="text-sm font-extrabold text-[#087A24] mt-1.5 tabular-nums">
                          Starting {formatCurrency(formData.price || 0)}
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Food Type Selector */}
                  <div>
                    <label className="text-xs font-bold text-[#17212B] block mb-1.5">
                      Food Type *
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setFormData({ ...formData, is_vegetarian: true })
                        }
                        className={clsx(
                          "py-2.5 px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer shadow-2xs",
                          formData.is_vegetarian
                            ? "bg-[#E9F7EB] border-[#087A24] text-[#087A24]"
                            : "bg-white border-[#E1E7EB] text-[#64748B] hover:text-[#17212B]"
                        )}
                      >
                        <span className="w-2 h-2 rounded-full bg-emerald-600" />
                        <span>Vegetarian</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setFormData({ ...formData, is_vegetarian: false })
                        }
                        className={clsx(
                          "py-2.5 px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer shadow-2xs",
                          !formData.is_vegetarian
                            ? "bg-rose-50 border-rose-400 text-rose-700"
                            : "bg-white border-[#E1E7EB] text-[#64748B] hover:text-[#17212B]"
                        )}
                      >
                        <span className="w-2 h-2 rounded-full bg-rose-600" />
                        <span>Non-Veg</span>
                      </button>
                    </div>
                  </div>

                  {/* Local High-Res Photo Preset Picker */}
                  <div>
                    <label className="text-xs font-bold text-[#17212B] block mb-1.5">
                      Choose Preset Cover Photo
                    </label>
                    <div className="grid grid-cols-5 gap-2 p-2.5 bg-[#F7F9FA] rounded-xl border border-[#E1E7EB] max-h-48 overflow-y-auto scrollbar-thin">
                      {LOCAL_FOOD_PRESETS.map((preset) => {
                        const isSelected =
                          formData.image_url === preset.localPath;
                        return (
                          <button
                            key={preset.localPath}
                            type="button"
                            onClick={() =>
                              setFormData({
                                ...formData,
                                image_url: preset.localPath,
                              })
                            }
                            className={clsx(
                              "aspect-square rounded-lg overflow-hidden border-2 transition-all cursor-pointer relative",
                              isSelected
                                ? "border-[#087A24] ring-2 ring-[#087A24]/30"
                                : "border-transparent opacity-70 hover:opacity-100"
                            )}
                          >
                            <img
                              src={preset.localPath}
                              alt="Preset"
                              className="w-full h-full object-cover"
                            />
                            {isSelected && (
                              <span className="absolute inset-0 bg-[#087A24]/40 flex items-center justify-center text-white">
                                <Check className="w-4 h-4 stroke-[3]" />
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* ── Right Column (7 Cols): Form Fields & Variants ── */}
                <div className="md:col-span-7 space-y-4">
                  {/* Dish Name */}
                  <div>
                    <label className="text-xs font-bold text-[#17212B] block mb-1">
                      Dish Name *
                    </label>
                    <input
                      type="text"
                      required
                      value={formData.name}
                      onChange={(e) =>
                        setFormData({ ...formData, name: e.target.value })
                      }
                      placeholder="e.g. Chicken Dum Biryani"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[#F7F9FA] border border-[#E1E7EB] text-xs font-semibold text-[#17212B] focus:outline-none focus:border-[#087A24] focus:bg-white"
                    />
                  </div>

                  {/* Category & Subcategory */}
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-xs font-bold text-[#17212B] block mb-1">
                        Category *
                      </label>
                      <select
                        value={formData.category}
                        onChange={(e) =>
                          setFormData({ ...formData, category: e.target.value })
                        }
                        className="w-full px-3.5 py-2.5 rounded-xl bg-[#F7F9FA] border border-[#E1E7EB] text-xs font-semibold text-[#17212B] focus:outline-none focus:border-[#087A24]"
                      >
                        {categories.map((c) => (
                          <option key={c.id} value={c.name}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="text-xs font-bold text-[#17212B] block mb-1">
                        Subcategory
                      </label>
                      <input
                        type="text"
                        value={formData.subcategory}
                        onChange={(e) =>
                          setFormData({
                            ...formData,
                            subcategory: e.target.value,
                          })
                        }
                        placeholder="e.g. Biryani, Curry, Fry"
                        className="w-full px-3.5 py-2.5 rounded-xl bg-[#F7F9FA] border border-[#E1E7EB] text-xs font-semibold text-[#17212B] focus:outline-none focus:border-[#087A24]"
                      />
                    </div>
                  </div>

                  {/* Base Price */}
                  <div>
                    <label className="text-xs font-bold text-[#17212B] block mb-1">
                      Base / Starting Price (₹) *
                    </label>
                    <input
                      type="number"
                      min={0}
                      step="any"
                      required
                      value={formData.price}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          price: parseFloat(e.target.value) || 0,
                        })
                      }
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[#F7F9FA] border border-[#E1E7EB] text-xs font-bold text-[#17212B] tabular-nums focus:outline-none focus:border-[#087A24]"
                    />
                  </div>

                  {/* Description */}
                  <div>
                    <label className="text-xs font-bold text-[#17212B] block mb-1">
                      Short Description
                    </label>
                    <textarea
                      rows={2}
                      value={formData.description}
                      onChange={(e) =>
                        setFormData({ ...formData, description: e.target.value })
                      }
                      placeholder="e.g. Aromatic basmati rice cooked with tender meat & herbs."
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[#F7F9FA] border border-[#E1E7EB] text-xs text-[#17212B] focus:outline-none focus:border-[#087A24] resize-none"
                    />
                  </div>

                  {/* Portion Sizes & Variants Builder */}
                  <div className="p-4 bg-[#F7F9FA] rounded-2xl border border-[#E1E7EB] space-y-3">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-xs font-bold text-[#17212B]">
                          Portion Sizes & Variants
                        </p>
                        <p className="text-[11px] text-[#64748B]">
                          e.g. Half Plate, Full Plate, Family Pack
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={handleAddVariantRow}
                        className="inline-flex items-center gap-1 text-xs font-bold text-[#087A24] hover:underline cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Add Portion</span>
                      </button>
                    </div>

                    <div className="space-y-2">
                      {formData.variants.map((v, idx) => (
                        <div key={idx} className="flex items-center gap-2">
                          <input
                            type="text"
                            value={v.name}
                            onChange={(e) =>
                              handleVariantChange(idx, "name", e.target.value)
                            }
                            placeholder="e.g. Half Plate"
                            className="flex-1 px-3 py-2 rounded-xl bg-white border border-[#E1E7EB] text-xs font-semibold text-[#17212B] focus:outline-none focus:border-[#087A24]"
                          />
                          <div className="w-36 flex items-center">
                            <span className="text-xs font-semibold text-[#64748B] mr-1">
                              ₹
                            </span>
                            <input
                              type="number"
                              min={0}
                              step="any"
                              value={v.price}
                              onChange={(e) =>
                                handleVariantChange(idx, "price", e.target.value)
                              }
                              className="w-full px-3 py-2 rounded-xl bg-white border border-[#E1E7EB] text-xs font-bold text-[#17212B] tabular-nums focus:outline-none focus:border-[#087A24]"
                            />
                          </div>
                          {formData.variants.length > 1 && (
                            <button
                              type="button"
                              onClick={() => handleRemoveVariantRow(idx)}
                              title="Delete portion"
                              className="p-2 text-rose-500 hover:bg-rose-50 rounded-lg cursor-pointer transition-colors"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              {/* Sticky Bottom Actions */}
              <div className="px-6 py-4 border-t border-[#E1E7EB] bg-[#F7F9FA] flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setIsFormOpen(false)}
                  className="px-4 py-2 rounded-xl border border-[#E1E7EB] text-xs font-bold text-[#64748B] hover:text-[#17212B] bg-white cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-6 py-2.5 rounded-xl bg-[#087A24] hover:bg-[#075C1B] text-white text-xs font-bold shadow-xs cursor-pointer disabled:opacity-50 transition-colors"
                >
                  {isSubmitting
                    ? "Saving Dish..."
                    : editingItem
                    ? "Update Dish"
                    : "Save New Dish"}
                </button>
              </div>
            </form>
          ) : (
            /* ══════════════════════════════════════════════════════════════════
               DISHES LIST VIEW
               ══════════════════════════════════════════════════════════════════ */
            <div className="p-5 space-y-4">
              {/* Search and Filters Bar */}
              <div className="flex flex-wrap items-center gap-3">
                <div className="relative flex-1 min-w-[220px]">
                  <Search className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search dish by name, category, or subcategory..."
                    className="w-full h-10 pl-10 pr-3 rounded-xl bg-[#F7F9FA] border border-[#E1E7EB] text-xs text-[#17212B] placeholder:text-[#64748B] focus:outline-none focus:border-[#087A24] focus:bg-white"
                  />
                </div>

                {/* Category Dropdown */}
                <select
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value)}
                  className="h-10 px-3.5 rounded-xl bg-[#F7F9FA] border border-[#E1E7EB] text-xs font-semibold text-[#17212B] focus:outline-none focus:border-[#087A24]"
                >
                  <option value="">All Categories ({categories.length})</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.name}>
                      {c.name}
                    </option>
                  ))}
                </select>

                {/* Veg / Non-Veg Filter */}
                <div className="inline-flex items-center p-1 rounded-xl bg-[#F7F9FA] border border-[#E1E7EB]">
                  <button
                    type="button"
                    onClick={() => setVegFilter("all")}
                    className={clsx(
                      "px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer",
                      vegFilter === "all"
                        ? "bg-white text-[#17212B] shadow-2xs border border-[#E1E7EB]"
                        : "text-[#64748B] hover:text-[#17212B]"
                    )}
                  >
                    All
                  </button>
                  <button
                    type="button"
                    onClick={() => setVegFilter("veg")}
                    className={clsx(
                      "inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer",
                      vegFilter === "veg"
                        ? "bg-emerald-50 text-emerald-700 shadow-2xs border border-emerald-300"
                        : "text-[#64748B] hover:text-emerald-700"
                    )}
                  >
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-600" />
                    <span>Veg</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setVegFilter("non-veg")}
                    className={clsx(
                      "inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer",
                      vegFilter === "non-veg"
                        ? "bg-rose-50 text-rose-700 shadow-2xs border border-rose-300"
                        : "text-[#64748B] hover:text-rose-700"
                    )}
                  >
                    <span className="w-1.5 h-1.5 rounded-full bg-rose-600" />
                    <span>Non-Veg</span>
                  </button>
                </div>
              </div>

              {/* Dishes Grid */}
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
                {filteredDishes.length === 0 ? (
                  <div className="col-span-full py-16 text-center text-[#64748B]">
                    <UtensilsCrossed className="w-8 h-8 text-[#94A3B8] mx-auto mb-2" />
                    <p className="text-xs font-semibold">
                      No food items found matching your filters.
                    </p>
                  </div>
                ) : (
                  filteredDishes.map((dish) => (
                    <div
                      key={dish.id}
                      className="p-3.5 rounded-2xl border border-[#E1E7EB] bg-white hover:border-[#087A24]/40 hover:shadow-xs transition-all flex items-center justify-between gap-3 group"
                    >
                      {/* Image + Info */}
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-14 h-14 rounded-xl overflow-hidden shrink-0 border border-[#E1E7EB] relative bg-[#F7F9FA]">
                          <img
                            src={dish.image_url}
                            alt={dish.name}
                            className="w-full h-full object-cover"
                          />
                          <span
                            className={clsx(
                              "absolute top-1 left-1 w-2.5 h-2.5 rounded-full border border-white",
                              dish.is_vegetarian
                                ? "bg-emerald-600"
                                : "bg-rose-600"
                            )}
                          />
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-[#17212B] truncate group-hover:text-[#087A24] transition-colors">
                            {dish.name}
                          </p>
                          <p className="text-[11px] text-[#64748B] truncate mt-0.5">
                            {dish.category} · {dish.subcategory || "General"}
                          </p>
                          <p className="text-xs font-extrabold text-[#087A24] mt-1 tabular-nums">
                            {formatCurrency(dish.price)}
                          </p>
                        </div>
                      </div>

                      {/* Portions & Actions */}
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="px-2 py-0.5 rounded-lg text-[10px] font-bold bg-[#F7F9FA] border border-[#E1E7EB] text-[#64748B]">
                          {dish.variants.length} size{dish.variants.length !== 1 ? "s" : ""}
                        </span>

                        <button
                          type="button"
                          onClick={() => handleOpenEditForm(dish)}
                          title="Edit dish"
                          className="p-1.5 rounded-lg text-[#64748B] hover:text-[#087A24] hover:bg-[#E9F7EB] cursor-pointer transition-colors"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>

                        <button
                          type="button"
                          onClick={() => handleDeleteItem(dish)}
                          title="Delete dish"
                          className="p-1.5 rounded-lg text-[#64748B] hover:text-rose-600 hover:bg-rose-50 cursor-pointer transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ─── Categories View ──────────────────────────────────────────────── */}
      {activeTab === "categories" && (
        <div className="bg-white rounded-2xl border border-[#E1E7EB] shadow-2xs p-5 space-y-4">
          {/* Category Add / Edit Form */}
          {isCatFormOpen && (
            <div className="p-5 rounded-2xl bg-[#F7F9FA] border border-[#E1E7EB] space-y-4 shadow-2xs">
              <div className="flex items-center justify-between border-b border-[#E1E7EB] pb-3">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-xl bg-[#E9F7EB] border border-[#087A24]/30 flex items-center justify-center">
                    <Layers className="w-4 h-4 text-[#087A24]" />
                  </div>
                  <h4 className="text-sm font-extrabold text-[#17212B]">
                    {editingCategory
                      ? `Edit Category: ${editingCategory.name}`
                      : "Create New Menu Category"}
                  </h4>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setIsCatFormOpen(false);
                    setEditingCategory(null);
                  }}
                  className="p-1.5 rounded-lg text-[#64748B] hover:text-[#17212B] hover:bg-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleSaveCategory} className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-12 gap-6">
                  {/* Left Column (5 cols): Live Preview & Photo Selector */}
                  <div className="md:col-span-5 space-y-3">
                    <label className="text-xs font-bold text-[#17212B] block">
                      Category Photo
                    </label>

                    {/* Live Preview Card */}
                    <div className="p-3.5 rounded-xl bg-white border border-[#E1E7EB] flex items-center gap-3 shadow-2xs">
                      <div className="w-16 h-16 rounded-xl overflow-hidden border border-[#E1E7EB] bg-[#F7F9FA] shrink-0">
                        <img
                          src={catFormData.image_url}
                          alt="Preview"
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-[#17212B] truncate">
                          {catFormData.name || "Category Name"}
                        </p>
                        <p className="text-xs text-[#64748B]">
                          {catFormData.subcategories.length} subcategories
                        </p>
                        <span className="inline-block mt-1 px-2 py-0.5 rounded-md bg-[#E9F7EB] text-[#087A24] text-[10px] font-bold">
                          Cover Photo
                        </span>
                      </div>
                    </div>

                    {/* Photo Presets Grid */}
                    <div>
                      <label className="text-xs font-bold text-[#64748B] block mb-1.5">
                        Choose Photo Preset (Local High-Res)
                      </label>
                      <div className="grid grid-cols-5 gap-2 p-2 bg-white rounded-xl border border-[#E1E7EB] max-h-40 overflow-y-auto scrollbar-thin">
                        {LOCAL_FOOD_PRESETS.map((preset) => {
                          const isSelected =
                            catFormData.image_url === preset.localPath;
                          return (
                            <button
                              key={preset.localPath}
                              type="button"
                              onClick={() =>
                                setCatFormData({
                                  ...catFormData,
                                  image_url: preset.localPath,
                                })
                              }
                              className={clsx(
                                "aspect-square rounded-lg overflow-hidden border-2 transition-all cursor-pointer relative",
                                isSelected
                                  ? "border-[#087A24] ring-2 ring-[#087A24]/30"
                                  : "border-transparent opacity-70 hover:opacity-100"
                              )}
                            >
                              <img
                                src={preset.localPath}
                                alt="Preset"
                                className="w-full h-full object-cover"
                              />
                              {isSelected && (
                                <span className="absolute inset-0 bg-[#087A24]/40 flex items-center justify-center text-white">
                                  <Check className="w-4 h-4 stroke-[3]" />
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>

                  {/* Right Column (7 cols): Name & Subcategories */}
                  <div className="md:col-span-7 space-y-4">
                    {/* Category Name */}
                    <div>
                      <label className="text-xs font-bold text-[#17212B] block mb-1">
                        Category Name *
                      </label>
                      <input
                        type="text"
                        required
                        value={catFormData.name}
                        onChange={(e) =>
                          setCatFormData({ ...catFormData, name: e.target.value })
                        }
                        placeholder="e.g. Desserts, Sandwiches, Soups, Chicken"
                        className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-[#E1E7EB] text-xs font-semibold text-[#17212B] focus:outline-none focus:border-[#087A24]"
                      />
                    </div>

                    {/* Subcategories Manager */}
                    <div>
                      <label className="text-xs font-bold text-[#17212B] block mb-1">
                        Subcategories ({catFormData.subcategories.length})
                      </label>
                      <div className="flex gap-2 mb-2">
                        <input
                          type="text"
                          value={catFormData.newSubName}
                          onChange={(e) =>
                            setCatFormData({
                              ...catFormData,
                              newSubName: e.target.value,
                            })
                          }
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              handleAddSubcategory();
                            }
                          }}
                          placeholder="Add subcategory (e.g. Biryani, Curry, Fry)..."
                          className="flex-1 px-3.5 py-2 rounded-xl bg-white border border-[#E1E7EB] text-xs font-semibold text-[#17212B] focus:outline-none focus:border-[#087A24]"
                        />
                        <button
                          type="button"
                          onClick={handleAddSubcategory}
                          className="px-4 py-2 rounded-xl bg-[#087A24] text-white text-xs font-bold hover:bg-[#075C1B] cursor-pointer"
                        >
                          Add
                        </button>
                      </div>

                      {/* Subcategory Badges */}
                      <div className="flex flex-wrap gap-2 p-2.5 rounded-xl bg-white border border-[#E1E7EB] min-h-[46px] max-h-36 overflow-y-auto scrollbar-thin">
                        {catFormData.subcategories.map((subName) => (
                          <span
                            key={subName}
                            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[#F7F9FA] border border-[#E1E7EB] text-xs font-bold text-[#17212B]"
                          >
                            <span>{subName}</span>
                            <button
                              type="button"
                              onClick={() => handleRemoveSubcategory(subName)}
                              className="text-[#64748B] hover:text-rose-600 cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Form Actions Footer */}
                <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-[#E1E7EB]">
                  <button
                    type="button"
                    onClick={() => {
                      setIsCatFormOpen(false);
                      setEditingCategory(null);
                    }}
                    className="px-4 py-2 rounded-xl border border-[#E1E7EB] text-xs font-semibold text-[#64748B] hover:text-[#17212B] bg-white cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="px-6 py-2 rounded-xl bg-[#087A24] text-white text-xs font-bold hover:bg-[#075C1B] cursor-pointer shadow-xs disabled:opacity-50"
                  >
                    {isSubmitting
                      ? "Saving..."
                      : editingCategory
                      ? "Update Category"
                      : "Save Category"}
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* Category Cards Grid with Edit & Delete */}
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
            {categories.map((cat) => {
              const isCurrentlyEditing = editingCategory?.id === cat.id;
              return (
                <div
                  key={cat.id}
                  className={clsx(
                    "p-4 rounded-2xl border bg-white flex flex-col items-center text-center shadow-2xs transition-all relative group",
                    isCurrentlyEditing
                      ? "border-[#087A24] ring-2 ring-[#087A24]/20"
                      : "border-[#E1E7EB] hover:border-[#087A24]/40"
                  )}
                >
                  {/* Edit & Delete Action Buttons */}
                  <div className="absolute top-2.5 right-2.5 flex items-center gap-1 z-10">
                    <button
                      type="button"
                      onClick={() => handleOpenEditCategory(cat)}
                      title={`Edit category ${cat.name}`}
                      className="p-1.5 rounded-lg bg-white/95 shadow-2xs border border-[#E1E7EB] text-[#64748B] hover:text-[#087A24] hover:bg-[#E9F7EB] cursor-pointer transition-colors"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteCategory(cat)}
                      title={`Delete category ${cat.name}`}
                      className="p-1.5 rounded-lg bg-white/95 shadow-2xs border border-[#E1E7EB] text-[#64748B] hover:text-rose-600 hover:bg-rose-50 cursor-pointer transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {/* Photo */}
                  <div className="w-20 h-20 rounded-2xl overflow-hidden shrink-0 border border-[#E1E7EB] mb-3 bg-[#F7F9FA]">
                    <img
                      src={cat.image_url}
                      alt={cat.name}
                      className="w-full h-full object-cover"
                    />
                  </div>

                  {/* Name */}
                  <span className="text-sm font-bold text-[#17212B] truncate w-full block">
                    {cat.name}
                  </span>
                  <span className="text-xs font-semibold text-[#64748B] mt-0.5">
                    {cat.subcategories?.length || 0} subcategories
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ─── BUSY ERP Sync View ───────────────────────────────────────────── */}
      {activeTab === "sync" && (
        <div className="bg-white rounded-2xl border border-[#E1E7EB] shadow-2xs p-6 space-y-6">
          <div className="flex items-center justify-between border-b border-[#E1E7EB] pb-4">
            <div>
              <h3 className="text-base font-extrabold text-[#17212B]">
                BUSY ERP Accounting Integration
              </h3>
              <p className="text-xs text-[#64748B] mt-0.5">
                Synchronize food inventory, items, sales accounts, and tax rates directly from BUSY
              </p>
            </div>
            <button
              type="button"
              onClick={handleTriggerBusySync}
              disabled={isSyncing}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#087A24] hover:bg-[#075C1B] text-white text-xs font-bold transition-all shadow-xs cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={clsx("w-4 h-4", isSyncing && "animate-spin")} />
              <span>{isSyncing ? "Syncing..." : "Sync From BUSY Now"}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="p-4 rounded-xl bg-[#F7F9FA] border border-[#E1E7EB]">
              <p className="text-xs text-[#64748B] font-semibold">Total Menu Items</p>
              <p className="text-xl font-extrabold text-[#17212B] mt-1 tabular-nums">
                {items.length}
              </p>
            </div>
            <div className="p-4 rounded-xl bg-[#F7F9FA] border border-[#E1E7EB]">
              <p className="text-xs text-[#64748B] font-semibold">Last Synced Status</p>
              <p className="text-sm font-extrabold text-[#087A24] mt-1">
                {syncStatus?.sync_status || "Active / Ready"}
              </p>
            </div>
            <div className="p-4 rounded-xl bg-[#F7F9FA] border border-[#E1E7EB]">
              <p className="text-xs text-[#64748B] font-semibold">Last Sync Timestamp</p>
              <p className="text-xs font-bold text-[#17212B] mt-1">
                {syncStatus?.last_synced_at ? formatDateTime(syncStatus.last_synced_at) : "Never synced"}
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
