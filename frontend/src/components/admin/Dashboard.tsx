// src/components/admin/Dashboard.tsx
import React, { useEffect, useState, useCallback, useMemo, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { useAppDispatch, useAppSelector } from "../../store/hooks";
import { fetchAllSessions } from "../../store/slices/sessionSlice";
import { fetchMenuItems } from "../../store/slices/menuSlice";
import { isServiceItem } from "../../types/menu";
import {
  getDashboardStats,
  getDashboardAnalytics,
  type DashboardStats,
  type DashboardAnalytics,
} from "../../api/reportApi";
import Card from "../common/Card";
import ChefLoader from "../ChefLoader";
import { dataCache } from "../../utils/dataCache";
import { formatCurrency, formatElapsedTime } from "../../utils/formatters";
import { usePolling } from "../../hooks/usePolling";
import { useLiveSync } from "../../utils/liveSync";
import { useNow } from "../../context/TimezoneContext";
import { ROUTES } from "../../utils/constants";
import {
  Users, Table2, ClipboardCheck, DollarSign, ChefHat,
  Clock, Receipt, AlertTriangle, TrendingUp, RefreshCw,
  WifiOff, ArrowUpRight, Package, Flame, ShoppingBag,
  CreditCard, BarChart3, PieChart as PieChartIcon,
  Calendar, Layers, Activity, GripVertical,
  Eye, EyeOff, ArrowUp, ArrowDown, RotateCcw, Check,
} from "lucide-react";
import { clsx } from "clsx";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ComposedChart,
  Line,
} from "recharts";

// ─── Helpers ────────────────────────────────────────────────────────────────

const toNum = (v: unknown): number => {
  if (typeof v === "number") return Number.isFinite(v) ? v : 0;
  if (typeof v === "string") {
    const n = parseFloat(v);
    return Number.isFinite(n) ? n : 0;
  }
  return 0;
};

const CATEGORY_COLORS: Record<string, string> = {
  Biryani: "#ea580c",
  Chicken: "#dc2626",
  Chinese: "#7c3aed",
  Curries: "#d97706",
  Drinks: "#0891b2",
  Snacks: "#ca8a04",
  Pizza: "#db2777",
  Desserts: "#0d9488",
  Roti: "#9333ea",
  Starters: "#e11d48",
  General: "#64748b",
  Other: "#64748b",
};

const PALETTE = [
  "#ea580c", "#2563eb", "#059669", "#7c3aed",
  "#dc2626", "#0891b2", "#d97706", "#db2777", "#0d9488",
];

// ─── Dashboard Customization Types ──────────────────────────────────────────

export type DashboardWidgetId =
  | "kpi_cards"
  | "sales_chart"
  | "top_dishes"
  | "category_share"
  | "diners_growth"
  | "rush_hours"
  | "payment_channels"
  | "floor_status"
  | "system_health";

interface WidgetItem {
  id: DashboardWidgetId;
  label: string;
  description: string;
  visible: boolean;
  colSpan: string;
}

const DEFAULT_WIDGET_CONFIG: Omit<WidgetItem, "visible">[] = [
  { id: "kpi_cards", label: "Executive Highlights", description: "Period revenue, orders count, star dish & leading category", colSpan: "col-span-1 lg:col-span-3" },
  { id: "sales_chart", label: "Sales & Revenue Dynamics", description: "Hourly or daily revenue and order dynamics", colSpan: "col-span-1 lg:col-span-2" },
  { id: "top_dishes", label: "Top Selling Dishes", description: "Ranked dish popularity and revenue generated", colSpan: "col-span-1 lg:col-span-1" },
  { id: "category_share", label: "Revenue by Food Category", description: "Food category contribution percentages", colSpan: "col-span-1 lg:col-span-1" },
  { id: "diners_growth", label: "Customer Footfall Trend", description: "Monthly diners and unique guest growth", colSpan: "col-span-1 lg:col-span-2" },
  { id: "rush_hours", label: "Peak Rush Hours Analysis", description: "Kitchen load and arrival time patterns", colSpan: "col-span-1 lg:col-span-2" },
  { id: "payment_channels", label: "Payment Modes & Channels", description: "Cash, UPI, Card collection and Dine-In vs Parcel", colSpan: "col-span-1 lg:col-span-1" },
  { id: "floor_status", label: "Live Floor Operations & Status", description: "Occupied tables, active sessions, stock & pending alerts", colSpan: "col-span-1 lg:col-span-3" },
  { id: "system_health", label: "Performance & System Health", description: "Table turnover, efficiency and services status", colSpan: "col-span-1 lg:col-span-3" },
];

const LAYOUT_STORAGE_KEY = "rms_dashboard_layout_v4";
const FLOOR_CARDS_STORAGE_KEY = "rms_floor_cards_order_v2";
const KPI_CARDS_STORAGE_KEY = "rms_kpi_cards_order_v2";

const DEFAULT_FLOOR_CARDS = [
  "Active Sessions",
  "Tables Occupied",
  "Pending Approvals",
  "Today's Revenue",
  "Kitchen Queue",
  "Avg Session Time",
  "Today's Orders",
  "Payment Pending",
  "Stock Alerts",
];

const DEFAULT_KPI_CARDS = ["revenue", "orders", "star_dish", "category"];

function loadSavedLayout(): WidgetItem[] {
  try {
    const raw = localStorage.getItem(LAYOUT_STORAGE_KEY);
    if (raw) {
      const parsed: { id: DashboardWidgetId; visible: boolean }[] = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        const itemMap = new Map(DEFAULT_WIDGET_CONFIG.map((w) => [w.id, w]));
        const result: WidgetItem[] = [];
        for (const p of parsed) {
          const meta = itemMap.get(p.id);
          if (meta) {
            result.push({ ...meta, visible: p.visible ?? true });
            itemMap.delete(p.id);
          }
        }
        itemMap.forEach((meta) => {
          result.push({ ...meta, visible: true });
        });
        return result;
      }
    }
  } catch (e) {
    console.warn("Failed to load dashboard layout:", e);
  }
  return DEFAULT_WIDGET_CONFIG.map((w) => ({ ...w, visible: true }));
}

function computeStatsFromSessions(
  sessions: any[],
  nowMs: number
): DashboardStats {
  const active = sessions.filter((s) => s.status === "Active");
  const paid = sessions.filter((s) => s.payment_status === "Completed");
  const paymentPending = sessions.filter(
    (s) => s.status === "Billed" && s.payment_status === "Pending"
  );

  const totalRounds = sessions.reduce(
    (sum, s) => sum + toNum(s.order_rounds_count),
    0
  );

  const todaysRevenue = paid.reduce(
    (sum, s) => sum + toNum(s.grand_total),
    0
  );

  const durations = sessions
    .filter((s) => s.opened_at)
    .map((s) => {
      const opened = new Date(s.opened_at).getTime();
      if (isNaN(opened)) return 0;
      const closed = s.closed_at ? new Date(s.closed_at).getTime() : nowMs;
      return Math.max(0, Math.floor((closed - opened) / (1000 * 60)));
    });
  const avgDuration =
    durations.length > 0
      ? Math.round(durations.reduce((a, b) => a + b, 0) / durations.length)
      : 0;

  const tablesOccupied = new Set(
    active.map((s) => s.table_id).filter(Boolean)
  ).size;

  return {
    active_sessions: active.length,
    todays_sessions: sessions.length,
    tables_occupied: tablesOccupied,
    total_tables: Math.max(tablesOccupied, 1),
    pending_approvals: 0,
    todays_revenue: todaysRevenue,
    kitchen_queue_count: 0,
    avg_session_duration_minutes: avgDuration,
    todays_rounds: totalRounds,
    payment_pending_count: paymentPending.length,
  };
}

// ─── Chart Tooltip Component ────────────────────────────────────────────────

interface CustomChartTooltipProps {
  active?: boolean;
  payload?: any[];
  label?: string;
}

