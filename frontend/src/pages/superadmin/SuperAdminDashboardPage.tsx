// src/pages/superadmin/SuperAdminDashboardPage.tsx
import { useEffect, useState, useCallback, useMemo, useRef } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  Store,
  CreditCard,
  PlusCircle,
  ArrowUpRight,
  RefreshCw,
  LogIn,
  Power,
  Users,
  AlertTriangle,
  CheckCircle2,
  Clock,
  TrendingUp,
  BarChart3,
  Activity,
  ExternalLink,
  Calendar,
} from "lucide-react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  PieChart,
  Pie,
  Cell,
} from "recharts";
import toast from "react-hot-toast";
import {
  fetchSuperAdminStats,
  toggleTenantStatus,
} from "../../api/superAdminApi";
import type {
  SuperAdminDashboardStats,
  PaymentSummary,
  SuperAdminUserStats,
} from "../../types/tenant";
import { ROUTES } from "../../utils/constants";
import { useAppDispatch } from "../../store/hooks";
import { startRestaurantImpersonation } from "../../utils/impersonation";
import ChefLoader from "../../components/ChefLoader";
import PaymentDueModal, {
  type PaymentDueFilter,
} from "../../components/superadmin/PaymentDueModal";

type RevenuePeriod = "monthly" | "yearly";
type RevenueMetric = "subscription_revenue" | "total_revenue" | "order_revenue";
type ChartVisualType = "bar" | "area";
type UserGraphScope = "staff" | "tenants";

const COLORS = {
  paid: "#10b981", // Emerald
  dueSoon: "#f59e0b", // Amber
  overdue: "#f43f5e", // Rose
  active: "#10b981", // Emerald
  disabled: "#f43f5e", // Rose
  indigo: "#6366f1",
  violet: "#8b5cf6",
  empty: "#475569",
};

function formatCompactINR(val: number): string {
  const abs = Math.abs(val);
  if (abs >= 10000000) return `₹${(val / 10000000).toFixed(1)}Cr`;
  if (abs >= 100000) return `₹${(val / 100000).toFixed(1)}L`;
  if (abs >= 1000) return `₹${(val / 1000).toFixed(1)}K`;
  return `₹${val}`;
}

function formatFullINR(val: number): string {
  return `₹${Number(val || 0).toLocaleString("en-IN")}`;
}

