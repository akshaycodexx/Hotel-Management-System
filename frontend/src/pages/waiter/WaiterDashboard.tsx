import { useState, useEffect, useCallback } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import {
  ChefHat,
  Clock,
  Home,
  LogOut,
  Menu as MenuIcon,
  X,
  UtensilsCrossed,
  AlertTriangle,
  RefreshCw,
  User,
  LayoutDashboard,
  Check,
  CheckCheck,
  ArrowLeft,
  Flame,
  FileText,
} from "lucide-react";
import { clsx } from "clsx";
import { useAppDispatch, useCurrentUser } from "../../store/hooks";
import { logoutUser } from "../../store/slices/authSlice";
import { getInitials, stringToColor } from "../../utils/helpers";
import { ROUTES } from "../../utils/constants";
import HeaderClock from "../../components/common/HeaderClock";
import ThemeToggle from "../../components/common/ThemeToggle";
import NotificationBell from "../../components/common/NotificationBell";
import {
  getPendingApprovalRounds,
  approveRound,
  rejectRound,
} from "../../api/roundApi";
import { getKitchenQueue, markServed } from "../../api/kitchenApi";
import { apiGet } from "../../api/axios";
import type { TableInfo } from "../../types/session";
import type { KitchenOrderCard as KitchenOrderCardType } from "../../types/kitchen";
import type { OrderRound, RejectionCode } from "../../types/round";
import { REJECTION_REASONS } from "../../types/round";
import { useNotification } from "../../hooks/useNotification";
import { useLiveSync, emitLiveEvent } from "../../utils/liveSync";
import { formatCurrency, formatRelativeTime } from "../../utils/formatters";

type FilterTab = "all" | "pending" | "cooking" | "ready";

const NAV_ITEMS = [
  {
    path: ROUTES.WAITER_DASHBOARD,
    label: "Floor Overview",
    icon: <Home className="w-4 h-4" />,
  },
  {
    path: ROUTES.KITCHEN_DISPLAY,
    label: "Kitchen Display (KDS)",
    icon: <ChefHat className="w-4 h-4" />,
  },
];