const CustomChartTooltip = ({ active, payload, label }: CustomChartTooltipProps) => {
  if (active && payload && payload.length) {
    return (
      <div className="bg-slate-900 border border-slate-700/80 p-3 rounded-xl shadow-xl text-xs space-y-1 z-50">
        {label && <p className="font-bold text-slate-300 pb-1 border-b border-slate-800">{label}</p>}
        {payload.map((entry: any, index: number) => {
          const isCurrency =
            entry.name?.toLowerCase().includes("revenue") ||
            entry.dataKey?.toLowerCase().includes("revenue") ||
            entry.name?.toLowerCase().includes("amount");
          return (
            <div key={`item-${index}`} className="flex items-center justify-between gap-4">
              <span className="flex items-center gap-1.5 text-slate-400">
                <span className="w-2 h-2 rounded-full" style={{ backgroundColor: entry.color || entry.fill }} />
                <span>{entry.name || entry.dataKey}:</span>
              </span>
              <span className="font-bold font-mono text-white">
                {isCurrency ? formatCurrency(entry.value) : entry.value?.toLocaleString()}
              </span>
            </div>
          );
        })}
      </div>
    );
  }
  return null;
};

// ─── Main Component ──────────────────────────────────────────────────────────

export default function Dashboard() {
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const now = useNow();
  const { sessions = [] } = useAppSelector((s) => s.session ?? {});

  const [stats, setStats] = useState<DashboardStats | null>(() => dataCache.get("dashboard_stats") || null);
  const [period, setPeriod] = useState<"today" | "7d" | "30d" | "monthly" | "custom">("7d");
  const [analytics, setAnalytics] = useState<DashboardAnalytics | null>(
    () => dataCache.get("dashboard_analytics_7d") || null
  );
  const [isAnalyticsLoading, setIsAnalyticsLoading] = useState(false);
  const [isLoading, setIsLoading] = useState(
    () => !dataCache.has("dashboard_stats") && !dataCache.has("dashboard_analytics_7d")
  );
  const [isUsingFallback, setIsUsingFallback] = useState(false);

  // Date Range Filtering
  const todayStr = useMemo(() => new Date().toISOString().split("T")[0], []);
  const sevenDaysAgoStr = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() - 6);
    return d.toISOString().split("T")[0];
  }, []);
  const [fromDate, setFromDate] = useState<string>(sevenDaysAgoStr);
  const [toDate, setToDate] = useState<string>(todayStr);
  const [showDatePicker, setShowDatePicker] = useState(false);

  // Layout customization & visual drag-and-drop state
  const [widgets, setWidgets] = useState<WidgetItem[]>(loadSavedLayout);
  const [isRearranging, setIsRearranging] = useState(false);
  const [draggedWidgetIdx, setDraggedWidgetIdx] = useState<number | null>(null);
  const [dragOverWidgetIdx, setDragOverWidgetIdx] = useState<number | null>(null);

  // Floor cards order & drag state
  const [floorCardOrder, setFloorCardOrder] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem(FLOOR_CARDS_STORAGE_KEY);
      if (saved) return JSON.parse(saved);
    } catch {}
    return DEFAULT_FLOOR_CARDS;
  });
  const [draggedFloorIdx, setDraggedFloorIdx] = useState<number | null>(null);
  const [dragOverFloorIdx, setDragOverFloorIdx] = useState<number | null>(null);

  // KPI cards order & drag state
  const [kpiCardOrder, setKpiCardOrder] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem(KPI_CARDS_STORAGE_KEY);
      if (saved) return JSON.parse(saved);
    } catch {}
    return DEFAULT_KPI_CARDS;
  });
  const [draggedKpiIdx, setDraggedKpiIdx] = useState<number | null>(null);
  const [dragOverKpiIdx, setDragOverKpiIdx] = useState<number | null>(null);

  // Flag to differentiate drag vs click on cards so dragging never causes auto-navigation!
  const didDragRef = useRef(false);

  const menuItems = useAppSelector((s) => s.menu?.items ?? []);
  const outOfStockItems = useMemo(
    () =>
      menuItems.filter((i) => {
        const isService = isServiceItem(i);
        const stock = Number(i.stock_quantity ?? 0);
        return !isService && (stock <= 0 || !i.is_available);
      }),
    [menuItems]
  );
  const lowStockItems = useMemo(
    () =>
      menuItems.filter((i) => {
        const isService = isServiceItem(i);
        const stock = Number(i.stock_quantity ?? 0);
        const reorder = Number(i.reorder_level ?? 5);
        return !isService && stock > 0 && stock <= reorder && i.is_available;
      }),
    [menuItems]
  );

  // Initial mount load
  useEffect(() => {
    dispatch(fetchAllSessions(undefined)).catch(() => {});
    dispatch(fetchMenuItems()).catch(() => {});
  }, [dispatch]);

  // Lightweight stats polling
  const fetchStats = useCallback(async () => {
    try {
      const data = await getDashboardStats();
      if (data && typeof data === "object") {
        setStats(data);
        dataCache.set("dashboard_stats", data);
        setIsUsingFallback(false);
      }
    } catch {
      setIsUsingFallback(true);
    } finally {
      setIsLoading(false);
    }
  }, []);

  // Fetch Rich Graph Analytics (Silent background refresh to prevent UI freezing)
  const fetchAnalytics = useCallback(
    async (
      selectedPeriod: "today" | "7d" | "30d" | "monthly" | "custom",
      customStart?: string,
      customEnd?: string
    ) => {
      setIsAnalyticsLoading(true);
      try {
        const data = await getDashboardAnalytics(selectedPeriod, customStart, customEnd);
        if (data && typeof data === "object") {
          setAnalytics(data);
          dataCache.set(`dashboard_analytics_${selectedPeriod}`, data);
        }
      } catch (err) {
        console.warn("Failed to load dashboard analytics:", err);
      } finally {
        setIsAnalyticsLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    fetchStats();
    if (period === "custom") {
      fetchAnalytics("custom", fromDate, toDate);
    } else {
      fetchAnalytics(period);
    }
  }, [fetchStats, fetchAnalytics, period]);

  // Live real-time event sync across terminals
  useLiveSync(
    ["ORDER_APPROVED", "ORDER_SUBMITTED", "SESSION_UPDATED", "PAYMENT_COMPLETED", "TABLES_UPDATED"],
    () => {
      fetchStats();
      if (period === "custom") {
        fetchAnalytics("custom", fromDate, toDate);
      } else {
        fetchAnalytics(period);
      }
    }
  );

  // Gentle 20-second background polling
  usePolling(fetchStats, { interval: 20000, enabled: true, immediate: false });

  // ─── Layout Persistence Helpers ──────────────────────────────────────────

  const saveLayout = (updated: WidgetItem[]) => {
    setWidgets(updated);
    try {
      localStorage.setItem(
        LAYOUT_STORAGE_KEY,
        JSON.stringify(updated.map((w) => ({ id: w.id, visible: w.visible })))
      );
    } catch (e) {
      console.warn("Failed to save layout:", e);
    }
  };

  const saveFloorCardOrder = (updated: string[]) => {
    setFloorCardOrder(updated);
    try {
      localStorage.setItem(FLOOR_CARDS_STORAGE_KEY, JSON.stringify(updated));
    } catch (e) {
      console.warn("Failed to save floor card order:", e);
    }
  };

  const saveKpiCardOrder = (updated: string[]) => {
    setKpiCardOrder(updated);
    try {
      localStorage.setItem(KPI_CARDS_STORAGE_KEY, JSON.stringify(updated));
    } catch (e) {
      console.warn("Failed to save KPI card order:", e);
    }
  };

  const toggleWidgetVisibility = (id: DashboardWidgetId) => {
    const updated = widgets.map((w) => (w.id === id ? { ...w, visible: !w.visible } : w));
    saveLayout(updated);
  };

  const moveWidget = (index: number, direction: "up" | "down") => {
    const targetIndex = direction === "up" ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= widgets.length) return;
    const updated = [...widgets];
    const [moved] = updated.splice(index, 1);
    updated.splice(targetIndex, 0, moved);
    saveLayout(updated);
  };

  const moveFloorCard = (index: number, direction: "left" | "right") => {
    const targetIndex = direction === "left" ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= floorCardOrder.length) return;
    const updated = [...floorCardOrder];
    const [moved] = updated.splice(index, 1);
    updated.splice(targetIndex, 0, moved);
    saveFloorCardOrder(updated);
  };

  const moveKpiCard = (index: number, direction: "left" | "right") => {
    const targetIndex = direction === "left" ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= kpiCardOrder.length) return;
    const updated = [...kpiCardOrder];
    const [moved] = updated.splice(index, 1);
    updated.splice(targetIndex, 0, moved);
    saveKpiCardOrder(updated);
  };

  const resetLayout = () => {
    const def = DEFAULT_WIDGET_CONFIG.map((w) => ({ ...w, visible: true }));
    saveLayout(def);
    saveFloorCardOrder(DEFAULT_FLOOR_CARDS);
    saveKpiCardOrder(DEFAULT_KPI_CARDS);
    setIsRearranging(false);
  };

  // ─── Drag and Drop Handlers for Main Widgets ─────────────────────────────

  const handleWidgetDragStart = (e: React.DragEvent, idx: number) => {
    if (!isRearranging) {
      e.preventDefault();
      return;
    }
    didDragRef.current = true;
    setDraggedWidgetIdx(idx);
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", `widget:${idx}`);
  };

  const handleWidgetDragOver = (e: React.DragEvent, idx: number) => {
    if (!isRearranging) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    if (dragOverWidgetIdx !== idx) {
      setDragOverWidgetIdx(idx);
    }
  };

  const handleWidgetDrop = (e: React.DragEvent, targetIdx: number) => {
    if (!isRearranging) return;
    e.preventDefault();
    if (draggedWidgetIdx === null || draggedWidgetIdx === targetIdx) {
      setDraggedWidgetIdx(null);
      setDragOverWidgetIdx(null);
      return;
    }
    const updated = [...widgets];
    const [moved] = updated.splice(draggedWidgetIdx, 1);
    updated.splice(targetIdx, 0, moved);
    saveLayout(updated);
    setDraggedWidgetIdx(null);
    setDragOverWidgetIdx(null);
    setTimeout(() => {
      didDragRef.current = false;
    }, 150);
  };

  const handleWidgetDragEnd = () => {
    setDraggedWidgetIdx(null);
    setDragOverWidgetIdx(null);
    setTimeout(() => {
      didDragRef.current = false;
    }, 150);
  };

  // ─── Drag and Drop Handlers for 9 Floor Operation Cards ──────────────────

  const handleFloorDragStart = (e: React.DragEvent, idx: number) => {
    if (!isRearranging) {
      e.preventDefault();
      return;
    }
    e.stopPropagation();
    didDragRef.current = true;
    setDraggedFloorIdx(idx);
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", `floor:${idx}`);
  };

  const handleFloorDragOver = (e: React.DragEvent, idx: number) => {
    if (!isRearranging) return;
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = "move";
    if (dragOverFloorIdx !== idx) {
      setDragOverFloorIdx(idx);
    }
  };

  const handleFloorDrop = (e: React.DragEvent, targetIdx: number) => {
    if (!isRearranging) return;
    e.preventDefault();
    e.stopPropagation();
    if (draggedFloorIdx === null || draggedFloorIdx === targetIdx) {
      setDraggedFloorIdx(null);
      setDragOverFloorIdx(null);
      return;
    }
    const updated = [...floorCardOrder];
    const [moved] = updated.splice(draggedFloorIdx, 1);
    updated.splice(targetIdx, 0, moved);
    saveFloorCardOrder(updated);
    setDraggedFloorIdx(null);
    setDragOverFloorIdx(null);
    setTimeout(() => {
      didDragRef.current = false;
    }, 150);
  };

  const handleFloorDragEnd = () => {
    setDraggedFloorIdx(null);
    setDragOverFloorIdx(null);
    setTimeout(() => {
      didDragRef.current = false;
    }, 150);
  };

  // ─── Drag and Drop Handlers for 4 KPI Cards ──────────────────────────────

  const handleKpiDragStart = (e: React.DragEvent, idx: number) => {
    if (!isRearranging) {
      e.preventDefault();
      return;
    }
    e.stopPropagation();
    didDragRef.current = true;
    setDraggedKpiIdx(idx);
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", `kpi:${idx}`);
  };

  const handleKpiDragOver = (e: React.DragEvent, idx: number) => {
    if (!isRearranging) return;
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = "move";
    if (dragOverKpiIdx !== idx) {
      setDragOverKpiIdx(idx);
    }
  };

  const handleKpiDrop = (e: React.DragEvent, targetIdx: number) => {
    if (!isRearranging) return;
    e.preventDefault();
    e.stopPropagation();
    if (draggedKpiIdx === null || draggedKpiIdx === targetIdx) {
      setDraggedKpiIdx(null);
      setDragOverKpiIdx(null);
      return;
    }
    const updated = [...kpiCardOrder];
    const [moved] = updated.splice(draggedKpiIdx, 1);
    updated.splice(targetIdx, 0, moved);
    saveKpiCardOrder(updated);
    setDraggedKpiIdx(null);
    setDragOverKpiIdx(null);
    setTimeout(() => {
      didDragRef.current = false;
    }, 150);
  };

  const handleKpiDragEnd = () => {
    setDraggedKpiIdx(null);
    setDragOverKpiIdx(null);
    setTimeout(() => {
      didDragRef.current = false;
    }, 150);
  };

  const displayStats = useMemo<DashboardStats>(() => {
    if (stats) return stats;
    return computeStatsFromSessions(sessions, now.getTime());
  }, [stats, sessions, now]);

  // ─── KPI Cards config & dynamic sorting ──────────────────────────────────

  const allFloorCards = useMemo(
    () => [
      {
        id: "Active Sessions",
        label: "Active Sessions",
        value: displayStats.active_sessions,
        icon: <Users className="w-5 h-5" />,
        color: "emerald",
        sub: `of ${displayStats.todays_sessions} today`,
        onClick: () => navigate(ROUTES.ADMIN_SESSIONS ?? "/admin/sessions"),
        tooltip: "View all active sessions",
      },
      {
        id: "Tables Occupied",
        label: "Tables Occupied",
        value:
          displayStats.total_tables > 0
            ? `${displayStats.tables_occupied}/${displayStats.total_tables}`
            : `${displayStats.tables_occupied}`,
        icon: <Table2 className="w-5 h-5" />,
        color: "blue",
        sub:
          displayStats.total_tables > 0
            ? `${Math.round(
              (displayStats.tables_occupied / displayStats.total_tables) * 100
            )}% utilization`
            : "Live count",
        onClick: () => navigate(ROUTES.ADMIN_TABLES ?? "/admin/tables"),
        tooltip: "Manage tables",
      },
      {
        id: "Pending Approvals",
        label: "Pending Approvals",
        value: displayStats.pending_approvals,
        icon: <ClipboardCheck className="w-5 h-5" />,
        color: displayStats.pending_approvals > 0 ? "amber" : "slate",
        sub: displayStats.pending_approvals > 0 ? "Needs attention" : "All clear",
        pulse: displayStats.pending_approvals > 0,
        onClick: () => navigate(ROUTES.ACCOUNTANT_REVIEW ?? "/accountant/review"),
        tooltip: "Review pending orders",
      },
      {
        id: "Today's Revenue",
        label: "Today's Revenue",
        value: formatCurrency(displayStats.todays_revenue),
        icon: <DollarSign className="w-5 h-5" />,
        color: "orange",
        sub: `${displayStats.todays_sessions} sessions`,
        isText: true,
        onClick: () => navigate(ROUTES.ADMIN_REPORTS ?? "/admin/reports"),
        tooltip: "View revenue reports",
      },
      {
        id: "Kitchen Queue",
        label: "Kitchen Queue",
        value: displayStats.kitchen_queue_count,
        icon: <ChefHat className="w-5 h-5" />,
        color: displayStats.kitchen_queue_count > 5 ? "red" : "purple",
        sub: "Orders in kitchen",
        onClick: () => navigate(ROUTES.KITCHEN_DISPLAY ?? "/kitchen/display"),
        tooltip: "Open kitchen display",
      },
      {
        id: "Avg Session Time",
        label: "Avg Session Time",
        value: formatElapsedTime(displayStats.avg_session_duration_minutes),
        icon: <Clock className="w-5 h-5" />,
        color: "cyan",
        sub: "Average duration",
        isText: true,
        onClick: () => navigate(ROUTES.ADMIN_REPORTS ?? "/admin/reports"),
        tooltip: "View session analytics",
      },
      {
        id: "Today's Orders",
        label: "Today's Orders",
        value: displayStats.todays_rounds,
        icon: <Receipt className="w-5 h-5" />,
        color: "teal",
        sub: "Order rounds today",
        onClick: () => navigate(ROUTES.ADMIN_SESSIONS ?? "/admin/sessions"),
        tooltip: "View all sessions with orders",
      },
      {
        id: "Payment Pending",
        label: "Payment Pending",
        value: displayStats.payment_pending_count,
        icon: <AlertTriangle className="w-5 h-5" />,
        color: displayStats.payment_pending_count > 0 ? "red" : "slate",
        sub: displayStats.payment_pending_count > 0 ? "Awaiting payment" : "No pending",
        pulse: displayStats.payment_pending_count > 0,
        onClick: () => navigate(ROUTES.ACCOUNTANT_PAYMENT ?? "/accountant/payment"),
        tooltip: "Confirm pending payments",
      },
      {
        id: "Stock Alerts",
        label: "Stock Alerts",
        value: outOfStockItems.length,
        icon: <Package className="w-5 h-5" />,
        color: outOfStockItems.length > 0 ? "red" : lowStockItems.length > 0 ? "amber" : "slate",
        sub:
          outOfStockItems.length > 0
            ? `${outOfStockItems.length} items out of stock`
            : lowStockItems.length > 0
            ? `${lowStockItems.length} items low stock`
            : "Stock levels healthy",
        pulse: outOfStockItems.length > 0,
        onClick: () => navigate(ROUTES.ADMIN_MENU ?? "/admin/menu"),
        tooltip: "Manage menu items and stock",
      },
    ],
    [
      displayStats,
      outOfStockItems.length,
      lowStockItems.length,
      navigate,
    ]
  );

  // Reorder floor cards according to user preference
  const sortedFloorCards = useMemo(() => {
    const cardMap = new Map(allFloorCards.map((c) => [c.label, c]));
    const result: typeof allFloorCards = [];
    floorCardOrder.forEach((label) => {
      const card = cardMap.get(label);
      if (card) {
        result.push(card);
        cardMap.delete(label);
      }
    });
    cardMap.forEach((card) => result.push(card));
    return result;
  }, [floorCardOrder, allFloorCards]);

  if (isLoading && !analytics) {
    return (
      <div className="flex-1 flex items-center justify-center min-h-64">
        <ChefLoader variant="inline" />
      </div>
    );
  }

  const colorMap: Record<string, string> = {
    emerald:
      "bg-emerald-50 dark:bg-emerald-500/10 border-emerald-200 dark:border-emerald-500/20 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-100/70 dark:hover:bg-emerald-500/15 hover:border-emerald-300 shadow-xs",
    blue:
      "bg-blue-50 dark:bg-blue-500/10 border-blue-200 dark:border-blue-500/20 text-blue-700 dark:text-blue-400 hover:bg-blue-100/70 dark:hover:bg-blue-500/15 hover:border-blue-300 shadow-xs",
    amber:
      "bg-amber-50 dark:bg-amber-500/10 border-amber-200 dark:border-amber-500/20 text-amber-700 dark:text-amber-400 hover:bg-amber-100/70 dark:hover:bg-amber-500/15 hover:border-amber-300 shadow-xs",
    orange:
      "bg-orange-50 dark:bg-orange-500/10 border-orange-200 dark:border-orange-500/20 text-orange-700 dark:text-orange-400 hover:bg-orange-100/70 dark:hover:bg-orange-500/15 hover:border-orange-300 shadow-xs",
    purple:
      "bg-purple-50 dark:bg-purple-500/10 border-purple-200 dark:border-purple-500/20 text-purple-700 dark:text-purple-400 hover:bg-purple-100/70 dark:hover:bg-purple-500/15 hover:border-purple-300 shadow-xs",
    cyan:
      "bg-cyan-50 dark:bg-cyan-500/10 border-cyan-200 dark:border-cyan-500/20 text-cyan-700 dark:text-cyan-400 hover:bg-cyan-100/70 dark:hover:bg-cyan-500/15 hover:border-cyan-300 shadow-xs",
    teal:
      "bg-teal-50 dark:bg-teal-500/10 border-teal-200 dark:border-teal-500/20 text-teal-700 dark:text-teal-400 hover:bg-teal-100/70 dark:hover:bg-teal-500/15 hover:border-teal-300 shadow-xs",
    red:
      "bg-red-50 dark:bg-red-500/10 border-red-200 dark:border-red-500/20 text-red-700 dark:text-red-400 hover:bg-red-100/70 dark:hover:bg-red-500/15 hover:border-red-300 shadow-xs",
    slate:
      "bg-gray-50 dark:bg-slate-800/40 border-gray-200 dark:border-slate-700/30 text-gray-700 dark:text-slate-300 hover:bg-gray-100/70 dark:hover:bg-slate-800/60 hover:border-gray-300 shadow-xs",
  };

  // ─── Render Individual Widget Content ────────────────────────────────────

  const renderWidgetContent = (id: DashboardWidgetId) => {
    switch (id) {
      // ─── 1. TOP 4 HERO KPI METRICS ───
      case "kpi_cards": {
        if (!analytics?.kpis) return null;
        const kpiItems = [
          {
            key: "revenue",
            content: (
              <div className="p-4 rounded-xl bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700 shadow-xs h-full">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-orange-600 dark:text-orange-400">
                    {period === "today"
                      ? "Today's Revenue"
                      : period === "custom"
                      ? "Custom Revenue"
                      : `${period.toUpperCase()} Revenue`}
                  </span>
                  <div className="p-1.5 rounded-md bg-orange-50 text-orange-600 border border-orange-100 dark:bg-orange-500/15 dark:text-orange-400 dark:border-orange-500/30">
                    <DollarSign className="w-4 h-4" />
                  </div>
                </div>
                <p className="text-2xl font-bold text-slate-900 dark:text-white font-mono tracking-tight">
                  {formatCurrency(analytics.kpis.total_revenue)}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 flex items-center gap-1">
                  <span>Avg Order:</span>
                  <span className="font-bold text-slate-800 dark:text-slate-200 font-mono">
                    {formatCurrency(analytics.kpis.avg_order_value)}
                  </span>
                </p>
              </div>
            ),
          },
          {
            key: "orders",
            content: (
              <div className="p-4 rounded-xl bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700 shadow-xs h-full">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-blue-600 dark:text-blue-400">
                    Total Orders Placed
                  </span>
                  <div className="p-1.5 rounded-md bg-blue-50 text-blue-600 border border-blue-100 dark:bg-blue-500/15 dark:text-blue-400 dark:border-blue-500/30">
                    <ShoppingBag className="w-4 h-4" />
                  </div>
                </div>
                <p className="text-2xl font-bold text-slate-900 dark:text-white font-mono tracking-tight">
                  {analytics.kpis.total_orders.toLocaleString()}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                  Dine-In, Counter & Takeaway
                </p>
              </div>
            ),
          },
          {
            key: "star_dish",
            content: (
              <div className="p-4 rounded-xl bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700 shadow-xs h-full">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                    Star Dish
                  </span>
                  <div className="p-1.5 rounded-md bg-emerald-50 text-emerald-600 border border-emerald-100 dark:bg-emerald-500/15 dark:text-emerald-400 dark:border-emerald-500/30">
                    <Flame className="w-4 h-4" />
                  </div>
                </div>
                <p className="text-lg font-bold text-slate-900 dark:text-white truncate" title={analytics.kpis.top_item}>
                  {analytics.kpis.top_item || "Chicken Biryani"}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 flex items-center gap-1.5">
                  <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300 font-bold text-[10px]">
                    {analytics.kpis.top_category}
                  </span>
                  <span>Highest volume</span>
                </p>
              </div>
            ),
          },
          {
            key: "category",
            content: (
              <div className="p-4 rounded-xl bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700 shadow-xs h-full">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-purple-600 dark:text-purple-400">
                    Leading Category
                  </span>
                  <div className="p-1.5 rounded-md bg-purple-50 text-purple-600 border border-purple-100 dark:bg-purple-500/15 dark:text-purple-400 dark:border-purple-500/30">
                    <Layers className="w-4 h-4" />
                  </div>
                </div>
                <p className="text-lg font-bold text-slate-900 dark:text-white truncate">
                  {analytics.kpis.top_category || "Biryani"}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                  Top revenue contributor
                </p>
              </div>
            ),
          },
        ];

        // Sort KPI cards by user's dragged order
        const sortedKpis = [...kpiItems].sort((a, b) => {
          const idxA = kpiCardOrder.indexOf(a.key);
          const idxB = kpiCardOrder.indexOf(b.key);
          return (idxA === -1 ? 99 : idxA) - (idxB === -1 ? 99 : idxB);
        });

        return (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            {sortedKpis.map((item, idx) => (
              <div
                key={item.key}
                draggable={isRearranging}
                onDragStart={isRearranging ? (e) => handleKpiDragStart(e, idx) : undefined}
                onDragOver={isRearranging ? (e) => handleKpiDragOver(e, idx) : undefined}
                onDrop={isRearranging ? (e) => handleKpiDrop(e, idx) : undefined}
                onDragEnd={isRearranging ? handleKpiDragEnd : undefined}
                className={clsx(
                  "relative transition-all duration-200 select-none",
                  isRearranging && [
                    "cursor-grab active:cursor-grabbing ring-2 ring-dashed ring-orange-300 dark:ring-orange-800/60 rounded-xl p-1 bg-orange-50/15 dark:bg-orange-950/10",
                    draggedKpiIdx === idx && "opacity-30 scale-95 border-2 border-dashed border-orange-500 rounded-xl",
                    dragOverKpiIdx === idx && draggedKpiIdx !== idx && "ring-2 ring-orange-500 scale-[1.02] rounded-xl shadow-md",
                  ]
                )}
              >
                {/* Arrow Controls only when isRearranging is active */}
                {isRearranging && (
                  <div className="absolute top-2 right-2 z-20 flex items-center gap-1 bg-white dark:bg-slate-800 rounded-md shadow-xs border border-gray-200 dark:border-slate-700 p-0.5">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={(e) => {
                        e.stopPropagation();
                        moveKpiCard(idx, "left");
                      }}
                      className="p-1 hover:bg-gray-100 dark:hover:bg-slate-700 rounded text-slate-600 dark:text-slate-300 disabled:opacity-20 cursor-pointer"
                      title="Move Left"
                    >
                      <ArrowUp className="w-3 h-3 -rotate-90" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === sortedKpis.length - 1}
                      onClick={(e) => {
                        e.stopPropagation();
                        moveKpiCard(idx, "right");
                      }}
                      className="p-1 hover:bg-gray-100 dark:hover:bg-slate-700 rounded text-slate-600 dark:text-slate-300 disabled:opacity-20 cursor-pointer"
                      title="Move Right"
                    >
                      <ArrowDown className="w-3 h-3 -rotate-90" />
                    </button>
                  </div>
                )}
                {item.content}
              </div>
            ))}
          </div>
        );
      }

      // ─── 2. SALES & REVENUE DYNAMICS CHART ───
      case "sales_chart":
        return (
          <div className="p-5 rounded-xl bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700 shadow-xs space-y-4 h-full">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-lg bg-orange-50 text-orange-600 dark:bg-orange-500/15 dark:text-orange-400">
                  <TrendingUp className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Sales & Revenue Dynamics
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Revenue (₹) and order volume breakdown
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-4 text-xs font-bold">
                <span className="flex items-center gap-1.5 text-orange-600 dark:text-orange-400">
                  <span className="w-2.5 h-2.5 rounded-full bg-orange-600" />
                  Revenue (₹)
                </span>
                <span className="flex items-center gap-1.5 text-sky-600 dark:text-sky-400">
                  <span className="w-2.5 h-2.5 rounded-full bg-sky-600" />
                  Orders
                </span>
              </div>
            </div>

            <div className="h-64 sm:h-72 w-full pt-2">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart
                  data={analytics?.sales_trend || []}
                  margin={{ top: 10, right: 10, left: -15, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#cbd5e1" opacity={0.3} />
                  <XAxis
                    dataKey="label"
                    stroke="#64748b"
                    fontSize={11}
                    tickLine={false}
                    dy={5}
                  />
                  <YAxis
                    yAxisId="rev"
                    stroke="#ea580c"
                    fontSize={10}
                    tickLine={false}
                    tickFormatter={(v) => (v >= 1000 ? `₹${Math.round(v / 1000)}k` : `₹${v}`)}
                  />
                  <YAxis
                    yAxisId="ord"
                    orientation="right"
                    stroke="#0284c7"
                    fontSize={10}
                    tickLine={false}
                  />
                  <Tooltip content={<CustomChartTooltip />} />
                  <Area
                    yAxisId="rev"
                    type="monotone"
                    dataKey="revenue"
                    name="Revenue"
                    stroke="#ea580c"
                    strokeWidth={2.5}
                    fill="#ffedd5"
                    fillOpacity={0.6}
                    isAnimationActive={false}
                  />
                  <Area
                    yAxisId="ord"
                    type="monotone"
                    dataKey="orders"
                    name="Orders"
                    stroke="#0284c7"
                    strokeWidth={2}
                    fill="#e0f2fe"
                    fillOpacity={0.4}
                    isAnimationActive={false}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>
        );

      // ─── 3. TOP SELLING DISHES ───
      case "top_dishes":
        return (
          <div className="p-5 rounded-xl bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700 shadow-xs space-y-4 h-full flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between pb-2 border-b border-gray-100 dark:border-slate-700/40">
                <div className="flex items-center gap-2">
                  <div className="p-2 rounded-lg bg-orange-50 text-orange-600 dark:bg-orange-500/15 dark:text-orange-400">
                    <Flame className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">Top Selling Dishes</h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">Ranked by units ordered</p>
                  </div>
                </div>
                <span className="text-xs px-2 py-0.5 rounded-full bg-orange-100 dark:bg-orange-500/20 text-orange-700 dark:text-orange-300 font-bold">
                  Ranked
                </span>
              </div>

              <div className="space-y-2 mt-3">
                {(analytics?.top_items || []).slice(0, 5).map((item, idx) => (
                  <div
                    key={item.item_name || idx}
                    className="flex items-center justify-between p-2.5 rounded-xl border border-gray-200 dark:border-slate-700/60 bg-gray-50/70 dark:bg-slate-800/40 hover:border-orange-300 dark:hover:border-slate-600 transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="w-5 h-5 rounded-full flex items-center justify-center font-bold text-[11px] bg-white dark:bg-slate-700 border border-gray-200 dark:border-slate-600 text-slate-700 dark:text-slate-300 shrink-0">
                        {idx + 1}
                      </span>
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                          {item.item_name}
                        </p>
                        <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                          {item.category}
                        </p>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <p className="text-xs font-bold text-orange-600 dark:text-orange-400 font-mono">
                        {item.total_quantity} sold
                      </p>
                      <p className="text-[10px] text-slate-600 dark:text-slate-400 font-mono font-semibold">
                        {formatCurrency(item.total_revenue)}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        );

      // ─── 4. CATEGORY DONUT CHART ───
      case "category_share":
        return (
          <div className="p-5 rounded-xl bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700 shadow-xs space-y-4 h-full">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-lg bg-purple-50 text-purple-600 dark:bg-purple-500/15 dark:text-purple-400">
                  <PieChartIcon className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Revenue by Food Category
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Category contributions to total sales
                  </p>
                </div>
              </div>
              <span className="text-xs font-bold text-slate-600 dark:text-slate-300">
                {analytics?.category_distribution?.length || 0} Categories
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-center">
              <div className="sm:col-span-6 h-52 w-full flex items-center justify-center">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={analytics?.category_distribution || []}
                      cx="50%"
                      cy="50%"
                      innerRadius={55}
                      outerRadius={80}
                      paddingAngle={3}
                      dataKey="revenue"
                      isAnimationActive={false}
                    >
                      {(analytics?.category_distribution || []).map((entry, index) => (
                        <Cell
                          key={`cell-${index}`}
                          fill={
                            CATEGORY_COLORS[entry.name] ||
                            PALETTE[index % PALETTE.length]
                          }
                        />
                      ))}
                    </Pie>
                    <Tooltip content={<CustomChartTooltip />} />
                  </PieChart>
                </ResponsiveContainer>
              </div>

              <div className="sm:col-span-6 space-y-1.5 max-h-52 overflow-y-auto pr-1">
                {(analytics?.category_distribution || []).map((cat, idx) => (
                  <div
                    key={cat.name}
                    className="flex items-center justify-between text-xs py-1.5 border-b border-gray-100 dark:border-slate-700/30"
                  >
                    <span className="flex items-center gap-2">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{
                          backgroundColor:
                            CATEGORY_COLORS[cat.name] ||
                            PALETTE[idx % PALETTE.length],
                        }}
                      />
                      <span className="text-slate-800 dark:text-slate-200 font-medium truncate max-w-[100px]">
                        {cat.name}
                      </span>
                    </span>
                    <div className="flex items-center gap-2 font-mono">
                      <span className="text-slate-500 dark:text-slate-400 text-[11px]">
                        {cat.percentage}%
                      </span>
                      <span className="font-bold text-slate-900 dark:text-white text-[11px]">
                        {formatCurrency(cat.revenue)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        );

      // ─── 5. MONTHLY DINERS & FOOTFALL ───
      case "diners_growth":
        return (
          <div className="p-5 rounded-xl bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700 shadow-xs space-y-4 h-full">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-lg bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-400">
                  <Users className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Monthly Customer Footfall
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Total diners & unique customer acquisition
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-3 text-xs font-bold">
                <span className="flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-600" />
                  Diners
                </span>
                <span className="flex items-center gap-1.5 text-blue-700 dark:text-blue-400">
                  <span className="w-2.5 h-2.5 rounded-full bg-blue-600" />
                  Guests
                </span>
              </div>
            </div>

            <div className="h-52 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart
                  data={analytics?.monthly_users || []}
                  margin={{ top: 10, right: 10, left: -20, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#cbd5e1" opacity={0.3} />
                  <XAxis
                    dataKey="month"
                    stroke="#64748b"
                    fontSize={11}
                    tickLine={false}
                  />
                  <YAxis stroke="#64748b" fontSize={11} tickLine={false} />
                  <Tooltip content={<CustomChartTooltip />} />
                  <Bar
                    dataKey="total_diners"
                    name="Total Diners"
                    fill="#059669"
                    radius={[4, 4, 0, 0]}
                    barSize={22}
                    isAnimationActive={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="unique_customers"
                    name="Unique Customers"
                    stroke="#2563eb"
                    strokeWidth={2}
                    dot={{ r: 3, fill: "#2563eb" }}
                    isAnimationActive={false}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </div>
        );

      // ─── 6. PEAK RUSH HOURS ANALYSIS ───
      case "rush_hours":
        return (
          <div className="p-5 rounded-xl bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700 shadow-xs space-y-4 h-full">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-lg bg-rose-50 text-rose-600 dark:bg-rose-500/15 dark:text-rose-400">
                  <Clock className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Peak Rush Hours Analysis
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Kitchen load & customer arrival distribution (11 AM – 11 PM)
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-3 text-xs">
                <span className="flex items-center gap-1.5 text-amber-700 dark:text-amber-400 font-bold text-[11px]">
                  <span className="w-2.5 h-2.5 rounded-full bg-amber-500" />
                  Lunch (1–3 PM)
                </span>
                <span className="flex items-center gap-1.5 text-rose-700 dark:text-rose-400 font-bold text-[11px]">
                  <span className="w-2.5 h-2.5 rounded-full bg-rose-500" />
                  Dinner (8–10 PM)
                </span>
              </div>
            </div>

            <div className="h-52 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={analytics?.hourly_rush || []}
                  margin={{ top: 10, right: 10, left: -25, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#cbd5e1" opacity={0.3} />
                  <XAxis
                    dataKey="hour_label"
                    stroke="#64748b"
                    fontSize={10}
                    tickLine={false}
                  />
                  <YAxis stroke="#64748b" fontSize={10} tickLine={false} />
                  <Tooltip content={<CustomChartTooltip />} />
                  <Bar dataKey="orders" name="Orders" radius={[3, 3, 0, 0]} isAnimationActive={false}>
                    {(analytics?.hourly_rush || []).map((entry, index) => (
                      <Cell
                        key={`rush-${index}`}
                        fill={
                          entry.hour >= 13 && entry.hour <= 15
                            ? "#d97706"
                            : entry.hour >= 20 && entry.hour <= 22
                            ? "#e11d48"
                            : "#2563eb"
                        }
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        );

      // ─── 7. PAYMENT MODES & CHANNELS ───
      case "payment_channels":
        return (
          <div className="p-5 rounded-xl bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700 shadow-xs space-y-4 flex flex-col justify-between h-full">
            <div>
              <div className="flex items-center gap-2 mb-3">
                <div className="p-2 rounded-lg bg-teal-50 text-teal-600 dark:bg-teal-500/15 dark:text-teal-400">
                  <CreditCard className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">Payment Collection</h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">Mode distribution</p>
                </div>
              </div>

              <div className="space-y-2">
                {(analytics?.payment_modes || []).map((pm, idx) => (
                  <div key={pm.name} className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                        <span
                          className="w-2 h-2 rounded-full"
                          style={{ backgroundColor: PALETTE[idx % PALETTE.length] }}
                        />
                        {pm.name}
                      </span>
                      <span className="font-bold text-slate-900 dark:text-slate-100 font-mono">
                        {formatCurrency(pm.amount)} ({pm.percentage}%)
                      </span>
                    </div>
                    <div className="w-full bg-gray-100 dark:bg-slate-900 rounded-full h-1.5 overflow-hidden">
                      <div
                        className="h-1.5 rounded-full transition-all duration-300"
                        style={{
                          width: `${Math.min(100, pm.percentage)}%`,
                          backgroundColor: PALETTE[idx % PALETTE.length],
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Channels Split (POS vs QR) */}
            <div className="pt-3 border-t border-gray-100 dark:border-slate-700/40">
              <p className="text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-2">
                Order Channels (Dine-In vs Parcel)
              </p>
              {(() => {
                const posChannel = (analytics?.order_channels || []).find((c) =>
                  c.name.toLowerCase().includes("pos")
                );
                const qrChannel = (analytics?.order_channels || []).find((c) =>
                  c.name.toLowerCase().includes("qr")
                );
                return (
                  <div className="grid grid-cols-2 gap-2 text-center">
                    <div className="p-2 rounded-lg bg-gray-50 dark:bg-slate-900/60 border border-gray-200 dark:border-slate-700">
                      <span className="text-[10px] text-slate-500 dark:text-slate-400 font-bold">POS</span>
                      <p className="text-sm font-bold text-slate-900 dark:text-white font-mono">
                        {posChannel?.count ?? 0}
                      </p>
                      <p className="text-[10px] text-orange-600 dark:text-orange-400 font-semibold">
                        {posChannel?.percentage ?? 0}%
                      </p>
                    </div>
                    <div className="p-2 rounded-lg bg-gray-50 dark:bg-slate-900/60 border border-gray-200 dark:border-slate-700">
                      <span className="text-[10px] text-slate-500 dark:text-slate-400 font-bold">QR</span>
                      <p className="text-sm font-bold text-slate-900 dark:text-white font-mono">
                        {qrChannel?.count ?? 0}
                      </p>
                      <p className="text-[10px] text-emerald-600 dark:text-emerald-400 font-semibold">
                        {qrChannel?.percentage ?? 0}%
                      </p>
                    </div>
                  </div>
                );
              })()}
            </div>
          </div>
        );

      // ─── 8. LIVE FLOOR OPERATIONS STATUS GRID (9 DIRECT DRAGGABLE CARDS) ───
      case "floor_status":
        return (
          <div className="w-full">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <Activity className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <h3 className="text-sm font-bold text-slate-900 dark:text-white tracking-tight">
                  Live Floor Operations & Status
                </h3>
              </div>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                {isRearranging ? "Drag cards to reorder floor overview" : "Click card to view details"}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
              {sortedFloorCards.map((card, idx) => (
                <div
                  key={card.label}
                  draggable={isRearranging}
                  onDragStart={isRearranging ? (e) => handleFloorDragStart(e, idx) : undefined}
                  onDragOver={isRearranging ? (e) => handleFloorDragOver(e, idx) : undefined}
                  onDrop={isRearranging ? (e) => handleFloorDrop(e, idx) : undefined}
                  onDragEnd={isRearranging ? handleFloorDragEnd : undefined}
                  onClick={(e) => {
                    if (isRearranging || didDragRef.current) {
                      e.preventDefault();
                      didDragRef.current = false;
                      return;
                    }
                    card.onClick();
                  }}
                  title={isRearranging ? "Drag to reorder card" : card.tooltip}
                  className={clsx(
                    "group relative p-3.5 rounded-xl border transition-all duration-200 select-none",
                    "text-left w-full",
                    colorMap[card.color],
                    isRearranging
                      ? [
                          "cursor-grab active:cursor-grabbing ring-2 ring-dashed ring-orange-300 dark:ring-orange-800/60 shadow-xs",
                          draggedFloorIdx === idx && "opacity-30 scale-95 border-2 border-dashed border-orange-500",
                          dragOverFloorIdx === idx && draggedFloorIdx !== idx && "ring-2 ring-orange-500 scale-[1.02] shadow-md",
                        ]
                      : "cursor-pointer hover:shadow-xs active:scale-[0.99] focus:outline-none"
                  )}
                >
                  {/* Grip Icon & Nudge Arrows ONLY when isRearranging is TRUE */}
                  {isRearranging ? (
                    <div className="absolute top-2 left-2 flex items-center gap-1 z-10">
                      <div className="p-1 rounded bg-orange-100 dark:bg-orange-950/40 text-orange-600 dark:text-orange-400">
                        <GripVertical className="w-3 h-3" />
                      </div>
                      <div className="flex items-center bg-white dark:bg-slate-800 rounded shadow-2xs border border-gray-200 dark:border-slate-700">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={(e) => {
                            e.stopPropagation();
                            moveFloorCard(idx, "left");
                          }}
                          className="p-1 hover:bg-gray-100 dark:hover:bg-slate-700 rounded text-slate-500 disabled:opacity-20 cursor-pointer"
                          title="Move Left"
                        >
                          <ArrowUp className="w-2.5 h-2.5 -rotate-90" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === sortedFloorCards.length - 1}
                          onClick={(e) => {
                            e.stopPropagation();
                            moveFloorCard(idx, "right");
                          }}
                          className="p-1 hover:bg-gray-100 dark:hover:bg-slate-700 rounded text-slate-500 disabled:opacity-20 cursor-pointer"
                          title="Move Right"
                        >
                          <ArrowDown className="w-2.5 h-2.5 -rotate-90" />
                        </button>
                      </div>
                    </div>
                  ) : (
                    /* When not rearranging, subtle arrow icon on hover for quick navigation */
                    <ArrowUpRight
                      className={clsx(
                        "absolute top-2.5 right-2.5 w-3.5 h-3.5 transition-opacity",
                        "opacity-0 group-hover:opacity-100",
                        card.pulse && "top-5"
                      )}
                    />
                  )}

                  {card.pulse && (
                    <span className="absolute top-2.5 right-2.5 w-2 h-2 rounded-full bg-red-500 animate-pulse" />
                  )}

                  <div className={clsx("flex items-start justify-between", isRearranging ? "pt-5 pl-1" : "pl-1")}>
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-semibold text-slate-600 dark:text-slate-400 truncate">
                        {card.label}
                      </p>
                      <p
                        className={clsx(
                          "mt-1 font-bold tracking-tight truncate",
                          card.isText
                            ? "text-base font-semibold text-slate-900 dark:text-white"
                            : "text-2xl font-mono text-slate-900 dark:text-white"
                        )}
                      >
                        {card.value}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 truncate">
                        {card.sub}
                      </p>
                    </div>
                    <div className="p-2 rounded-lg bg-white/70 dark:bg-slate-800/80 shrink-0 ml-2 shadow-2xs border border-gray-100 dark:border-slate-700/50">
                      {card.icon}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        );

      // ─── 9. PERFORMANCE & SYSTEM STATUS ───
      case "system_health":
        return (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 w-full">
            <Card padding="md">
              <Card.Header
                icon={<TrendingUp className="w-4 h-4" />}
                description="Today's performance efficiency"
              >
                Performance Overview
              </Card.Header>
              <Card.Body>
                <div className="space-y-3">
                  <MetricRow
                    label="Orders per Session"
                    value={
                      displayStats.todays_sessions > 0
                        ? (displayStats.todays_rounds / displayStats.todays_sessions).toFixed(1)
                        : "0"
                    }
                  />
                  <MetricRow
                    label="Revenue per Session"
                    value={
                      displayStats.todays_sessions > 0
                        ? formatCurrency(displayStats.todays_revenue / displayStats.todays_sessions)
                        : formatCurrency(0)
                    }
                  />
                  <MetricRow
                    label="Table Turnover"
                    value={
                      displayStats.total_tables > 0
                        ? (displayStats.todays_sessions / displayStats.total_tables).toFixed(1) + "x"
                        : "0x"
                    }
                  />
                </div>
              </Card.Body>
            </Card>

            <Card padding="md">
              <Card.Header
                icon={<Clock className="w-4 h-4" />}
                description="Real-time system health"
              >
                System Status
              </Card.Header>
              <Card.Body>
                <div className="space-y-3">
                  <StatusRow
                    label="Database (MSSQL)"
                    status={isUsingFallback ? "degraded" : "online"}
                  />
                  <StatusRow
                    label="Dashboard Analytics Engine"
                    status={isUsingFallback ? "offline" : "online"}
                  />
                  <StatusRow label="BUSY 21 Middleware Sync" status="online" />
                  <StatusRow label="Kitchen Display System (KDS)" status="online" />
                  <StatusRow label="LAN Wi-Fi Service" status="online" />
                </div>
              </Card.Body>
            </Card>
          </div>
        );

      default:
        return null;
    }
  };

  return (
    <div className="space-y-6">
      {/* ─── TOP HEADER BAR ─── */}
      <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-slate-800/90 border border-gray-200 dark:border-slate-700/80 shadow-xs">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-lg bg-orange-50 text-orange-600 border border-orange-200 dark:bg-orange-500/15 dark:text-orange-400 dark:border-orange-500/30 shrink-0">
              <BarChart3 className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white tracking-tight">
                Executive Analytics & Floor Performance
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Real-time operational metrics, financial dynamics & customer trends
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Quick Presets */}
            <div className="flex items-center gap-1 p-1 rounded-lg bg-gray-100 dark:bg-slate-900 border border-gray-200 dark:border-slate-700 text-xs">
              {(
                [
                  { id: "today", label: "Today" },
                  { id: "7d", label: "7 Days" },
                  { id: "30d", label: "30 Days" },
                  { id: "monthly", label: "Monthly" },
                ] as const
              ).map((p) => (
                <button
                  key={p.id}
                  onClick={() => {
                    setPeriod(p.id);
                    setShowDatePicker(false);
                  }}
                  className={clsx(
                    "px-3 py-1.5 rounded-md font-bold transition-all cursor-pointer text-xs",
                    period === p.id
                      ? "bg-orange-600 text-white shadow-xs"
                      : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-white dark:hover:bg-slate-800"
                  )}
                >
                  {p.label}
                </button>
              ))}

              {/* Custom Date Range Toggle */}
              <button
                onClick={() => {
                  setPeriod("custom");
                  setShowDatePicker(!showDatePicker);
                }}
                className={clsx(
                  "flex items-center gap-1.5 px-3 py-1.5 rounded-md font-bold transition-all cursor-pointer text-xs",
                  period === "custom"
                    ? "bg-orange-600 text-white shadow-xs"
                    : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-white dark:hover:bg-slate-800"
                )}
              >
                <Calendar className="w-3.5 h-3.5" />
                <span>Date Range</span>
              </button>
            </div>

            {/* Layout Customization Toggle Button */}
            <button
              onClick={() => setIsRearranging(!isRearranging)}
              title="Customize Dashboard Layout"
              className={clsx(
                "flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg border text-xs font-bold cursor-pointer transition-colors shadow-xs",
                isRearranging
                  ? "bg-orange-600 border-orange-600 text-white shadow-sm"
                  : "border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-gray-50 dark:hover:bg-slate-700"
              )}
            >
              {isRearranging ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  <span>Done Customizing</span>
                </>
              ) : (
                <>
                  <GripVertical className="w-3.5 h-3.5 text-orange-600 dark:text-orange-400" />
                  <span>Customize Grid</span>
                </>
              )}
            </button>

            {/* Silent Refresh Button */}
            <button
              onClick={() => {
                fetchStats();
                if (period === "custom") {
                  fetchAnalytics("custom", fromDate, toDate);
                } else {
                  fetchAnalytics(period);
                }
              }}
              title="Refresh Data"
              className="p-2 rounded-lg border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-gray-50 dark:hover:bg-slate-700 transition-colors cursor-pointer shadow-xs"
            >
              <RefreshCw className={clsx("w-3.5 h-3.5", isAnalyticsLoading && "animate-spin text-orange-600")} />
            </button>
          </div>
        </div>

        {/* ─── Expandable Custom Date Range Selector ─── */}
        {(showDatePicker || period === "custom") && (
          <div className="mt-4 pt-4 border-t border-gray-100 dark:border-slate-700 flex flex-wrap items-center justify-between gap-3 bg-gray-50 dark:bg-slate-900/40 p-3 rounded-lg">
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2 text-xs">
                <span className="font-semibold text-slate-600 dark:text-slate-400">From:</span>
                <input
                  type="date"
                  value={fromDate}
                  max={toDate || todayStr}
                  onChange={(e) => setFromDate(e.target.value)}
                  className="px-2.5 py-1.5 rounded-md border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-xs font-medium focus:outline-none focus:ring-1 focus:ring-orange-500"
                />
              </div>
              <div className="flex items-center gap-2 text-xs">
                <span className="font-semibold text-slate-600 dark:text-slate-400">To:</span>
                <input
                  type="date"
                  value={toDate}
                  min={fromDate}
                  max={todayStr}
                  onChange={(e) => setToDate(e.target.value)}
                  className="px-2.5 py-1.5 rounded-md border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-xs font-medium focus:outline-none focus:ring-1 focus:ring-orange-500"
                />
              </div>
              <button
                onClick={() => {
                  setPeriod("custom");
                  fetchAnalytics("custom", fromDate, toDate);
                }}
                className="px-3.5 py-1.5 rounded-md bg-orange-600 hover:bg-orange-700 text-white font-bold text-xs cursor-pointer shadow-xs transition-colors"
              >
                Apply Range Filter
              </button>
            </div>

            {period === "custom" && (
              <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Active Filter: <span className="font-bold text-slate-900 dark:text-white">{fromDate}</span> to{" "}
                <span className="font-bold text-slate-900 dark:text-white">{toDate}</span>
              </span>
            )}
          </div>
        )}
      </div>

      {/* ─── REARRANGE MODE BANNER & HIDDEN SECTIONS RESTORE BAR ─── */}
      {isRearranging && (
        <div className="space-y-3 animate-in fade-in">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 p-3.5 rounded-xl bg-orange-500/10 border-2 border-dashed border-orange-500 shadow-sm">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-lg bg-orange-500 text-white shrink-0">
                <GripVertical className="w-4 h-4" />
              </div>
              <div>
                <p className="text-xs font-bold text-slate-900 dark:text-white">
                  Customize Dashboard Layout Mode Active
                </p>
                <p className="text-[11px] text-slate-600 dark:text-slate-400">
                  Drag cards or sections to reorder them, or use the arrow buttons for 1-click shifting. Click &quot;Done Customizing&quot; when finished.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0 self-end sm:self-auto">
              <button
                onClick={resetLayout}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-gray-100 dark:hover:bg-slate-700 transition-colors cursor-pointer shadow-2xs"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset Default
              </button>
              <button
                onClick={() => setIsRearranging(false)}
                className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-orange-600 hover:bg-orange-700 text-white text-xs font-bold shadow-xs transition-colors cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                Done Customizing
              </button>
            </div>
          </div>

          {/* Hidden Sections restore bar ONLY visible in Customize Mode */}
          {widgets.some((w) => !w.visible) && (
            <div className="flex flex-wrap items-center gap-2 p-3 rounded-xl bg-gray-100 dark:bg-slate-900 border border-gray-200 dark:border-slate-800 text-xs">
              <span className="font-semibold text-slate-600 dark:text-slate-400 text-xs">
                Hidden Sections:
              </span>
              <div className="flex flex-wrap gap-1.5">
                {widgets
                  .filter((w) => !w.visible)
                  .map((w) => (
                    <button
                      key={w.id}
                      onClick={() => toggleWidgetVisibility(w.id)}
                      title="Click to restore this section"
                      className="flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-white dark:bg-slate-800 border border-gray-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 text-xs font-medium hover:border-orange-500 hover:text-orange-600 transition-colors cursor-pointer shadow-2xs"
                    >
                      <Eye className="w-3.5 h-3.5 text-orange-600 dark:text-orange-400" />
                      <span>Restore {w.label}</span>
                    </button>
                  ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Fallback Warning Banner */}
      {isUsingFallback && (
        <div className="flex items-center justify-between gap-3 p-3 rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/25 shadow-xs">
          <div className="flex items-center gap-2 text-xs text-amber-800 dark:text-amber-300">
            <WifiOff className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400" />
            <span>
              Dashboard live server service degraded. Displaying local operational cache.
            </span>
          </div>
          <button
            onClick={fetchStats}
            className="flex items-center gap-1.5 px-2 py-1 rounded-md bg-amber-200/60 dark:bg-amber-500/20 text-amber-900 dark:text-amber-300 hover:bg-amber-300/60 dark:hover:bg-amber-500/30 text-[11px] font-semibold transition-colors shrink-0 cursor-pointer"
          >
            <RefreshCw className="w-3 h-3" />
            Retry
          </button>
        </div>
      )}

      {/* ─── DYNAMIC DIRECT DRAGGABLE GRID OF ALL WIDGETS ─── */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {widgets.map((widget, widgetIdx) => {
          if (!widget.visible) return null;

          return (
            <div
              key={widget.id}
              draggable={isRearranging}
              onDragStart={isRearranging ? (e) => handleWidgetDragStart(e, widgetIdx) : undefined}
              onDragOver={isRearranging ? (e) => handleWidgetDragOver(e, widgetIdx) : undefined}
              onDrop={isRearranging ? (e) => handleWidgetDrop(e, widgetIdx) : undefined}
              onDragEnd={isRearranging ? handleWidgetDragEnd : undefined}
              className={clsx(
                widget.colSpan,
                "relative transition-all duration-200 rounded-2xl flex flex-col justify-between",
                isRearranging && [
                  "ring-2 ring-dashed ring-orange-300 dark:ring-orange-800/60 p-2.5 bg-orange-50/10 dark:bg-orange-950/5",
                  draggedWidgetIdx === widgetIdx && "opacity-30 scale-[0.98] border-2 border-dashed border-orange-500 rounded-2xl shadow-xl",
                  dragOverWidgetIdx === widgetIdx && draggedWidgetIdx !== widgetIdx && "ring-2 ring-orange-500 ring-offset-4 scale-[1.005] bg-orange-50/30 rounded-2xl shadow-md",
                ]
              )}
            >
              {/* Drag Handle & Quick Actions Header ONLY visible when isRearranging is TRUE */}
              {isRearranging && (
                <div className="flex items-center justify-between mb-2 px-2.5 py-1.5 rounded-lg bg-orange-100/70 dark:bg-orange-950/40 border border-orange-200 dark:border-orange-900/60 select-none">
                  <div
                    className="flex items-center gap-1.5 cursor-grab active:cursor-grabbing text-orange-800 dark:text-orange-300 font-bold text-xs"
                    title="Drag to shift section position"
                  >
                    <GripVertical className="w-4 h-4 text-orange-600 dark:text-orange-400" />
                    <span>
                      {widget.label} • <span className="font-normal text-slate-500 dark:text-slate-400 text-[11px]">Drag or click arrows</span>
                    </span>
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => moveWidget(widgetIdx, "up")}
                      disabled={widgetIdx === 0}
                      title="Shift Earlier"
                      className="p-1 rounded hover:bg-orange-200/70 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 disabled:opacity-20 cursor-pointer"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => moveWidget(widgetIdx, "down")}
                      disabled={widgetIdx === widgets.length - 1}
                      title="Shift Later"
                      className="p-1 rounded hover:bg-orange-200/70 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 disabled:opacity-20 cursor-pointer"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleWidgetVisibility(widget.id)}
                      title="Hide Section"
                      className="p-1 rounded hover:bg-red-100 dark:hover:bg-red-950/50 text-slate-500 hover:text-red-600 cursor-pointer"
                    >
                      <EyeOff className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}

              {/* Inner Content of the Widget */}
              <div className="flex-1 w-full">
                {renderWidgetContent(widget.id)}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function MetricRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between py-1.5 border-b border-gray-100 dark:border-slate-800/40 last:border-0">
      <span className="text-sm text-slate-600 dark:text-slate-400">{label}</span>
      <span className="text-sm font-bold text-slate-900 dark:text-slate-200 font-mono">{value}</span>
    </div>
  );
}

function StatusRow({
  label,
  status,
}: {
  label: string;
  status: "online" | "offline" | "degraded";
}) {
  const statusColors = {
    online: "bg-emerald-500 shadow-xs",
    offline: "bg-red-500 shadow-xs",
    degraded: "bg-amber-500 shadow-xs",
  };

  return (
    <div className="flex items-center justify-between py-1.5 border-b border-gray-100 dark:border-slate-800/40 last:border-0">
      <span className="text-sm text-slate-600 dark:text-slate-400">{label}</span>
      <div className="flex items-center gap-2">
        <span className={clsx("w-2 h-2 rounded-full", statusColors[status])} />
        <span className="text-xs text-slate-800 dark:text-slate-300 capitalize font-medium">{status}</span>
      </div>
    </div>
  );
}
