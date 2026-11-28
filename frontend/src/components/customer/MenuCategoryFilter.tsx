import { useRef } from "react";
import { clsx } from "clsx";
import type { MenuCategory } from "../../types/menu";
import { ChevronLeft, ChevronRight, Grid3X3 } from "lucide-react";

export interface CustomerMenuCategoryItem {
  id: string;
  name: string;
  display_name?: string;
  image_url?: string;
  item_count?: number;
}

interface MenuCategoryFilterProps {
  categories: (MenuCategory | CustomerMenuCategoryItem)[];
  selectedCategory: string | null;
  onSelect: (category: string | null) => void;
}

export default function MenuCategoryFilter({
  categories,
  selectedCategory,
  onSelect,
}: MenuCategoryFilterProps) {
  const scrollRef = useRef<HTMLDivElement>(null);

  const scroll = (direction: "left" | "right") => {
    if (scrollRef.current) {
      const scrollAmount = 160;
      scrollRef.current.scrollBy({
        left: direction === "left" ? -scrollAmount : scrollAmount,
        behavior: "smooth",
      });
    }
  };

  if (!categories || categories.length === 0) return null;

  return (
    <div className="relative group">
      {/* Left Scroll Arrow */}
      <button
        type="button"
        onClick={() => scroll("left")}
        className="absolute left-0 top-1/2 -translate-y-1/2 z-10 w-7 h-7 rounded-full bg-slate-800/90 border border-slate-700/60 flex items-center justify-center text-slate-300 hover:text-slate-100 shadow-lg opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
      >
        <ChevronLeft className="w-3.5 h-3.5" />
      </button>

      {/* Scrollable Filter Strip */}
      <div
        ref={scrollRef}
        className="flex items-center gap-2 overflow-x-auto scrollbar-hide py-1 px-1"
      >
        {/* All Categories */}
        <button
          type="button"
          onClick={() => onSelect(null)}
          className={clsx(
            "shrink-0 flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all duration-200 border cursor-pointer",
            selectedCategory === null
              ? "bg-[#087A24] text-white border-[#087A24] shadow-xs"
              : "bg-slate-800/80 text-slate-200 border-slate-700/70 hover:border-[#087A24]/40"
          )}
        >
          <Grid3X3 className="w-3.5 h-3.5" />
          <span>All</span>
        </button>

        {/* Category Chips */}
        {categories.map((cat) => {
          const isSelected = selectedCategory === cat.name;
          const imageUrl = (cat as CustomerMenuCategoryItem).image_url;
          const itemCount = cat.item_count ?? 0;

          return (
            <button
              type="button"
              key={cat.id}
              onClick={() => onSelect(isSelected ? null : cat.name)}
              className={clsx(
                "shrink-0 flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-bold transition-all duration-200 border cursor-pointer",
                isSelected
                  ? "bg-[#087A24] text-white border-[#087A24] shadow-xs"
                  : "bg-slate-800/80 text-slate-200 border-slate-700/70 hover:border-[#087A24]/40"
              )}
            >
              {imageUrl ? (
                <img
                  src={imageUrl}
                  alt={cat.name}
                  className="w-5 h-5 rounded-md object-cover shrink-0 border border-slate-700/50"
                />
              ) : (
                <span className="w-2 h-2 rounded-full bg-emerald-600 shrink-0" />
              )}
              <span className="whitespace-nowrap">
                {cat.display_name || cat.name}
              </span>
              {itemCount > 0 && (
                <span
                  className={clsx(
                    "px-1.5 py-0.5 rounded-full text-[10px] font-bold font-mono",
                    isSelected
                      ? "bg-white/20 text-white"
                      : "bg-slate-700/30 text-slate-300"
                  )}
                >
                  {itemCount}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Right Scroll Arrow */}
      <button
        type="button"
        onClick={() => scroll("right")}
        className="absolute right-0 top-1/2 -translate-y-1/2 z-10 w-7 h-7 rounded-full bg-slate-800/90 border border-slate-700/60 flex items-center justify-center text-slate-300 hover:text-slate-100 shadow-lg opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
      >
        <ChevronRight className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}