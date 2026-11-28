import type { OrderRound } from "./round";
import type { TableInfo } from "./session";

export interface KitchenOrderCard {
  round: OrderRound;
  table: TableInfo;
  customer_name: string;
  session_code: string;
  order_type?: "Dine-In" | "Takeaway" | "Counter" | string;
  order_source?: string;
  token_number?: string | null;
  payment_status?: string;
  time_since_approval: number;
  is_priority: boolean;
  priority_reason?: string;
}

export interface KitchenStats {
  total_in_queue: number;
  total_preparing: number;
  total_ready: number;
  total_served_today: number;
  avg_preparation_time_minutes: number;
  oldest_order_minutes: number;
}

export interface KitchenFilters {
  show_queue: boolean;
  show_preparing: boolean;
  show_ready: boolean;
  show_served: boolean;
  table_filter?: string;
}

export interface KitchenState {
  orders: KitchenOrderCard[];
  stats: KitchenStats | null;
  filters: KitchenFilters;
  isLoading: boolean;
  lastRefreshed: string | null;
  error: string | null;
}

export interface KitchenTimerProps {
  startTime: string;
  warningThresholdMinutes?: number;
  dangerThresholdMinutes?: number;
}

export interface KitchenColumn {
  id: "queue" | "preparing" | "ready" | "served";
  title: string;
  color: string;
  accentBorder: string;
  headerColor: string;
  badgeColor: string;
  icon: string;
  status_filter: string[];
}

export const KITCHEN_COLUMNS: KitchenColumn[] = [
  {
    id: "queue",
    title: "In Queue",
    color: "bg-slate-900/60 border-slate-800/80 shadow-md",
    accentBorder: "border-t-[3px] border-t-purple-500",
    headerColor: "bg-purple-500/15 text-purple-400 border-purple-500/30",
    badgeColor: "bg-purple-500/20 text-purple-300 border border-purple-500/30",
    icon: "ClipboardList",
    status_filter: [
      "Approved",
      "In Kitchen Queue",
    ],
  },
  {
    id: "preparing",
    title: "Preparing",
    color: "bg-slate-900/60 border-slate-800/80 shadow-md",
    accentBorder: "border-t-[3px] border-t-amber-500",
    headerColor: "bg-amber-500/15 text-amber-400 border-amber-500/30",
    badgeColor: "bg-amber-500/20 text-amber-300 border border-amber-500/30",
    icon: "ChefHat",
    status_filter: ["Kitchen Accepted", "Accepted", "Preparing"],
  },
  {
    id: "ready",
    title: "Ready",
    color: "bg-slate-900/60 border-slate-800/80 shadow-md",
    accentBorder: "border-t-[3px] border-t-emerald-500",
    headerColor: "bg-emerald-500/15 text-emerald-400 border-emerald-500/30",
    badgeColor: "bg-emerald-500/20 text-emerald-300 border border-emerald-500/30",
    icon: "Bell",
    status_filter: ["Ready"],
  },
  {
    id: "served",
    title: "Served",
    color: "bg-slate-900/40 border-slate-800/60 shadow-sm",
    accentBorder: "border-t-[3px] border-t-teal-600/60",
    headerColor: "bg-teal-500/15 text-teal-400 border-teal-500/30",
    badgeColor: "bg-teal-500/20 text-teal-300 border border-teal-500/30",
    icon: "CheckCircle",
    status_filter: ["Served"],
  },
];