export default function SuperAdminDashboardPage() {
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const [stats, setStats] = useState<SuperAdminDashboardStats | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [chartLoading, setChartLoading] = useState<boolean>(false);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Revenue Chart Controls
  const [revenuePeriod, setRevenuePeriod] = useState<RevenuePeriod>("monthly");
  const [selectedYear, setSelectedYear] = useState<number | "all">(
    new Date().getFullYear()
  );
  const [revenueMetric, setRevenueMetric] = useState<RevenueMetric>("subscription_revenue");
  const [chartType, setChartType] = useState<ChartVisualType>("bar");

  // Active vs Disabled Users Scope Toggle
  const [userScope, setUserScope] = useState<UserGraphScope>("tenants");

  // Payment Due Popup State
  const [dueModalOpen, setDueModalOpen] = useState<boolean>(false);
  const [dueModalFilter, setDueModalFilter] = useState<PaymentDueFilter>("all");
  const hasLoadedRef = useRef<boolean>(false);

  const loadStats = useCallback(
    async (forceFullLoading = false) => {
      try {
        if (!hasLoadedRef.current || forceFullLoading) {
          setLoading(true);
        } else {
          setChartLoading(true);
        }
        setError(null);
        const data = await fetchSuperAdminStats({
          period: revenuePeriod,
          year: revenuePeriod === "monthly" ? selectedYear : undefined,
        });
        setStats(data);
        hasLoadedRef.current = true;
      } catch (err: unknown) {
        const e = err as { message?: string };
        setError(e?.message || "Failed to load dashboard metrics.");
      } finally {
        setLoading(false);
        setChartLoading(false);
      }
    },
    [revenuePeriod, selectedYear]
  );

  useEffect(() => {
    loadStats();
  }, [loadStats]);

  const handlePeriodChange = (newPeriod: RevenuePeriod) => {
    setRevenuePeriod(newPeriod);
  };

  const handleYearChange = (val: string) => {
    setSelectedYear(val === "all" ? "all" : Number(val));
  };

  const openDuePopup = (filter: PaymentDueFilter = "all") => {
    setDueModalFilter(filter);
    setDueModalOpen(true);
  };

  const handleToggleStatus = async (id: string, name: string, currentStatus: string) => {
    try {
      setActionLoading(id);
      const target = currentStatus === "active" ? "suspended" : "active";
      await toggleTenantStatus(id, target);
      toast.success(
        target === "active"
          ? `'${name}' activated`
          : `'${name}' deactivated (suspended)`
      );
      await loadStats();
    } catch (err: unknown) {
      const e = err as { message?: string };
      toast.error("Status change failed: " + (e?.message || "Error"));
    } finally {
      setActionLoading(null);
    }
  };

  const handleImpersonate = async (id: string) => {
    try {
      setActionLoading(`imp-${id}`);
      await startRestaurantImpersonation(id, dispatch, navigate);
    } catch (err: unknown) {
      const msg = typeof err === "string" ? err : ((err as { message?: string })?.message || "Error");
      toast.error("Impersonation failed: " + msg);
      setActionLoading(null);
    }
  };

  const handleImpersonateNewTab = (id: string) => {
    window.open(`/superadmin/launch-tenant/${id}`, "_blank", "noopener,noreferrer");
  };

  // Safe defaults
  const paymentSummary: PaymentSummary = useMemo(
    () =>
      stats?.payment_summary ?? {
        paid_count: stats?.active_tenants ?? 0,
        paid_amount: stats?.mrr ?? 0,
        due_soon_count: stats?.expiring_soon ?? 0,
        due_soon_amount: 0,
        overdue_count: stats?.suspended_tenants ?? 0,
        overdue_amount: 0,
        total_due_count: (stats?.suspended_tenants ?? 0) + (stats?.expiring_soon ?? 0),
        total_due_amount: 0,
      },
    [stats]
  );

  const userStats: SuperAdminUserStats = useMemo(
    () =>
      stats?.user_stats ?? {
        total_staff_users: 0,
        active_staff_users: 0,
        disabled_staff_users: 0,
        total_tenants: stats?.total_tenants ?? 0,
        active_tenants: stats?.active_tenants ?? 0,
        disabled_tenants: stats?.suspended_tenants ?? 0,
        role_breakdown: [],
      },
    [stats]
  );

  const dueTenants = stats?.due_tenants ?? [];
  const revenueSeries = stats?.revenue_series ?? [];
  const availableYears = useMemo(() => {
    if (stats?.available_years && stats.available_years.length > 0) {
      return stats.available_years;
    }
    const cur = new Date().getFullYear();
    return [cur + 1, cur, cur - 1, cur - 2, cur - 3, cur - 4];
  }, [stats?.available_years]);

  // Revenue KPI calculations for selected chart period & metric
  const revenueMeta = useMemo(() => {
    const values = revenueSeries.map((pt) => ({
      label: pt.label,
      value: Number(pt[revenueMetric] || 0),
    }));
    const total = values.reduce((acc, v) => acc + v.value, 0);
    const peak = values.reduce(
      (best, cur) => (cur.value > best.value ? cur : best),
      { label: "-", value: 0 }
    );
    const nonZeroBuckets = values.filter((v) => v.value > 0).length;
    const avg = values.length > 0 ? total / values.length : 0;
    return { total, peak, avg, nonZeroBuckets };
  }, [revenueSeries, revenueMetric]);

  // Payment Due Circle Graph Data
  const paymentPieData = useMemo(() => {
    const raw = [
      {
        key: "paid" as PaymentDueFilter,
        name: "Paid",
        value: paymentSummary.paid_count,
        amount: paymentSummary.paid_amount,
        color: COLORS.paid,
      },
      {
        key: "due_soon" as PaymentDueFilter,
        name: "Due Soon",
        value: paymentSummary.due_soon_count,
        amount: paymentSummary.due_soon_amount,
        color: COLORS.dueSoon,
      },
      {
        key: "overdue" as PaymentDueFilter,
        name: "Overdue",
        value: paymentSummary.overdue_count,
        amount: paymentSummary.overdue_amount,
        color: COLORS.overdue,
      },
    ];
    const nonZero = raw.filter((item) => item.value > 0);
    return {
      all: raw,
      chart:
        nonZero.length > 0
          ? nonZero
          : [{ key: "all" as PaymentDueFilter, name: "No Data", value: 1, amount: 0, color: COLORS.empty }],
      totalCount:
        paymentSummary.paid_count +
        paymentSummary.due_soon_count +
        paymentSummary.overdue_count,
    };
  }, [paymentSummary]);

  const paidPercent =
    paymentPieData.totalCount > 0
      ? Math.round((paymentSummary.paid_count / paymentPieData.totalCount) * 100)
      : 0;

  // Active vs Disabled Users Circle Graph Data
  const activeDisabledData = useMemo(() => {
    const activeVal =
      userScope === "staff"
        ? userStats.active_staff_users
        : userStats.active_tenants;
    const disabledVal =
      userScope === "staff"
        ? userStats.disabled_staff_users
        : userStats.disabled_tenants;
    const total = activeVal + disabledVal;
    const raw = [
      { name: "Active Users", value: activeVal, color: COLORS.active },
      { name: "Disabled Users", value: disabledVal, color: COLORS.disabled },
    ];
    const nonZero = raw.filter((i) => i.value > 0);
    return {
      activeVal,
      disabledVal,
      total,
      activePct: total > 0 ? Math.round((activeVal / total) * 100) : 0,
      disabledPct: total > 0 ? Math.round((disabledVal / total) * 100) : 0,
      chart:
        nonZero.length > 0
          ? nonZero
          : [{ name: "No Users", value: 1, color: COLORS.empty }],
    };
  }, [userScope, userStats]);

  if (loading && !stats) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[420px]">
        <ChefLoader variant="inline" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-100">
            Platform Overview
          </h1>
          <p className="text-xs sm:text-sm text-slate-400">
            Revenue, renewals, and restaurant accounts at a glance.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {/* Payment Due Popup Trigger */}
          <button
            type="button"
            onClick={() => openDuePopup(paymentSummary.total_due_count > 0 ? "overdue" : "all")}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border transition-all shadow-sm ${paymentSummary.total_due_count > 0
              ? "bg-rose-500/15 border-rose-500/40 text-rose-400 hover:bg-rose-500/25"
              : "bg-emerald-500/10 border-emerald-500/30 text-emerald-400 hover:bg-emerald-500/20"
              }`}
          >
            <AlertTriangle className="w-3.5 h-3.5" />
            <span>Payment Due</span>
            <span
              className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${paymentSummary.total_due_count > 0
                ? "bg-rose-500 text-white"
                : "bg-emerald-500/20 text-emerald-400"
                }`}
            >
              {paymentSummary.total_due_count}
            </span>
          </button>

          <button
            type="button"
            onClick={() => loadStats()}
            disabled={loading || chartLoading}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium bg-slate-900 border border-slate-700/60 text-slate-300 hover:bg-slate-800 hover:border-indigo-500/40 shadow-sm transition-all cursor-pointer"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${loading || chartLoading ? "animate-spin" : ""}`}
            />
            Refresh
          </button>

          <Link
            to={ROUTES.SUPERADMIN_NEW_TENANT}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-indigo-600 text-white hover:bg-indigo-500 shadow-md shadow-indigo-600/30 transition-all"
          >
            <PlusCircle className="w-4 h-4" />
            Onboard New Restaurant
          </Link>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-400 text-sm">
          {error}
        </div>
      )}

      {/* ─── KPI Cards Grid ───────────────────────────────────────────────── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* KPI 1: Total Restaurants */}
        <div className="p-5 rounded-2xl bg-slate-900 border border-slate-700/60 shadow-sm hover:shadow-md hover:border-indigo-500/40 hover:-translate-y-0.5 transition-all duration-200">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Total Restaurants
            </span>
            <div className="w-8 h-8 rounded-lg bg-indigo-500/15 flex items-center justify-center text-indigo-400">
              <Store className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-3xl font-extrabold text-slate-100">
              {stats?.total_tenants ?? 0}
            </span>
            <span className="text-xs font-semibold text-emerald-400">
              {stats?.active_tenants ?? 0} Active
            </span>
            {(stats?.suspended_tenants ?? 0) > 0 && (
              <span className="text-xs font-semibold text-rose-400">
                • {stats?.suspended_tenants} Disabled
              </span>
            )}
          </div>
          <div className="mt-2.5 text-xs text-slate-400">
            {stats?.total_tables ?? 0} Tables • {stats?.total_sessions ?? 0} Dining Sessions
          </div>
        </div>

        {/* KPI 2: Active Subscription Revenue */}
        <div className="p-5 rounded-2xl bg-slate-900 border border-slate-700/60 shadow-sm hover:shadow-md hover:border-purple-500/40 hover:-translate-y-0.5 transition-all duration-200">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Subscription Revenue
            </span>
            <div className="w-8 h-8 rounded-lg bg-purple-500/15 flex items-center justify-center text-purple-400">
              <CreditCard className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2 flex items-baseline gap-1">
            <span className="text-2xl font-extrabold text-slate-100">
              {formatFullINR(stats?.mrr || 0)}
            </span>
          </div>
          <div className="mt-2.5 text-xs text-slate-400">
            Client POS Volume: {formatFullINR(stats?.platform_total_revenue || 0)}
          </div>
        </div>

        {/* KPI 3: Payment Due (Clickable -> Opens Popup) */}
        <button
          type="button"
          onClick={() => openDuePopup(paymentSummary.overdue_count > 0 ? "overdue" : "all")}
          className="p-5 rounded-2xl bg-slate-900 border border-slate-700/60 hover:border-rose-500/50 hover:shadow-md hover:-translate-y-0.5 shadow-sm text-left transition-all duration-200 group cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 group-hover:text-rose-400 transition-colors">
              Payment Due
            </span>
            <div
              className={`w-8 h-8 rounded-lg flex items-center justify-center ${paymentSummary.total_due_count > 0
                ? "bg-rose-500/15 text-rose-400"
                : "bg-emerald-500/15 text-emerald-400"
                }`}
            >
              {paymentSummary.total_due_count > 0 ? (
                <AlertTriangle className="w-4 h-4" />
              ) : (
                <CheckCircle2 className="w-4 h-4" />
              )}
            </div>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span
              className={`text-2xl font-extrabold ${paymentSummary.total_due_amount > 0
                ? "text-rose-400"
                : "text-emerald-400"
                }`}
            >
              {formatFullINR(paymentSummary.total_due_amount)}
            </span>
          </div>
          <div className="mt-2.5 flex items-center justify-between text-xs text-slate-400">
            <span>
              {paymentSummary.overdue_count} Overdue • {paymentSummary.due_soon_count} Due Soon
            </span>
            <span className="text-indigo-400 font-semibold inline-flex items-center gap-0.5">
              Details <ExternalLink className="w-3 h-3" />
            </span>
          </div>
        </button>

        {/* KPI 4: Active vs Disabled Staff Users */}
        <div className="p-5 rounded-2xl bg-slate-900 border border-slate-700/60 shadow-sm hover:shadow-md hover:border-emerald-500/40 hover:-translate-y-0.5 transition-all duration-200">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Platform Staff Users
            </span>
            <div className="w-8 h-8 rounded-lg bg-emerald-500/15 flex items-center justify-center text-emerald-400">
              <Users className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-3xl font-extrabold text-emerald-400">
              {userStats.active_staff_users}
            </span>
            <span className="text-xs font-medium text-slate-400">
              / {userStats.total_staff_users} Active
            </span>
          </div>
          <div className="mt-2.5 flex items-center gap-2 text-xs">
            <span className="text-emerald-400 font-semibold">
              {userStats.total_staff_users > 0
                ? Math.round(
                  (userStats.active_staff_users / userStats.total_staff_users) * 100
                )
                : 0}
              % Active
            </span>
            <span className="text-slate-500">•</span>
            <span className="text-rose-400 font-semibold">
              {userStats.disabled_staff_users} Disabled
            </span>
          </div>
        </div>
      </div>

      {/* Revenue Chart */}
      <div className="bg-slate-900 rounded-2xl border border-slate-700/60 p-5 shadow-sm space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-700/60">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-indigo-500/15 border border-indigo-500/30 flex items-center justify-center text-indigo-400">
              <TrendingUp className="w-4 h-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-bold text-slate-100">
                  Revenue
                </h2>
                <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-indigo-500/10 text-indigo-400 border border-indigo-500/20">
                  {revenuePeriod === "yearly"
                    ? "Yearly"
                    : selectedYear === "all"
                      ? "All Years"
                      : selectedYear}
                </span>
              </div>
              <p className="text-xs text-slate-400">
                {revenuePeriod === "monthly"
                  ? "Monthly subscription and order revenue"
                  : "Year-over-year revenue performance"}
              </p>
            </div>
          </div>

          {/* Filter Controls */}
          <div className="flex flex-wrap items-center gap-2">
            {/* Period Dropdown */}
            <div className="inline-flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-slate-400 hidden sm:block" />
              <select
                aria-label="Revenue Period"
                value={revenuePeriod}
                onChange={(e) => handlePeriodChange(e.target.value as RevenuePeriod)}
                className="py-1.5 px-3 text-xs font-semibold bg-slate-800 border border-slate-700 text-slate-100 rounded-xl focus:outline-none focus:border-indigo-500 cursor-pointer"
              >
                <option value="monthly">Monthly</option>
                <option value="yearly">Yearly</option>
              </select>
            </div>

            {/* Dynamic Year Selector (All Years + dynamic years) */}
            {revenuePeriod === "monthly" && (
              <select
                aria-label="Select Year"
                value={String(selectedYear)}
                onChange={(e) => handleYearChange(e.target.value)}
                className="py-1.5 px-3 text-xs font-semibold bg-slate-800 border border-slate-700 text-slate-100 rounded-xl focus:outline-none focus:border-indigo-500 cursor-pointer"
              >
                <option value="all">All Years</option>
                {availableYears.map((yr) => (
                  <option key={yr} value={String(yr)}>
                    {yr}
                  </option>
                ))}
              </select>
            )}

            {/* Revenue Source Selector */}
            <select
              aria-label="Revenue Source"
              value={revenueMetric}
              onChange={(e) => setRevenueMetric(e.target.value as RevenueMetric)}
              className="py-1.5 px-3 text-xs font-semibold bg-slate-800 border border-slate-700 text-slate-100 rounded-xl focus:outline-none focus:border-indigo-500 cursor-pointer"
            >
              <option value="subscription_revenue">Subscriptions</option>
              <option value="total_revenue">All Revenue</option>
              <option value="order_revenue">POS Orders</option>
            </select>

            {/* Bar / Area Toggle */}
            <div className="inline-flex rounded-xl bg-slate-800 border border-slate-700 p-0.5">
              <button
                type="button"
                onClick={() => setChartType("bar")}
                title="Bar Chart"
                className={`p-1.5 rounded-lg transition-colors ${chartType === "bar"
                  ? "bg-indigo-600 text-white shadow-sm"
                  : "text-slate-400 hover:text-slate-200"
                  }`}
              >
                <BarChart3 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setChartType("area")}
                title="Area Chart"
                className={`p-1.5 rounded-lg transition-colors ${chartType === "area"
                  ? "bg-indigo-600 text-white shadow-sm"
                  : "text-slate-400 hover:text-slate-200"
                  }`}
              >
                <Activity className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>

        {/* Summary Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="px-4 py-3 rounded-xl bg-slate-800/40 border border-slate-700/50 flex items-center justify-between">
            <span className="text-xs text-slate-400 font-medium">
              {revenuePeriod === "yearly"
                ? "Total Revenue"
                : selectedYear === "all"
                  ? "All Years Total"
                  : `Total (${selectedYear})`}
            </span>
            <span className="text-sm font-extrabold text-indigo-400">
              {formatFullINR(revenueMeta.total)}
            </span>
          </div>
          <div className="px-4 py-3 rounded-xl bg-slate-800/40 border border-slate-700/50 flex items-center justify-between">
            <span className="text-xs text-slate-400 font-medium">
              Top {revenuePeriod === "monthly" ? "Month" : "Year"}
            </span>
            <span className="text-sm font-extrabold text-emerald-400">
              {revenueMeta.peak.value > 0
                ? `${revenueMeta.peak.label} (${formatCompactINR(revenueMeta.peak.value)})`
                : "N/A"}
            </span>
          </div>
          <div className="px-4 py-3 rounded-xl bg-slate-800/40 border border-slate-700/50 flex items-center justify-between">
            <span className="text-xs text-slate-400 font-medium">
              {revenuePeriod === "monthly" ? "Monthly Avg" : "Yearly Avg"}
            </span>
            <span className="text-sm font-extrabold text-slate-100">
              {formatFullINR(Math.round(revenueMeta.avg))}
            </span>
          </div>
        </div>

        {/* Main Recharts Revenue Chart */}
        <div className="relative h-[290px] w-full">
          {chartLoading && (
            <div className="absolute inset-0 z-10 flex items-center justify-center bg-slate-900/60 backdrop-blur-[1px] rounded-xl">
              <ChefLoader variant="inline" className="!min-h-0 py-2 [&>svg]:w-44" />
            </div>
          )}
          <ResponsiveContainer width="100%" height="100%">
            {chartType === "bar" ? (
              <BarChart
                data={revenueSeries}
                margin={{ top: 10, right: 16, left: 4, bottom: 4 }}
              >
                <defs>
                  <linearGradient id="revBarGradient" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#6366f1" stopOpacity={1} />
                    <stop offset="100%" stopColor="#8b5cf6" stopOpacity={0.75} />
                  </linearGradient>
                </defs>
                <CartesianGrid
                  strokeDasharray="3 3"
                  stroke="#64748b"
                  strokeOpacity={0.2}
                  vertical={false}
                />
                <XAxis
                  dataKey="label"
                  tick={{ fill: "#94a3b8", fontSize: 11, fontWeight: 500 }}
                  axisLine={{ stroke: "#64748b", strokeOpacity: 0.3 }}
                  tickLine={false}
                />
                <YAxis
                  tickFormatter={formatCompactINR}
                  tick={{ fill: "#94a3b8", fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  width={62}
                />
                <Tooltip
                  cursor={{ fill: "rgba(99, 102, 241, 0.08)" }}
                  content={({ active, payload, label }) => {
                    if (!active || !payload || payload.length === 0) return null;
                    const row = payload[0].payload as {
                      subscription_revenue: number;
                      order_revenue: number;
                      total_revenue: number;
                      new_tenants: number;
                    };
                    return (
                      <div className="rounded-xl bg-slate-900 border border-slate-700 px-3.5 py-2.5 shadow-xl text-xs space-y-1">
                        <div className="font-bold text-slate-100 border-b border-slate-700/60 pb-1">
                          {label}
                          {revenuePeriod === "monthly"
                            ? selectedYear === "all"
                              ? " (All Years)"
                              : ` ${selectedYear}`
                            : ""}
                        </div>
                        <div className="flex items-center justify-between gap-4">
                          <span className="text-slate-400">Subscriptions:</span>
                          <span className="font-bold text-indigo-400">
                            {formatFullINR(row.subscription_revenue)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-4">
                          <span className="text-slate-400">Client Orders:</span>
                          <span className="font-bold text-emerald-400">
                            {formatFullINR(row.order_revenue)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-4 pt-1 border-t border-slate-700/50">
                          <span className="text-slate-400">New Clients:</span>
                          <span className="font-semibold text-slate-100">
                            {row.new_tenants}
                          </span>
                        </div>
                      </div>
                    );
                  }}
                />
                <Bar
                  dataKey={revenueMetric}
                  fill="url(#revBarGradient)"
                  radius={[8, 8, 0, 0]}
                  maxBarSize={44}
                />
              </BarChart>
            ) : (
              <AreaChart
                data={revenueSeries}
                margin={{ top: 10, right: 16, left: 4, bottom: 4 }}
              >
                <defs>
                  <linearGradient id="revAreaGradient" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#6366f1" stopOpacity={0.45} />
                    <stop offset="95%" stopColor="#6366f1" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid
                  strokeDasharray="3 3"
                  stroke="#64748b"
                  strokeOpacity={0.2}
                  vertical={false}
                />
                <XAxis
                  dataKey="label"
                  tick={{ fill: "#94a3b8", fontSize: 11, fontWeight: 500 }}
                  axisLine={{ stroke: "#64748b", strokeOpacity: 0.3 }}
                  tickLine={false}
                />
                <YAxis
                  tickFormatter={formatCompactINR}
                  tick={{ fill: "#94a3b8", fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  width={62}
                />
                <Tooltip
                  content={({ active, payload, label }) => {
                    if (!active || !payload || payload.length === 0) return null;
                    const row = payload[0].payload as {
                      subscription_revenue: number;
                      order_revenue: number;
                      total_revenue: number;
                      new_tenants: number;
                    };
                    return (
                      <div className="rounded-xl bg-slate-900 border border-slate-700 px-3.5 py-2.5 shadow-xl text-xs space-y-1">
                        <div className="font-bold text-slate-100 border-b border-slate-700/60 pb-1">
                          {label}
                          {revenuePeriod === "monthly"
                            ? selectedYear === "all"
                              ? " (All Years)"
                              : ` ${selectedYear}`
                            : ""}
                        </div>
                        <div className="flex items-center justify-between gap-4">
                          <span className="text-slate-400">Subscriptions:</span>
                          <span className="font-bold text-indigo-400">
                            {formatFullINR(row.subscription_revenue)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-4">
                          <span className="text-slate-400">Client Orders:</span>
                          <span className="font-bold text-emerald-400">
                            {formatFullINR(row.order_revenue)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-4 pt-1 border-t border-slate-700/50">
                          <span className="text-slate-400">New Clients:</span>
                          <span className="font-semibold text-slate-100">
                            {row.new_tenants}
                          </span>
                        </div>
                      </div>
                    );
                  }}
                />
                <Area
                  type="monotone"
                  dataKey={revenueMetric}
                  stroke="#6366f1"
                  strokeWidth={2.5}
                  fill="url(#revAreaGradient)"
                  dot={{ r: 4, fill: "#6366f1", strokeWidth: 2, stroke: "#ffffff" }}
                  activeDot={{ r: 6, fill: "#6366f1" }}
                />
              </AreaChart>
            )}
          </ResponsiveContainer>
        </div>
      </div>

      {/* Circle Graphs Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Circle Graph 1: Payment Status */}
        <div className="bg-slate-900 rounded-2xl border border-slate-700/60 p-5 shadow-sm flex flex-col justify-between">
          <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-700/60">
            <div>
              <h2 className="text-base font-bold text-slate-100">
                Payment Status
              </h2>
              <p className="text-xs text-slate-400">
                Paid, due soon, and overdue client accounts
              </p>
            </div>
            <button
              type="button"
              onClick={() => openDuePopup("all")}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-indigo-500/15 text-indigo-400 hover:bg-indigo-500/25 border border-indigo-500/30 transition-colors shrink-0"
            >
              <span>View All</span>
              <ExternalLink className="w-3 h-3" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center py-4">
            {/* Donut Circle */}
            <div className="relative h-[220px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={paymentPieData.chart}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={58}
                    outerRadius={88}
                    paddingAngle={paymentPieData.chart.length > 1 ? 3 : 0}
                    strokeWidth={0}
                    onClick={(entry) => {
                      const key =
                        (entry as { key?: PaymentDueFilter; payload?: { key?: PaymentDueFilter } })?.key ??
                        (entry as { payload?: { key?: PaymentDueFilter } })?.payload?.key;
                      if (key) openDuePopup(key);
                    }}
                    style={{ cursor: "pointer" }}
                  >
                    {paymentPieData.chart.map((entry, idx) => (
                      <Cell key={`pay-cell-${idx}`} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip
                    content={({ active, payload }) => {
                      if (!active || !payload || payload.length === 0) return null;
                      const item = payload[0].payload as {
                        name: string;
                        value: number;
                        amount: number;
                        color: string;
                      };
                      return (
                        <div className="rounded-xl bg-slate-900 border border-slate-700 px-3 py-2 shadow-xl text-xs">
                          <div className="flex items-center gap-1.5 font-bold text-slate-100">
                            <span
                              className="w-2.5 h-2.5 rounded-full"
                              style={{ backgroundColor: item.color }}
                            />
                            <span>{item.name}</span>
                          </div>
                          <div className="text-slate-300 mt-1">
                            Clients: <strong>{item.value}</strong>
                          </div>
                          <div className="text-slate-300">
                            Amount: <strong>{formatFullINR(item.amount)}</strong>
                          </div>
                        </div>
                      );
                    }}
                  />
                </PieChart>
              </ResponsiveContainer>

              {/* Center Overlay */}
              <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                <span className="text-2xl font-extrabold text-slate-100">
                  {paidPercent}%
                </span>
                <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Paid Clients
                </span>
              </div>
            </div>

            {/* Color-Filled Interactive Legend Breakdown */}
            <div className="space-y-2.5">
              {paymentPieData.all.map((seg) => {
                const pct =
                  paymentPieData.totalCount > 0
                    ? Math.round((seg.value / paymentPieData.totalCount) * 100)
                    : 0;
                return (
                  <button
                    key={seg.key}
                    type="button"
                    onClick={() => openDuePopup(seg.key)}
                    className="w-full p-3 rounded-xl bg-slate-800/40 hover:bg-slate-800/80 border border-slate-700/60 transition-all text-left"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="w-3 h-3 rounded-full shrink-0"
                          style={{ backgroundColor: seg.color }}
                        />
                        <span className="text-xs font-semibold text-slate-200 truncate">
                          {seg.name}
                        </span>
                      </div>
                      <span className="text-xs font-extrabold text-slate-100 shrink-0">
                        {seg.value} ({pct}%)
                      </span>
                    </div>
                    <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-400">
                      <span>Amount</span>
                      <span className="font-mono font-semibold text-slate-200">
                        {formatFullINR(seg.amount)}
                      </span>
                    </div>
                    <div className="mt-1.5 w-full h-1.5 rounded-full bg-slate-700/40 overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-500"
                        style={{ width: `${pct}%`, backgroundColor: seg.color }}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Circle Graph 2: Active vs Disabled Users */}
        <div className="bg-slate-900 rounded-2xl border border-slate-700/60 p-5 shadow-sm flex flex-col justify-between">
          <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-slate-700/60">
            <div>
              <h2 className="text-base font-bold text-slate-100">
                User Activity
              </h2>
              <p className="text-xs text-slate-400">
                Active vs disabled accounts
              </p>
            </div>
            {/* Scope Toggle */}
            <div className="inline-flex rounded-xl bg-slate-800 border border-slate-700 p-0.5">
              <button
                type="button"
                onClick={() => setUserScope("tenants")}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors ${userScope === "tenants"
                  ? "bg-indigo-600 text-white shadow-sm"
                  : "text-slate-400 hover:text-slate-200"
                  }`}
              >
                Restaurants ({userStats.total_tenants})
              </button>
              <button
                type="button"
                onClick={() => setUserScope("staff")}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors ${userScope === "staff"
                  ? "bg-indigo-600 text-white shadow-sm"
                  : "text-slate-400 hover:text-slate-200"
                  }`}
              >
                Staff ({userStats.total_staff_users})
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center py-4">
            {/* Active vs Disabled Donut */}
            <div className="relative h-[220px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={activeDisabledData.chart}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={58}
                    outerRadius={88}
                    paddingAngle={activeDisabledData.chart.length > 1 ? 3 : 0}
                    strokeWidth={0}
                  >
                    {activeDisabledData.chart.map((entry, idx) => (
                      <Cell key={`usr-cell-${idx}`} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip
                    content={({ active, payload }) => {
                      if (!active || !payload || payload.length === 0) return null;
                      const item = payload[0].payload as {
                        name: string;
                        value: number;
                        color: string;
                      };
                      return (
                        <div className="rounded-xl bg-slate-900 border border-slate-700 px-3 py-2 shadow-xl text-xs">
                          <div className="flex items-center gap-1.5 font-bold text-slate-100">
                            <span
                              className="w-2.5 h-2.5 rounded-full"
                              style={{ backgroundColor: item.color }}
                            />
                            <span>{item.name}</span>
                          </div>
                          <div className="text-slate-300 mt-1">
                            Count: <strong>{item.value}</strong>
                          </div>
                        </div>
                      );
                    }}
                  />
                </PieChart>
              </ResponsiveContainer>

              {/* Center Overlay */}
              <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                <span className="text-2xl font-extrabold text-emerald-400">
                  {activeDisabledData.activePct}%
                </span>
                <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Active ({activeDisabledData.activeVal}/{activeDisabledData.total})
                </span>
              </div>
            </div>

            {/* Active / Disabled Summary + Role Bars */}
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-2.5">
                <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-400">
                    <span className="w-2 h-2 rounded-full bg-emerald-400" />
                    Active
                  </div>
                  <div className="mt-1 text-xl font-extrabold text-slate-100">
                    {activeDisabledData.activeVal}
                  </div>
                  <div className="text-[10px] text-slate-400">
                    {activeDisabledData.activePct}% of total
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold text-rose-400">
                    <span className="w-2 h-2 rounded-full bg-rose-400" />
                    Disabled
                  </div>
                  <div className="mt-1 text-xl font-extrabold text-slate-100">
                    {activeDisabledData.disabledVal}
                  </div>
                  <div className="text-[10px] text-slate-400">
                    {activeDisabledData.disabledPct}% of total
                  </div>
                </div>
              </div>

              {/* Role-wise Mini Stacked Bars */}
              {userScope === "staff" && userStats.role_breakdown.length > 0 && (
                <div className="space-y-2 pt-1">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    By Staff Role
                  </div>
                  {userStats.role_breakdown.slice(0, 4).map((rb) => {
                    const activeW =
                      rb.total_count > 0
                        ? Math.round((rb.active_count / rb.total_count) * 100)
                        : 0;
                    const disabledW = 100 - activeW;
                    return (
                      <div key={rb.role} className="space-y-1">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="font-medium text-slate-300">{rb.role}</span>
                          <span className="text-slate-400">
                            <span className="text-emerald-400 font-semibold">
                              {rb.active_count}
                            </span>
                            {rb.disabled_count > 0 && (
                              <>
                                {" / "}
                                <span className="text-rose-400 font-semibold">
                                  {rb.disabled_count} off
                                </span>
                              </>
                            )}
                          </span>
                        </div>
                        <div className="w-full h-1.5 rounded-full bg-slate-700/40 overflow-hidden flex">
                          <div
                            className="h-full bg-emerald-500"
                            style={{ width: `${activeW}%` }}
                          />
                          {disabledW > 0 && (
                            <div
                              className="h-full bg-rose-500"
                              style={{ width: `${disabledW}%` }}
                            />
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              <Link
                to={ROUTES.SUPERADMIN_TENANTS}
                className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-400 hover:underline pt-1"
              >
                Manage Users &amp; Access <ArrowUpRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Row: Payment Due & Recent Restaurants */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left Col: Payment Due & Renewals */}
        <div className="bg-slate-900 rounded-2xl border border-slate-700/60 p-5 shadow-sm flex flex-col justify-between space-y-4">
          <div>
            <div className="flex items-center justify-between pb-3 border-b border-slate-700/60">
              <div>
                <h2 className="text-base font-bold text-slate-100 flex items-center gap-2">
                  <span>Payment Due</span>
                  {paymentSummary.total_due_count > 0 && (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-500/15 text-rose-400 border border-rose-500/30">
                      {paymentSummary.total_due_count} Due
                    </span>
                  )}
                </h2>
                <p className="text-xs text-slate-400">
                  Pending payments and upcoming renewals
                </p>
              </div>
              <button
                type="button"
                onClick={() => openDuePopup("all")}
                className="text-xs font-semibold text-indigo-400 hover:underline inline-flex items-center gap-1"
              >
                View All <ExternalLink className="w-3 h-3" />
              </button>
            </div>

            {/* Due Summary Banner */}
            <div
              className={`mt-3 p-3 rounded-xl border flex items-center justify-between ${paymentSummary.total_due_count > 0
                ? "bg-rose-500/10 border-rose-500/30"
                : "bg-emerald-500/10 border-emerald-500/30"
                }`}
            >
              <div className="flex items-center gap-2">
                {paymentSummary.total_due_count > 0 ? (
                  <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                ) : (
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                )}
                <div className="text-xs">
                  <div className="font-bold text-slate-100">
                    {paymentSummary.total_due_count > 0
                      ? `${formatFullINR(paymentSummary.total_due_amount)} Due`
                      : "All Payments Up-to-Date"}
                  </div>
                  <div className="text-[11px] text-slate-400">
                    {paymentSummary.overdue_count} overdue • {paymentSummary.due_soon_count} due in 30d
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => openDuePopup("all")}
                className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-indigo-600 hover:bg-indigo-500 text-white transition-colors"
              >
                Manage
              </button>
            </div>

            {/* Top 4 Due / Nearest Renewal Items */}
            <div className="mt-3 space-y-2">
              {dueTenants.slice(0, 4).map((t) => {
                const isOverdue = t.payment_status === "overdue";
                const isDueSoon = t.payment_status === "due_soon";
                return (
                  <div
                    key={t.id}
                    onClick={() => openDuePopup(t.payment_status)}
                    className="p-2.5 rounded-xl bg-slate-800/40 hover:bg-slate-800/80 border border-slate-700/60 cursor-pointer transition-colors flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-xs text-slate-100 truncate">
                        {t.name}
                      </div>
                      <div className="text-[11px] text-slate-400 flex items-center gap-1.5">
                        <span>{t.owner_phone}</span>
                        <span>•</span>
                        <span className="font-mono">{t.subscription_end_date}</span>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-xs font-bold text-slate-100">
                        {formatFullINR(t.subscription_price)}
                      </div>
                      <span
                        className={`inline-flex items-center gap-0.5 text-[10px] font-semibold ${isOverdue
                          ? "text-rose-400"
                          : isDueSoon
                            ? "text-amber-400"
                            : "text-emerald-400"
                          }`}
                      >
                        <Clock className="w-2.5 h-2.5" />
                        {isOverdue
                          ? t.days_remaining < 0
                            ? `${Math.abs(t.days_remaining)}d overdue`
                            : "Suspended"
                          : `${t.days_remaining}d left`}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <button
            type="button"
            onClick={() => openDuePopup("all")}
            className="w-full py-2.5 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 font-semibold text-xs text-white transition-all shadow-md shadow-indigo-600/25"
          >
            Manage Payments
          </button>
        </div>

        {/* Right 2 Cols: Recent Restaurants */}
        <div className="lg:col-span-2 bg-slate-900 rounded-2xl border border-slate-700/60 p-5 shadow-sm">
          <div className="flex items-center justify-between pb-4 border-b border-slate-700/60">
            <div>
              <h2 className="text-base font-bold text-slate-100">
                Recent Restaurants
              </h2>
              <p className="text-xs text-slate-400">
                Latest onboarded clients
              </p>
            </div>
            <Link
              to={ROUTES.SUPERADMIN_TENANTS}
              className="text-xs font-semibold text-indigo-400 hover:underline flex items-center gap-1"
            >
              View All <ArrowUpRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="text-slate-400 uppercase tracking-wider border-b border-slate-700/60 whitespace-nowrap">
                  <th className="py-2.5 px-2 font-semibold">Restaurant</th>
                  <th className="py-2.5 px-2 font-semibold">Owner Contact</th>
                  <th className="py-2.5 px-2 font-semibold">License Fee</th>
                  <th className="py-2.5 px-2 font-semibold">Status</th>
                  <th className="py-2.5 px-2 font-semibold text-right">Quick Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-700/40">
                {(stats?.recent_tenants || []).map((t) => {
                  const isActive = t.status === "active";
                  const isActing =
                    actionLoading === t.id || actionLoading === `imp-${t.id}`;
                  return (
                    <tr
                      key={t.id}
                      className="hover:bg-slate-700/20 transition-colors whitespace-nowrap"
                    >
                      <td className="py-3 px-2 font-medium text-slate-100">
                        <div className="font-semibold">{t.name}</div>
                        <span className="block text-[11px] text-slate-400 font-mono">
                          /{t.slug}
                        </span>
                      </td>
                      <td className="py-3 px-2 text-slate-300">
                        <div>{t.owner_name}</div>
                        <div className="text-[11px] text-slate-400">
                          {t.owner_phone}
                        </div>
                      </td>
                      <td className="py-3 px-2">
                        <div className="font-semibold text-slate-100">
                          {formatFullINR(t.subscription_price || 0)}
                        </div>
                        <div className="text-[10px] text-slate-400">Full Suite</div>
                      </td>
                      <td className="py-3 px-2">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-semibold border ${isActive
                            ? "bg-emerald-500/15 text-emerald-400 border-emerald-500/30"
                            : "bg-rose-500/15 text-rose-400 border-rose-500/30"
                            }`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${isActive ? "bg-emerald-400" : "bg-rose-400"
                              }`}
                          />
                          {isActive ? "Active" : "Disabled"}
                        </span>
                      </td>
                      <td className="py-3 px-2 text-right">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleImpersonate(t.id)}
                            disabled={isActing}
                            title="1-Click Login as Admin"
                            className="p-1.5 rounded-lg text-indigo-400 hover:bg-indigo-500/15 transition-colors disabled:opacity-50"
                          >
                            <LogIn className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleImpersonateNewTab(t.id)}
                            disabled={isActing}
                            title="Inspect Restaurant in New Tab (keeps SuperAdmin open)"
                            className="p-1.5 rounded-lg text-sky-400 hover:bg-sky-500/15 transition-colors disabled:opacity-50"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              handleToggleStatus(t.id, t.name, t.status)
                            }
                            disabled={isActing}
                            title={isActive ? "Deactivate (Suspend)" : "Activate"}
                            className={`p-1.5 rounded-lg transition-colors disabled:opacity-50 ${isActive
                              ? "text-rose-400 hover:bg-rose-500/15"
                              : "text-emerald-400 hover:bg-emerald-500/15"
                              }`}
                          >
                            <Power className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* ─── Payment Due Popup Modal ──────────────────────────────────────── */}
      <PaymentDueModal
        isOpen={dueModalOpen}
        onClose={() => setDueModalOpen(false)}
        initialFilter={dueModalFilter}
        summary={paymentSummary}
        tenants={dueTenants}
        onUpdated={() => loadStats()}
      />
    </div>
  );
}
