import React from "react";
import { useAppDispatch, useAppSelector } from "../../store/hooks";
import { setFilters, resetFilters } from "../../store/slices/kitchenSlice";
import { Filter, RotateCcw, Eye, EyeOff } from "lucide-react";
import { clsx } from "clsx";

export default function KitchenFilters() {
  const dispatch = useAppDispatch();
  const filters = useAppSelector((state) => state.kitchen.filters);

  const toggles = [
    { key: "show_queue" as const, label: "Queue", color: "purple" },
    { key: "show_preparing" as const, label: "Preparing", color: "orange" },
    { key: "show_ready" as const, label: "Ready", color: "lime" },
    { key: "show_served" as const, label: "Served", color: "teal" },
  ];

  const colorMap: Record<string, { active: string; inactive: string }> = {
    purple: {
      active: "bg-purple-500/20 border-purple-500/40 text-purple-400",
      inactive: "bg-slate-800/40 border-slate-700/30 text-slate-500",
    },
    orange: {
      active: "bg-orange-500/20 border-orange-500/40 text-orange-400",
      inactive: "bg-slate-800/40 border-slate-700/30 text-slate-500",
    },
    lime: {
      active: "bg-lime-500/20 border-lime-500/40 text-lime-400",
      inactive: "bg-slate-800/40 border-slate-700/30 text-slate-500",
    },
    teal: {
      active: "bg-teal-500/20 border-teal-500/40 text-teal-400",
      inactive: "bg-slate-800/40 border-slate-700/30 text-slate-500",
    },
  };

  return (
    <div className="flex items-center gap-2 px-3 sm:px-6 py-2.5 bg-slate-900/90 border-b border-slate-800/80 shrink-0 flex-wrap">
      <div className="flex items-center gap-1.5 shrink-0">
        <Filter className="w-3.5 h-3.5 text-slate-400" />
        <span className="text-xs text-slate-400 font-medium hidden sm:inline">
          Filter Columns:
        </span>
      </div>

      <div className="flex items-center gap-1.5 flex-wrap flex-1">
        {toggles.map(({ key, label, color }) => {
          const isActive = filters[key];
          const colors = colorMap[color];
          return (
            <button
              key={key}
              onClick={() =>
                dispatch(setFilters({ [key]: !isActive }))
              }
              className={clsx(
                "flex items-center gap-1.5 px-2.5 sm:px-3 py-1 rounded-lg text-xs font-medium border transition-all duration-200 whitespace-nowrap",
                isActive ? colors.active : colors.inactive
              )}
            >
              {isActive ? (
                <Eye className="w-3 h-3" />
              ) : (
                <EyeOff className="w-3 h-3" />
              )}
              {label}
            </button>
          );
        })}
      </div>

      <button
        onClick={() => dispatch(resetFilters())}
        className="flex items-center gap-1 text-xs text-slate-500 hover:text-slate-300 transition-colors shrink-0"
      >
        <RotateCcw className="w-3 h-3" />
        <span className="hidden sm:inline">Reset</span>
      </button>
    </div>
  );
}