export default function WaiterDashboard() {
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const location = useLocation();
  const currentUser = useCurrentUser();
  const isAdmin = currentUser?.role === "Admin";
  const { notifySuccess, notifyError, notifyWarning } = useNotification();

  const [mobileOpen, setMobileOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<FilterTab>("all");
  const [isLoading, setIsLoading] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<Date>(new Date());

  const goToAdminDashboard = () => {
    navigate(ROUTES.ADMIN_DASHBOARD ?? "/admin/dashboard");
    setMobileOpen(false);
  };

  // Stage 1: New orders awaiting confirmation
  const [pendingOrders, setPendingOrders] = useState<OrderRound[]>([]);
  const [approvingRoundId, setApprovingRoundId] = useState<string | null>(null);

  // Stage 2: Orders currently cooking in the kitchen
  const [cookingOrders, setCookingOrders] = useState<KitchenOrderCardType[]>([]);

  // Stage 3: Orders ready for delivery on counter
  const [readyOrders, setReadyOrders] = useState<KitchenOrderCardType[]>([]);
  const [servingRoundId, setServingRoundId] = useState<string | null>(null);

  // Late seated tables (15+ min with no order)
  const [lateTables, setLateTables] = useState<TableInfo[]>([]);

  // Rejection modal state
  const [rejectModalOrder, setRejectModalOrder] = useState<OrderRound | null>(null);
  const [rejectionCode, setRejectionCode] = useState<RejectionCode>("OUT_OF_STOCK");
  const [customReason, setCustomReason] = useState("");
  const [isRejecting, setIsRejecting] = useState(false);

  const isActive = (path: string) => location.pathname === path;

  // ─── Fetch All Floor Data ──────────────────────────────────────────────────
  const loadAll = useCallback(async () => {
    try {
      setIsLoading(true);
      const [pending, queue, tablesRes] = await Promise.all([
        getPendingApprovalRounds().catch(() => []),
        getKitchenQueue().catch(() => []),
        apiGet<TableInfo[]>("/tables").catch(() => ({ data: [] })),
      ]);

      setPendingOrders(Array.isArray(pending) ? pending : []);

      const safeQueue = Array.isArray(queue) ? queue : [];
      setCookingOrders(
        safeQueue.filter((o) =>
          [
            "In Kitchen Queue",
            "Approved",
            "Kitchen Accepted",
            "Accepted",
            "Preparing",
          ].includes(o.round.status)
        )
      );
      setReadyOrders(safeQueue.filter((o) => o.round.status === "Ready"));

      const allTables = Array.isArray(tablesRes?.data) ? tablesRes.data : [];
      setLateTables(allTables.filter((t) => t.status === "Late - No Order" || t.is_late_no_order));
      setLastUpdated(new Date());
    } catch (err) {
      console.warn("Failed to load floor service data:", err);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
    const interval = setInterval(loadAll, 5000);
    return () => clearInterval(interval);
  }, [loadAll]);

  // Live real-time broadcast sync across all devices
  useLiveSync(
    [
      "ORDER_SUBMITTED",
      "ORDER_APPROVED",
      "ORDER_READY",
      "ORDER_SERVED",
      "ORDER_REJECTED",
      "ALL",
    ],
    () => {
      loadAll();
    }
  );

  // ─── ACTION 1: Accept Order ────────────────────────────────────────────────
  const handleAcceptOrder = async (round: OrderRound) => {
    try {
      setApprovingRoundId(round.id);
      await approveRound({
        round_id: round.id,
        approved_by: currentUser?.id || "waiter",
      });
      const tableLabel =
        (round as any).table_name || `Table ${(round as any).table_code || ""}`;
      notifySuccess("Order Accepted", `${tableLabel} order was sent to the kitchen.`);
      emitLiveEvent("ORDER_APPROVED", { roundId: round.id });
      loadAll();
    } catch (err: any) {
      notifyError("Accept Failed", err?.message || "Could not accept order.");
    } finally {
      setApprovingRoundId(null);
    }
  };

  // ─── ACTION 2: Reject Order ────────────────────────────────────────────────
  const handleConfirmReject = async () => {
    if (!rejectModalOrder) return;
    try {
      setIsRejecting(true);
      const reasonText =
        rejectionCode === "CUSTOM"
          ? customReason.trim() || "Item unavailable"
          : REJECTION_REASONS[rejectionCode];

      await rejectRound({
        round_id: rejectModalOrder.id,
        rejection_reason: reasonText,
        rejection_code: rejectionCode,
        rejected_by: currentUser?.id || "waiter",
      });

      const tableLabel =
        (rejectModalOrder as any).table_name ||
        `Table ${(rejectModalOrder as any).table_code || ""}`;
      notifyWarning("Order Declined", `${tableLabel} order was declined.`);
      emitLiveEvent("ORDER_REJECTED", {
        roundId: rejectModalOrder.id,
        reason: reasonText,
      });
      setRejectModalOrder(null);
      setCustomReason("");
      loadAll();
    } catch (err: any) {
      notifyError("Decline Failed", err?.message || "Could not decline order.");
    } finally {
      setIsRejecting(false);
    }
  };

  // ─── ACTION 3: Mark Served ─────────────────────────────────────────────────
  const handleServeOrder = async (roundId: string, tableName: string) => {
    try {
      setServingRoundId(roundId);
      await markServed(roundId);
      notifySuccess("Order Delivered", `${tableName} order marked as delivered.`);
      emitLiveEvent("ORDER_SERVED", { roundId });
      loadAll();
    } catch (err: any) {
      notifyError("Update Failed", err?.message || "Could not update order status.");
    } finally {
      setServingRoundId(null);
    }
  };

  const handleLogout = async () => {
    await dispatch(logoutUser());
    navigate(ROUTES.LOGIN);
  };

  const isAllClear =
    pendingOrders.length === 0 &&
    cookingOrders.length === 0 &&
    readyOrders.length === 0;

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col font-sans transition-colors duration-200">
      {/* ─── Top Navigation Bar ────────────────────────────────────────────── */}
      <header className="sticky top-[var(--imp-banner-height,0px)] z-40 bg-slate-900 border-b border-slate-800 shadow-sm">
        <div className="max-w-6xl mx-auto px-4 h-16 flex items-center justify-between gap-4">
          {/* Left: Brand + Console Title */}
          <div className="flex items-center gap-3 shrink-0">
            <button
              onClick={() => setMobileOpen(true)}
              className="md:hidden p-2 rounded-lg text-slate-400 hover:bg-slate-800 hover:text-slate-200"
              aria-label="Open navigation menu"
            >
              <MenuIcon className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-orange-500/15 border border-orange-500/30 flex items-center justify-center text-orange-400 shrink-0">
                <UtensilsCrossed className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <h1 className="text-sm font-semibold text-slate-100 leading-tight">
                  Service Floor
                </h1>
                <p className="text-[11px] text-slate-400 leading-none mt-0.5">
                  Live Order Dispatch & Table Service
                </p>
              </div>
            </div>
          </div>

          {/* Desktop Nav Items */}
          <nav className="hidden md:flex items-center gap-1.5 p-1 rounded-xl bg-slate-950/70 border border-slate-800">
            {NAV_ITEMS.map((item) => (
              <button
                key={item.path}
                onClick={() => navigate(item.path)}
                className={clsx(
                  "flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors",
                  isActive(item.path)
                    ? "bg-slate-800 text-slate-100 shadow-xs font-semibold"
                    : "text-slate-400 hover:text-slate-200 hover:bg-slate-800/40"
                )}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            ))}
          </nav>

          {/* Right Header Controls */}
          <div className="flex items-center gap-2 shrink-0">
            {/* Live Indicator */}
            <div className="hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-[11px] font-medium">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              <span>Live Floor</span>
            </div>

            {isAdmin && (
              <button
                onClick={goToAdminDashboard}
                className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-700 bg-slate-800/80 text-xs font-medium text-slate-200 hover:bg-slate-700/80 transition-colors"
                title="Return to Management Console"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Admin Console</span>
              </button>
            )}

            <HeaderClock className="hidden lg:inline-flex text-xs font-mono text-slate-400" />
            <ThemeToggle />
            <NotificationBell />

            {/* Staff Profile Badge */}
            <div
              className="flex items-center gap-2 pl-2 border-l border-slate-800"
              title={currentUser?.name ?? "Service Staff"}
            >
              <div
                className="w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold text-white shrink-0 shadow-sm"
                style={{
                  backgroundColor: currentUser
                    ? stringToColor(currentUser.name)
                    : "#334155",
                }}
              >
                {currentUser ? getInitials(currentUser.name) : "W"}
              </div>
              <span className="text-xs font-medium text-slate-300 hidden xl:inline max-w-[100px] truncate">
                {currentUser?.name ?? "Waiter"}
              </span>
            </div>

            <button
              onClick={handleLogout}
              className="p-2 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition-colors"
              title="Sign Out"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {/* ─── Mobile Navigation Drawer ──────────────────────────────────────── */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 md:hidden">
          <div
            className="absolute inset-0 bg-black/50 backdrop-blur-xs"
            onClick={() => setMobileOpen(false)}
          />
          <div className="absolute left-0 top-0 bottom-0 w-64 bg-slate-900 border-r border-slate-800 p-5 flex flex-col justify-between shadow-xl">
            <div>
              <div className="flex items-center justify-between pb-4 border-b border-slate-800 mb-4">
                <div className="flex items-center gap-2.5">
                  <div
                    className="w-8 h-8 rounded-full flex items-center justify-center font-bold text-xs text-white"
                    style={{
                      backgroundColor: currentUser
                        ? stringToColor(currentUser.name)
                        : "#334155",
                    }}
                  >
                    {currentUser ? getInitials(currentUser.name) : "W"}
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-slate-100">{currentUser?.name}</p>
                    <p className="text-[10px] text-slate-400">
                      {isAdmin ? "Administrator" : "Service Staff"}
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => setMobileOpen(false)}
                  className="p-1 rounded-lg text-slate-400 hover:text-slate-200"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {isAdmin && (
                <button
                  onClick={goToAdminDashboard}
                  className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-slate-200 bg-slate-800 border border-slate-700/70 mb-3"
                >
                  <LayoutDashboard className="w-4 h-4" />
                  <span>Admin Console</span>
                </button>
              )}

              <div className="space-y-1">
                {NAV_ITEMS.map((item) => (
                  <button
                    key={item.path}
                    onClick={() => {
                      navigate(item.path);
                      setMobileOpen(false);
                    }}
                    className={clsx(
                      "w-full flex items-center gap-3 px-3 py-2 rounded-lg text-xs font-medium transition-colors text-left",
                      isActive(item.path)
                        ? "bg-slate-800 text-slate-100 font-semibold shadow-xs"
                        : "text-slate-400 hover:text-slate-200 hover:bg-slate-800/60"
                    )}
                  >
                    {item.icon}
                    <span>{item.label}</span>
                  </button>
                ))}
              </div>
            </div>

            <button
              onClick={handleLogout}
              className="w-full flex items-center justify-center gap-2 py-2 rounded-lg bg-rose-500/10 text-rose-400 border border-rose-500/20 text-xs font-semibold hover:bg-rose-500/20 transition-colors"
            >
              <LogOut className="w-4 h-4" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      )}

      {/* ─── Main Content Container ────────────────────────────────────────── */}
      <main className="flex-1 max-w-5xl mx-auto w-full px-4 py-6 space-y-6">
        {/* Filter Navigation & Refresh Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-900 border border-slate-800 p-2 rounded-xl shadow-xs">
          {/* Segmented Control */}
          <div className="flex items-center gap-1 overflow-x-auto scrollbar-none">
            <button
              onClick={() => setActiveTab("all")}
              className={clsx(
                "px-3.5 py-1.5 rounded-lg text-xs font-medium flex items-center gap-2 transition-colors shrink-0",
                activeTab === "all"
                  ? "bg-slate-800 text-slate-100 font-semibold shadow-xs"
                  : "text-slate-400 hover:text-slate-200 hover:bg-slate-800/40"
              )}
            >
              <span>All Orders</span>
              <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-slate-800 border border-slate-700 text-slate-300 font-mono">
                {pendingOrders.length + cookingOrders.length + readyOrders.length}
              </span>
            </button>

            <button
              onClick={() => setActiveTab("pending")}
              className={clsx(
                "px-3.5 py-1.5 rounded-lg text-xs font-medium flex items-center gap-2 transition-colors shrink-0",
                activeTab === "pending"
                  ? "bg-slate-800 text-slate-100 font-semibold shadow-xs"
                  : "text-slate-400 hover:text-slate-200 hover:bg-slate-800/40"
              )}
            >
              <span>Incoming</span>
              {pendingOrders.length > 0 && (
                <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-amber-500/20 text-amber-400 border border-amber-500/30 font-bold font-mono">
                  {pendingOrders.length}
                </span>
              )}
            </button>

            <button
              onClick={() => setActiveTab("cooking")}
              className={clsx(
                "px-3.5 py-1.5 rounded-lg text-xs font-medium flex items-center gap-2 transition-colors shrink-0",
                activeTab === "cooking"
                  ? "bg-slate-800 text-slate-100 font-semibold shadow-xs"
                  : "text-slate-400 hover:text-slate-200 hover:bg-slate-800/40"
              )}
            >
              <span>In Kitchen</span>
              {cookingOrders.length > 0 && (
                <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-sky-500/20 text-sky-400 border border-sky-500/30 font-bold font-mono">
                  {cookingOrders.length}
                </span>
              )}
            </button>

            <button
              onClick={() => setActiveTab("ready")}
              className={clsx(
                "px-3.5 py-1.5 rounded-lg text-xs font-medium flex items-center gap-2 transition-colors shrink-0",
                activeTab === "ready"
                  ? "bg-slate-800 text-slate-100 font-semibold shadow-xs"
                  : "text-slate-400 hover:text-slate-200 hover:bg-slate-800/40"
              )}
            >
              <span>Ready for Service</span>
              {readyOrders.length > 0 && (
                <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 font-bold font-mono">
                  {readyOrders.length}
                </span>
              )}
            </button>
          </div>

          {/* Quick Refresh */}
          <div className="flex items-center gap-2 px-2 self-end sm:self-auto">
            <span className="text-[11px] text-slate-400 font-mono hidden md:inline">
              Sync: {formatRelativeTime(lastUpdated.toISOString())}
            </span>
            <button
              onClick={loadAll}
              disabled={isLoading}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-slate-700 bg-slate-800/80 text-xs font-medium text-slate-300 hover:bg-slate-700 hover:text-slate-100 transition-colors"
              title="Refresh floor status"
            >
              <RefreshCw className={clsx("w-3.5 h-3.5", isLoading && "animate-spin text-slate-300")} />
              <span>Refresh</span>
            </button>
          </div>
        </div>

        {/* ─── LATE TABLES ALERT BANNER ──────────────────────────────────────── */}
        {lateTables.length > 0 && (
          <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/25 shadow-xs">
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
              <div className="flex-1">
                <h2 className="text-xs font-bold uppercase tracking-wider text-amber-400">
                  Tables Awaiting Order Placement ({lateTables.length})
                </h2>
                <p className="text-xs text-amber-300/80 mt-0.5">
                  Guests have been seated for 15+ minutes without placing an order.
                </p>
                <div className="flex flex-wrap gap-2 mt-3">
                  {lateTables.map((t) => (
                    <div
                      key={t.id}
                      className="px-3 py-1.5 rounded-lg bg-slate-900 border border-amber-500/30 text-xs flex items-center gap-2 shadow-xs"
                    >
                      <span className="font-bold text-slate-100">
                        #{t.busy_table_code}
                      </span>
                      <span className="text-slate-600">|</span>
                      <span className="text-slate-300">{t.table_name}</span>
                      <span className="text-amber-400 font-mono text-[11px]">
                        ({t.idle_minutes ?? 15}m idle)
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ─── SECTION 1: INCOMING ORDERS (AWAITING ACCEPTANCE) ──────────────── */}
        {(activeTab === "pending" || activeTab === "all") && (
          <section className="space-y-3">
            <div className="flex items-center justify-between pb-1 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-amber-500" />
                <h2 className="text-xs font-bold uppercase tracking-wider text-slate-200">
                  Incoming Orders
                </h2>
                <span className="text-xs text-slate-400 font-mono">
                  ({pendingOrders.length})
                </span>
              </div>
              <span className="text-[11px] text-slate-500">
                Requires floor verification
              </span>
            </div>

            {pendingOrders.length === 0 ? (
              activeTab === "pending" && (
                <div className="py-12 px-4 rounded-xl bg-slate-900 border border-slate-800 text-center space-y-1">
                  <p className="text-sm font-medium text-slate-300">
                    No incoming orders awaiting confirmation
                  </p>
                  <p className="text-xs text-slate-500">
                    New orders placed by guests will appear here automatically.
                  </p>
                </div>
              )
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {pendingOrders.map((round) => {
                  const tableCode =
                    (round as any).busy_table_code ||
                    (round as any).table_code ||
                    ((round as any).table_name
                      ? (round as any).table_name.replace(/[^0-9]/g, "")
                      : "") ||
                    "T";
                  const tableName =
                    (round as any).table_name || `Table ${tableCode}`;
                  const customerName = (round as any).customer_name || "Guest";
                  const isApprovingThis = approvingRoundId === round.id;

                  return (
                    <div
                      key={round.id}
                      className="bg-slate-900 border border-slate-800 hover:border-slate-700 rounded-xl p-4 shadow-xs space-y-3 flex flex-col justify-between transition-colors"
                    >
                      <div>
                        {/* Card Header */}
                        <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-800">
                          <div className="flex items-center gap-3">
                            <div className="w-10 h-10 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-400 flex items-center justify-center font-bold text-sm font-mono shrink-0">
                              {tableCode}
                            </div>
                            <div>
                              <p className="text-sm font-bold text-slate-100">
                                {tableName}
                              </p>
                              <div className="flex items-center gap-2 text-xs text-slate-400 mt-0.5">
                                <span className="flex items-center gap-1">
                                  <User className="w-3 h-3 text-slate-500" />
                                  {customerName}
                                </span>
                                <span>·</span>
                                <span className="flex items-center gap-1 font-mono text-slate-400">
                                  <Clock className="w-3 h-3 text-slate-500" />
                                  {formatRelativeTime(round.created_at)}
                                </span>
                              </div>
                            </div>
                          </div>

                          <div className="text-right">
                            <span className="inline-block px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-amber-500/15 text-amber-400 border border-amber-500/30">
                              Action Required
                            </span>
                            <p className="text-[10px] text-slate-400 font-mono mt-1">
                              Round #{round.round_number}
                            </p>
                          </div>
                        </div>

                        {/* Items List */}
                        <div className="py-3 space-y-2">
                          {round.items?.map((it, idx) => (
                            <div
                              key={idx}
                              className="flex items-center justify-between text-xs py-1.5 px-2.5 rounded-lg bg-slate-800/60 border border-slate-800"
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <span className="font-bold text-slate-100 font-mono shrink-0">
                                  {it.quantity}×
                                </span>
                                <span className="font-medium text-slate-200 truncate">
                                  {it.item_name}
                                </span>
                              </div>
                              <span className="font-mono text-slate-400 shrink-0 ml-2">
                                {formatCurrency(
                                  it.line_total || it.quantity * it.unit_price
                                )}
                              </span>
                            </div>
                          ))}
                        </div>

                        {/* Special Instructions */}
                        {round.special_instructions && (
                          <div className="p-2.5 rounded-lg bg-slate-800 border border-slate-700/60 text-xs text-slate-300 flex items-start gap-2 mb-3">
                            <FileText className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                            <span>{round.special_instructions}</span>
                          </div>
                        )}
                      </div>

                      {/* Card Footer */}
                      <div className="pt-3 border-t border-slate-800 flex items-center justify-between gap-3">
                        <div>
                          <span className="text-[10px] text-slate-500 uppercase tracking-wider block font-semibold">Total</span>
                          <span className="text-sm font-bold font-mono text-slate-100">
                            {formatCurrency(round.round_subtotal)}
                          </span>
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => {
                              setRejectModalOrder(round);
                              setRejectionCode("OUT_OF_STOCK");
                              setCustomReason("");
                            }}
                            disabled={isApprovingThis}
                            className="px-3 py-1.5 rounded-lg border border-slate-700 bg-slate-800/60 hover:border-rose-500/40 text-slate-300 hover:text-rose-400 hover:bg-rose-500/10 text-xs font-medium transition-colors disabled:opacity-50"
                          >
                            Decline
                          </button>

                          <button
                            onClick={() => handleAcceptOrder(round)}
                            disabled={isApprovingThis}
                            className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold shadow-xs transition-colors disabled:opacity-50"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>{isApprovingThis ? "Accepting..." : "Accept Order"}</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* ─── SECTION 2: IN KITCHEN (PREPARATION IN PROGRESS) ───────────────── */}
        {(activeTab === "cooking" || activeTab === "all") && (
          <section className="space-y-3">
            <div className="flex items-center justify-between pb-1 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-sky-500" />
                <h2 className="text-xs font-bold uppercase tracking-wider text-slate-200">
                  In Kitchen Preparation
                </h2>
                <span className="text-xs text-slate-400 font-mono">
                  ({cookingOrders.length})
                </span>
              </div>
              <span className="text-[11px] text-slate-500">
                Culinary execution
              </span>
            </div>

            {cookingOrders.length === 0 ? (
              activeTab === "cooking" && (
                <div className="py-12 px-4 rounded-xl bg-slate-900 border border-slate-800 text-center space-y-1">
                  <p className="text-sm font-medium text-slate-300">
                    No active dishes currently in preparation
                  </p>
                  <p className="text-xs text-slate-500">
                    Accepted orders will appear here while the kitchen team prepares them.
                  </p>
                </div>
              )
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {cookingOrders.map((order) => {
                  const tableCode =
                    order.table?.busy_table_code ||
                    order.table?.table_code ||
                    (order.table?.table_name
                      ? order.table.table_name.replace(/[^0-9]/g, "")
                      : "") ||
                    "T";
                  const tableName = order.table?.table_name || `Table ${tableCode}`;

                  return (
                    <div
                      key={order.round.id}
                      className="bg-slate-900 border border-slate-800 hover:border-slate-700 rounded-xl p-4 shadow-xs space-y-3 transition-colors"
                    >
                      <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-800">
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 rounded-lg bg-sky-500/15 border border-sky-500/30 text-sky-400 flex items-center justify-center font-bold text-sm font-mono shrink-0">
                            {tableCode}
                          </div>
                          <div>
                            <p className="text-sm font-bold text-slate-100">
                              {tableName}
                            </p>
                            <p className="text-xs text-slate-400 mt-0.5">
                              {order.customer_name ? `Guest: ${order.customer_name}` : "Dine-in"} · Round #{order.round.round_number}
                            </p>
                          </div>
                        </div>

                        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-sky-500/15 text-sky-400 border border-sky-500/30">
                          <Flame className="w-3 h-3 text-sky-400" />
                          <span>Preparing</span>
                        </span>
                      </div>

                      {/* Items */}
                      <div className="py-1 space-y-1.5">
                        {order.round.items?.map((it, idx) => (
                          <div
                            key={idx}
                            className="flex items-center justify-between text-xs py-1.5 px-2 rounded-lg bg-slate-800/60 border border-slate-800"
                          >
                            <span className="text-slate-200 font-medium truncate">
                              {it.item_name}
                            </span>
                            <span className="font-mono text-xs font-bold text-slate-100 shrink-0 ml-2">
                              {it.quantity}×
                            </span>
                          </div>
                        ))}
                      </div>

                      <div className="pt-2 border-t border-slate-800 flex items-center justify-between text-[11px] text-slate-400 font-mono">
                        <span>Cooking in kitchen</span>
                        <span>{formatRelativeTime(order.round.created_at)}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* ─── SECTION 3: READY FOR SERVICE (READY ON PASS) ──────────────────── */}
        {(activeTab === "ready" || activeTab === "all") && (
          <section className="space-y-3">
            <div className="flex items-center justify-between pb-1 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-emerald-500" />
                <h2 className="text-xs font-bold uppercase tracking-wider text-slate-200">
                  Ready for Table Delivery
                </h2>
                <span className="text-xs text-slate-400 font-mono">
                  ({readyOrders.length})
                </span>
              </div>
              <span className="text-[11px] text-slate-500">
                Prepared on kitchen pass
              </span>
            </div>

            {readyOrders.length === 0 ? (
              activeTab === "ready" && (
                <div className="py-12 px-4 rounded-xl bg-slate-900 border border-slate-800 text-center space-y-1">
                  <p className="text-sm font-medium text-slate-300">
                    Kitchen pass is clear
                  </p>
                  <p className="text-xs text-slate-500">
                    Prepared dishes will appear here for immediate table delivery.
                  </p>
                </div>
              )
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {readyOrders.map((order) => {
                  const tableCode =
                    order.table?.busy_table_code ||
                    order.table?.table_code ||
                    (order.table?.table_name
                      ? order.table.table_name.replace(/[^0-9]/g, "")
                      : "") ||
                    "T";
                  const tableName = order.table?.table_name || `Table ${tableCode}`;
                  const isServingThis = servingRoundId === order.round.id;

                  return (
                    <div
                      key={order.round.id}
                      className="bg-slate-900 border border-emerald-500/40 hover:border-emerald-500/60 rounded-xl p-4 shadow-sm space-y-3 flex flex-col justify-between transition-colors"
                    >
                      <div>
                        {/* Header */}
                        <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-800">
                          <div className="flex items-center gap-3">
                            <div className="w-10 h-10 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 flex items-center justify-center font-bold text-sm font-mono shrink-0 shadow-xs">
                              {tableCode}
                            </div>
                            <div>
                              <p className="text-sm font-bold text-slate-100">
                                {tableName}
                              </p>
                              <p className="text-xs text-slate-400 mt-0.5">
                                {order.customer_name ? `Guest: ${order.customer_name}` : "Dine-in"} · Round #{order.round.round_number}
                              </p>
                            </div>
                          </div>

                          <div className="text-right">
                            <span className="inline-block px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                              Ready for Service
                            </span>
                            {order.round.ready_at && (
                              <p className="text-[10px] text-slate-400 font-mono mt-1">
                                {formatRelativeTime(order.round.ready_at)}
                              </p>
                            )}
                          </div>
                        </div>

                        {/* Items */}
                        <div className="py-3 space-y-1.5">
                          {order.round.items?.map((it, idx) => (
                            <div
                              key={idx}
                              className="flex items-center justify-between text-xs py-1.5 px-2.5 rounded-lg bg-slate-800/60 border border-slate-800"
                            >
                              <span className="font-medium text-slate-200 truncate">
                                {it.item_name}
                              </span>
                              <span className="font-mono text-xs font-bold text-emerald-400 shrink-0 ml-2">
                                {it.quantity}×
                              </span>
                            </div>
                          ))}
                        </div>

                        {/* Special Instructions */}
                        {order.round.special_instructions && (
                          <div className="p-2.5 rounded-lg bg-slate-800 border border-slate-700/60 text-xs text-slate-300 flex items-start gap-2 mb-3">
                            <FileText className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                            <span>{order.round.special_instructions}</span>
                          </div>
                        )}
                      </div>

                      {/* Delivery Button */}
                      <button
                        onClick={() => handleServeOrder(order.round.id, tableName)}
                        disabled={isServingThis}
                        className="w-full py-2.5 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs flex items-center justify-center gap-2 shadow-sm transition-colors disabled:opacity-50"
                      >
                        <CheckCheck className="w-4 h-4" />
                        <span>{isServingThis ? "Updating..." : "Confirm Delivered to Table"}</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* ─── ALL CLEAR STATE ──────────────────────────────────────────────── */}
        {isAllClear && activeTab === "all" && (
          <div className="py-16 px-4 rounded-xl bg-slate-900 border border-slate-800 text-center space-y-3 shadow-xs">
            <div className="w-12 h-12 rounded-full bg-slate-800 border border-slate-700/60 flex items-center justify-center mx-auto text-emerald-400">
              <CheckCheck className="w-6 h-6" />
            </div>
            <div className="space-y-1">
              <h3 className="text-sm font-semibold text-slate-100">
                All Floor Orders Fulfilled
              </h3>
              <p className="text-xs text-slate-400 max-w-sm mx-auto">
                No orders are currently waiting for confirmation, in the kitchen, or pending table delivery.
              </p>
            </div>
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-800 border border-slate-700/60 text-[11px] font-mono text-slate-300">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
              <span>Monitoring floor live</span>
            </div>
          </div>
        )}
      </main>

      {/* ─── DECLINE ORDER REASON DIALOG ──────────────────────────────────── */}
      {rejectModalOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in">
          <div className="bg-slate-900 border border-slate-800 rounded-xl w-full max-w-md p-5 space-y-4 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2 text-rose-400">
                <AlertTriangle className="w-4 h-4" />
                <h3 className="text-sm font-semibold text-slate-100">
                  Decline Order Request
                </h3>
              </div>
              <button
                onClick={() => setRejectModalOrder(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-400">
              Select a reason for declining Round #{rejectModalOrder.round_number} at{" "}
              {(rejectModalOrder as any).table_name || "the table"}. The guests will be notified immediately.
            </p>

            {/* Reasons List */}
            <div className="space-y-2">
              {(Object.keys(REJECTION_REASONS) as RejectionCode[]).map((code) => (
                <label
                  key={code}
                  className={clsx(
                    "flex items-center gap-2.5 p-2.5 rounded-lg border text-xs cursor-pointer transition-colors",
                    rejectionCode === code
                      ? "bg-rose-500/15 border-rose-500/40 text-rose-300 font-medium"
                      : "bg-slate-800/60 border-slate-800 text-slate-300 hover:bg-slate-800"
                  )}
                >
                  <input
                    type="radio"
                    name="rejectionCode"
                    value={code}
                    checked={rejectionCode === code}
                    onChange={() => setRejectionCode(code)}
                    className="accent-rose-500"
                  />
                  <span>{REJECTION_REASONS[code]}</span>
                </label>
              ))}

              {rejectionCode === "CUSTOM" && (
                <input
                  type="text"
                  placeholder="Specify custom reason..."
                  value={customReason}
                  onChange={(e) => setCustomReason(e.target.value)}
                  className="w-full text-xs px-3 py-2 rounded-lg bg-slate-800 border border-slate-700 text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-rose-500"
                />
              )}
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-800">
              <button
                onClick={() => setRejectModalOrder(null)}
                className="px-3.5 py-1.5 rounded-lg border border-slate-700 bg-slate-800/60 text-slate-300 text-xs font-medium hover:bg-slate-800 transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handleConfirmReject}
                disabled={isRejecting}
                className="px-4 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold shadow-xs transition-colors disabled:opacity-50"
              >
                {isRejecting ? "Declining..." : "Confirm Decline"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
