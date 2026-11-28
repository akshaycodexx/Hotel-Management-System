import React from "react";
import { clsx } from "clsx";
import type { KitchenStats as KitchenStatsType } from "../../types/kitchen";
import { formatElapsedTime } from "../../utils/formatters";
import {
  ClipboardList, ChefHat, Bell, CheckCircle2,
  Clock, AlertTriangle,
} from "lucide-react";

interface KitchenStatsProps {
  stats: KitchenStatsType | null;
  className?: string;
}

export default function KitchenStats({
  stats,
  className,
}: KitchenStatsProps) {
  if (!stats) return null;

  const statCards = [
    {
      label: "In Queue",
      value: stats.total_in_queue,
      icon: <ClipboardList className="w-4 h-4" />,
      color: "text-purple-400",
      bgColor: "bg-purple-500/10 border-purple-500/20",
    },
    {
      label: "Preparing",
      value: stats.total_preparing,
      icon: <ChefHat className="w-4 h-4" />,
      color: "text-orange-400",
      bgColor: "bg-orange-500/10 border-orange-500/20",
    },
    {
      label: "Ready",
      value: stats.total_ready,
      icon: <Bell className="w-4 h-4" />,
      color: "text-lime-400",
      bgColor: "bg-lime-500/10 border-lime-500/20",
    },
    {
      label: "Served Today",
      value: stats.total_served_today,
      icon: <CheckCircle2 className="w-4 h-4" />,
      color: "text-teal-400",
      bgColor: "bg-teal-500/10 border-teal-500/20",
    },
    {
      label: "Avg Prep Time",
      value: `${stats.avg_preparation_time_minutes}m`,
      icon: <Clock className="w-4 h-4" />,
      color: "text-blue-400",
      bgColor: "bg-blue-500/10 border-blue-500/20",
    },
    {
      label: "Oldest Order",
      value: formatElapsedTime(stats.oldest_order_minutes),
      icon: <AlertTriangle className="w-4 h-4" />,
      color:
        stats.oldest_order_minutes > 25
          ? "text-red-400"
          : stats.oldest_order_minutes > 15
          ? "text-amber-400"
          : "text-slate-400",
      bgColor:
        stats.oldest_order_minutes > 25
          ? "bg-red-500/10 border-red-500/20"
          : "bg-slate-800/40 border-slate-700/30",
    },
  ];

  return (
    <div className={clsx("grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3", className)}>
      {statCards.map((stat) => (
        <div
          key={stat.label}
          className={clsx(
            "flex flex-col items-center gap-1.5 p-3 rounded-xl border",
            stat.bgColor
          )}
        >
          <span className={stat.color}>{stat.icon}</span>
          <span
            className={clsx("text-lg font-bold", stat.color)}
          >
            {stat.value}
          </span>
          <span className="text-[10px] text-slate-500 font-medium">
            {stat.label}
          </span>
        </div>
      ))}
    </div>
  );
}