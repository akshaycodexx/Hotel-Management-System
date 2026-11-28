import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { useOutletContext } from "react-router-dom";
import { getSessions } from "../../api/sessionApi";
import { confirmPayment, getPaymentSummary } from "../../api/paymentApi";
import { fetchBillingExportData } from "../../api/reportApi";
import { exportBillingWorkbook } from "../../utils/excelExport";
import type { DiningSession } from "../../types/session";
import type { PaymentFormData } from "../../types/payment";
import type { AccountantLayoutOutletContext } from "../../layouts/AccountantLayout";
import PaymentPanel from "../../components/payment/PaymentPanel";
import PaymentReceipt from "../../components/payment/PaymentReceipt";
import Badge from "../../components/common/Badge";
import ChefLoader from "../../components/ChefLoader";
import Modal from "../../components/common/Modal";
import { dataCache } from "../../utils/dataCache";
import { useNotification } from "../../hooks/useNotification";
import { useSessionPolling } from "../../hooks/usePolling";
import { emitLiveEvent, onLiveEvent } from "../../utils/liveSync";
import {
  formatCurrency,
  formatElapsedTime,
  getMinutesElapsed,
} from "../../utils/formatters";
import {
  Clock,
  CheckCircle2,
  TrendingUp,
  SlidersHorizontal,
  User,
  Receipt,
  ChevronRight,
  Check,
  X,
  RefreshCw,
  FileSpreadsheet,
} from "lucide-react";
import { clsx } from "clsx";

type FilterTab = "pending" | "completed";
type BillingPeriod = "today" | "week" | "month";
type MethodKey = "Cash" | "UPI" | "Card";
type SubFilter = "all" | "awaiting" | "billed" | "active" | "Cash" | "UPI" | "Card";

interface PaymentSummaryData {
  date: string;
  period?: string;
  total_collected: number;
  total_waived: number;
  total_refunded: number;
  by_method: Record<string, { count: number; amount: number }>;
  session_count: number;
}

const METHOD_META: Array<{
  key: MethodKey;
  label: string;
  hex: string;
  dotClass: string;
  badgeClass: string;
}> = [
    {
      key: "Cash",
      label: "Cash",
      hex: "#2563eb",
      dotClass: "bg-[#2563eb]",
      badgeClass: "bg-blue-500/15 text-[#2563eb] dark:text-blue-400",
    },
    {
      key: "UPI",
      label: "UPI",
      hex: "#8b5cf6",
      dotClass: "bg-[#8b5cf6]",
      badgeClass: "bg-violet-500/15 text-violet-600 dark:text-violet-400",
    },
    {
      key: "Card",
      label: "Card",
      hex: "#f59e0b",
      dotClass: "bg-[#f59e0b]",
      badgeClass: "bg-amber-500/15 text-amber-600 dark:text-amber-400",
    },
  ];

function parseUtcDate(raw?: string | null): Date | null {
  if (!raw) return null;
  const utcString =
    raw.endsWith("Z") || raw.includes("+") || raw.includes("-", 10)
      ? raw
      : raw + "Z";
  const d = new Date(utcString);
  return Number.isNaN(d.getTime()) ? null : d;
}

function formatShortTime(raw?: string | null): string {
  const d = parseUtcDate(raw);
  if (!d) return "—";
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function getLocalDateKey(d: Date): string {
  return d.toLocaleDateString("sv-SE");
}

function isWithinPeriod(raw: string | null | undefined, period: BillingPeriod): boolean {
  const paidDate = parseUtcDate(raw);
  if (!paidDate) return false;
  const today = new Date();
  const todayKey = getLocalDateKey(today);
  const paidKey = getLocalDateKey(paidDate);

  if (period === "today") return paidKey === todayKey;

  const days = period === "week" ? 6 : 29;
  const start = new Date(today);
  start.setDate(start.getDate() - days);
  const startKey = getLocalDateKey(start);
  return paidKey >= startKey && paidKey <= todayKey;
}

export default function PaymentPage() {
  const outletCtx = useOutletContext<AccountantLayoutOutletContext | undefined>();
  const globalSearch = outletCtx?.searchQuery ?? "";

  const [sessions, setSessions] = useState<DiningSession[]>(() => dataCache.get("accountant_sessions") || []);
  const [summary, setSummary] = useState<PaymentSummaryData | null>(() => dataCache.get("accountant_summary") || null);
  const [isLoading, setIsLoading] = useState(() => !dataCache.has("accountant_sessions"));
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [period, setPeriod] = useState<BillingPeriod>("today");
  const [filterTab, setFilterTab] = useState<FilterTab>("pending");
  const [subFilter, setSubFilter] = useState<SubFilter>("all");
  const [filterOpen, setFilterOpen] = useState(false);
  const [hoveredMethod, setHoveredMethod] = useState<MethodKey | null>(null);

  const [selectedSession, setSelectedSession] = useState<DiningSession | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isExportingExcel, setIsExportingExcel] = useState(false);
  const [completedSession, setCompletedSession] = useState<DiningSession | null>(null);

  const filterMenuRef = useRef<HTMLDivElement>(null);
  const { notifySuccess, notifyError } = useNotification();

  // Close filter popover on outside click
  useEffect(() => {
    if (!filterOpen) return;
    const handler = (e: MouseEvent) => {
      if (filterMenuRef.current && !filterMenuRef.current.contains(e.target as Node)) {
        setFilterOpen(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [filterOpen]);

  useEffect(() => {
    setSubFilter("all");
    setFilterOpen(false);
  }, [filterTab]);

  // ─── Fetch sessions & summary ────────────────────────────────────────
  const fetchDashboardData = useCallback(
    async (manual = false) => {
      if (manual) setIsRefreshing(true);
      try {
        const todayISO = getLocalDateKey(new Date());
        const yesterdayISO = getLocalDateKey(new Date(Date.now() - 24 * 60 * 60 * 1000));

        const sessionCalls =
          period === "today"
            ? Promise.all([
              getSessions({ business_date: todayISO }),
              getSessions({ business_date: yesterdayISO }),
            ]).then(([tRes, yRes]) => [...tRes.sessions, ...yRes.sessions])
            : Promise.all([
              getSessions({ business_date: todayISO }),
              getSessions({ payment_status: "Completed" }),
              getSessions({ status: "Billed" }),
              getSessions({ status: "Active" }),
            ]).then(([tRes, cRes, bRes, aRes]) => [
              ...tRes.sessions,
              ...cRes.sessions,
              ...bRes.sessions,
              ...aRes.sessions,
            ]);

        const [rawSessions, summaryData] = await Promise.all([
          sessionCalls,
          getPaymentSummary(todayISO, period).catch(() => null),
        ]);

        const uniqueMap = new Map<string, DiningSession>();
        for (const s of rawSessions) {
          if (s?.id) uniqueMap.set(s.id, s);
        }
        const allData = Array.from(uniqueMap.values());

        const relevant = allData.filter((s) => {
          const isPending =
            s.status === "Billed" ||
            s.payment_status === "Partial" ||
            s.payment_status === "Awaiting Confirmation" ||
            (s.status === "Active" && s.payment_status === "Pending");

          const isCompletedInPeriod =
            s.payment_status === "Completed" &&
            isWithinPeriod(s.payment_confirmed_at || s.closed_at || s.opened_at, period);

          return isPending || isCompletedInPeriod;
        });

        setSessions(relevant);
        if (summaryData) setSummary(summaryData);
        dataCache.set("accountant_sessions", relevant);
        if (summaryData) dataCache.set("accountant_summary", summaryData);
      } catch (err) {
        console.warn("Failed to fetch billing desk data:", err);
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [period]
  );

  useEffect(() => {
    fetchDashboardData();
  }, [fetchDashboardData]);

  useSessionPolling(() => fetchDashboardData(false), true);

  useEffect(() => {
    const unsub1 = onLiveEvent("PAYMENT_COMPLETED", () => fetchDashboardData(false));
    const unsub2 = onLiveEvent("TABLES_UPDATED", () => fetchDashboardData(false));
    const unsub3 = onLiveEvent("SESSION_UPDATED", () => fetchDashboardData(false));
    return () => {
      unsub1();
      unsub2();
      unsub3();
    };
  }, [fetchDashboardData]);

  // ─── Derive pending, completed, and filtered lists ──────────────────
  const { pendingSessions, completedSessions, filteredSessions } = useMemo(() => {
    const pending = sessions
      .filter((s) => s.payment_status !== "Completed" && s.status !== "Cancelled")
      .sort((a, b) => {
        const priority = (s: DiningSession) => {
          if (s.payment_status === "Partial" || s.payment_status === "Awaiting Confirmation") return 0;
          if (s.status === "Billed") return 1;
          return 2;
        };
        const diff = priority(a) - priority(b);
        if (diff !== 0) return diff;
        return new Date(b.opened_at).getTime() - new Date(a.opened_at).getTime();
      });

    const completed = sessions
      .filter((s) => s.payment_status === "Completed")
      .sort((a, b) => {
        const aTime = parseUtcDate(a.payment_confirmed_at || a.closed_at)?.getTime() ?? 0;
        const bTime = parseUtcDate(b.payment_confirmed_at || b.closed_at)?.getTime() ?? 0;
        return bTime - aTime;
      });

    const source = filterTab === "pending" ? pending : completed;
    const q = globalSearch.trim().toLowerCase();

    const filtered = source.filter((s) => {
      const matchesSearch =
        !q ||
        (s.session_code || "").toLowerCase().includes(q) ||
        (s.customer_name || "").toLowerCase().includes(q) ||
        (s.table_name || "").toLowerCase().includes(q) ||
        (s.payment_method || "").toLowerCase().includes(q);

      if (!matchesSearch) return false;
      if (subFilter === "all") return true;

      if (filterTab === "pending") {
        if (subFilter === "awaiting") {
          return s.payment_status === "Partial" || s.payment_status === "Awaiting Confirmation";
        }
        if (subFilter === "billed") return s.status === "Billed";
        if (subFilter === "active") return s.status === "Active";
        return true;
      }

      return (s.payment_method || "").toLowerCase() === subFilter.toLowerCase();
    });

    return {
      pendingSessions: pending,
      completedSessions: completed,
      filteredSessions: filtered,
    };
  }, [sessions, globalSearch, filterTab, subFilter]);

  // ─── Computed KPI & Payment Method Breakdown Metrics ────────────────
  const metrics = useMemo(() => {
    const fallbackTotal = completedSessions.reduce(
      (sum, s) => sum + Number(s.grand_total || 0),
      0
    );
    const totalCollected = summary ? Number(summary.total_collected || 0) : fallbackTotal;
    const sessionCount = summary ? Number(summary.session_count || 0) : completedSessions.length;
    const avgBill = sessionCount > 0 ? totalCollected / sessionCount : 0;

    const buckets: Record<MethodKey, { amount: number; count: number; pct: number }> = {
      Cash: { amount: 0, count: 0, pct: 0 },
      UPI: { amount: 0, count: 0, pct: 0 },
      Card: { amount: 0, count: 0, pct: 0 },
    };

    if (summary?.by_method && Object.keys(summary.by_method).length > 0) {
      for (const [key, val] of Object.entries(summary.by_method)) {
        const lower = key.toLowerCase();
        if (lower.includes("upi") || lower.includes("qr")) {
          buckets.UPI.amount += Number(val.amount || 0);
          buckets.UPI.count += Number(val.count || 0);
        } else if (lower.includes("card")) {
          buckets.Card.amount += Number(val.amount || 0);
          buckets.Card.count += Number(val.count || 0);
        } else {
          buckets.Cash.amount += Number(val.amount || 0);
          buckets.Cash.count += Number(val.count || 0);
        }
      }
    } else if (!summary) {
      for (const s of completedSessions) {
        const lower = (s.payment_method || "cash").toLowerCase();
        const amt = Number(s.grand_total || 0);
        if (lower.includes("upi") || lower.includes("qr")) {
          buckets.UPI.amount += amt;
          buckets.UPI.count += 1;
        } else if (lower.includes("card")) {
          buckets.Card.amount += amt;
          buckets.Card.count += 1;
        } else {
          buckets.Cash.amount += amt;
          buckets.Cash.count += 1;
        }
      }
    }

    const methodSum = buckets.Cash.amount + buckets.UPI.amount + buckets.Card.amount;
    let topMethod: MethodKey = "Cash";
    let topShare = 0;

    if (methodSum > 0) {
      for (const k of ["Cash", "UPI", "Card"] as MethodKey[]) {
        buckets[k].pct = Math.round((buckets[k].amount / methodSum) * 100);
      }
      const sorted = (["Cash", "UPI", "Card"] as MethodKey[]).sort(
        (a, b) => buckets[b].amount - buckets[a].amount
      );
      topMethod = sorted[0];
      topShare = buckets[topMethod].pct;
    }

    return {
      totalCollected,
      sessionCount,
      avgBill,
      buckets,
      methodSum,
      topMethod,
      topShare,
      totalWaived: Number(summary?.total_waived || 0),
      totalRefunded: Number(summary?.total_refunded || 0),
    };
  }, [summary, completedSessions]);

  // ─── Actions ────────────────────────────────────────────────────────
  const handleConfirmPayment = useCallback(
    async (data: PaymentFormData) => {
      if (!selectedSession) return;
      setIsProcessing(true);
      try {
        const result = await confirmPayment(selectedSession.id, data);
        notifySuccess(
          "Payment Confirmed",
          `${formatCurrency(selectedSession.grand_total)} received for ${selectedSession.table_name}`
        );
        emitLiveEvent("PAYMENT_COMPLETED", {
          sessionId: selectedSession.id,
          session: result.session,
        });
        emitLiveEvent("SESSION_UPDATED", {
          sessionId: selectedSession.id,
          session: result.session,
        });
        setCompletedSession(result.session);
        setSelectedSession(null);
        fetchDashboardData(false);
      } catch (err: unknown) {
        const e = err as { message?: string };
        notifyError("Payment Failed", e.message || "Could not process payment");
      } finally {
        setIsProcessing(false);
      }
    },
    [selectedSession, notifySuccess, notifyError, fetchDashboardData]
  );

  const periodLabels: Record<BillingPeriod, { title: string; short: string; settled: string }> = {
    today: { title: "Today's revenue", short: "Today", settled: "settled today" },
    week: { title: "This week's revenue", short: "This week", settled: "settled this week" },
    month: { title: "This month's revenue", short: "This month", settled: "settled this month" },
  };

  if (isLoading && sessions.length === 0) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <ChefLoader variant="inline" />
      </div>
    );
  }

  const activeDonutLabel = hoveredMethod
    ? `${metrics.buckets[hoveredMethod].pct}%`
    : metrics.methodSum > 0
      ? `${metrics.topShare}%`
      : "0%";

  const activeDonutSub = hoveredMethod
    ? hoveredMethod
    : metrics.methodSum > 0
      ? metrics.topMethod
      : "No data";

  const handleExportBillingExcel = async () => {
    if (isExportingExcel) return;
    setIsExportingExcel(true);
    try {
      const todayISO = getLocalDateKey(new Date());
      let filters: { date?: string; date_from?: string; date_to?: string } = { date: todayISO };
      let tag = `Today_${todayISO}`;

      if (period === "week") {
        const start = new Date();
        start.setDate(start.getDate() - 6);
        filters = { date_from: getLocalDateKey(start), date_to: todayISO };
        tag = `Week_${getLocalDateKey(start)}_to_${todayISO}`;
      } else if (period === "month") {
        const start = new Date();
        start.setDate(start.getDate() - 29);
        filters = { date_from: getLocalDateKey(start), date_to: todayISO };
        tag = `Month_${getLocalDateKey(start)}_to_${todayISO}`;
      }

      const data = await fetchBillingExportData({ ...filters, source: "ALL" });
      if (!data.bills || data.bills.length === 0) {
        notifyError("No Data", "No billing records found for this period.");
        return;
      }
      await exportBillingWorkbook(data, `Billing_Desk_${tag}`);
      notifySuccess("Excel Downloaded", `Exported ${data.bills.length} bills into structured Excel workbook.`);
    } catch (err: unknown) {
      const e = err as { message?: string };
      notifyError("Export Failed", e.message || "Failed to export Excel");
    } finally {
      setIsExportingExcel(false);
    }
  };

  return (
    <div className="space-y-6 pb-8">
      {/* ─── Page Header + Period Switcher ─── */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-100">Payments</h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Collect payments, settle sessions and track{" "}
            {period === "today" ? "today's" : period === "week" ? "this week's" : "this month's"}{" "}
            billing.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={handleExportBillingExcel}
            disabled={isExportingExcel}
            title="Download structured Excel (.xlsx) report for selected period"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow-xs transition-colors cursor-pointer disabled:opacity-50"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>{isExportingExcel ? "Exporting..." : "Export Excel"}</span>
          </button>

          <button
            type="button"
            onClick={() => fetchDashboardData(true)}
            disabled={isRefreshing}
            title="Refresh billing data"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 border border-slate-700/60 text-xs font-medium text-slate-400 hover:text-slate-100 transition-colors cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={clsx("w-3.5 h-3.5", isRefreshing && "animate-spin")} />
            <span className="hidden sm:inline">Refresh</span>
          </button>

          {/* Today | Week | Month Toggle */}
          <div className="inline-flex items-center p-1 rounded-xl bg-slate-800 border border-slate-700/60 shadow-xs">
            {(["today", "week", "month"] as BillingPeriod[]).map((p) => {
              const active = period === p;
              return (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPeriod(p)}
                  className={clsx(
                    "px-3.5 py-1.5 rounded-lg text-xs font-semibold capitalize transition-all cursor-pointer",
                    active
                      ? "bg-[#0f172a] dark:bg-[#2563eb] text-white shadow-xs"
                      : "text-slate-400 hover:text-slate-100"
                  )}
                >
                  {p}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* ─── 4 KPI Metric Cards Row ─── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {/* Card 1: Hero Gradient Blue Revenue Card */}
        <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#2563eb] via-[#1e56e5] to-[#1d4ed8] p-5 text-white shadow-lg shadow-blue-600/20">
          <div className="pointer-events-none select-none absolute -right-4 -bottom-4 w-24 h-24 rounded-full border-[6px] border-white/15 flex items-center justify-center">
            <span className="text-5xl font-bold text-white/15 leading-none">₹</span>
          </div>

          <p className="text-xs font-medium text-blue-100/90">
            {periodLabels[period].title}
          </p>
          <p className="text-3xl font-extrabold tracking-tight text-white mt-2 tabular-nums">
            {formatCurrency(metrics.totalCollected)}
          </p>
          <p className="text-[11px] text-blue-100/85 mt-2 font-medium">
            from {metrics.sessionCount} {metrics.sessionCount === 1 ? "session" : "sessions"}
            {metrics.methodSum > 0 && (
              <> · {metrics.topShare}% {metrics.topMethod.toLowerCase()}</>
            )}
          </p>
        </div>

        {/* Card 2: Pending Sessions */}
        <div className="rounded-2xl bg-slate-800 border border-slate-700/60 p-5 shadow-xs flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-400">Pending</p>
            <div className="w-8 h-8 rounded-xl bg-amber-500/15 border border-amber-500/20 flex items-center justify-center text-amber-500">
              <Clock className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3">
            <p className="text-3xl font-extrabold tracking-tight text-slate-100 tabular-nums">
              {pendingSessions.length}
            </p>
            <p className="text-[11px] text-slate-500 mt-1">sessions waiting</p>
          </div>
        </div>

        {/* Card 3: Completed Sessions */}
        <div className="rounded-2xl bg-slate-800 border border-slate-700/60 p-5 shadow-xs flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-400">Completed</p>
            <div className="w-8 h-8 rounded-xl bg-emerald-500/15 border border-emerald-500/20 flex items-center justify-center text-emerald-500">
              <CheckCircle2 className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3">
            <p className="text-3xl font-extrabold tracking-tight text-slate-100 tabular-nums">
              {metrics.sessionCount}
            </p>
            <p className="text-[11px] text-slate-500 mt-1">{periodLabels[period].settled}</p>
          </div>
        </div>

        {/* Card 4: Avg Bill */}
        <div className="rounded-2xl bg-slate-800 border border-slate-700/60 p-5 shadow-xs flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-400">Avg. bill</p>
            <div className="w-8 h-8 rounded-xl bg-blue-500/15 border border-blue-500/20 flex items-center justify-center text-blue-500">
              <TrendingUp className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3">
            <p className="text-3xl font-extrabold tracking-tight text-slate-100 tabular-nums">
              {formatCurrency(metrics.avgBill)}
            </p>
            <p className="text-[11px] text-slate-500 mt-1">per session</p>
          </div>
        </div>
      </div>

      {/* ─── 2-Column Main Workspace Grid ─── */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* ─── LEFT COLUMN (2/3): Single Unified Sessions & Completed Card ─── */}
        <div className="xl:col-span-8">
          <div className="rounded-2xl bg-slate-800 border border-slate-700/60 shadow-xs overflow-hidden">
            {/* Card Header: Tabs + Filter */}
            <div className="px-5 pt-3.5 border-b border-slate-700/50 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-5">
                <button
                  type="button"
                  onClick={() => setFilterTab("pending")}
                  className={clsx(
                    "relative pb-3 text-sm font-semibold flex items-center gap-2 transition-colors cursor-pointer",
                    filterTab === "pending"
                      ? "text-[#2563eb] dark:text-blue-400"
                      : "text-slate-500 hover:text-slate-200"
                  )}
                >
                  <span>Pending</span>
                  <span
                    className={clsx(
                      "px-2 py-0.5 rounded-full text-[11px] font-bold tabular-nums",
                      filterTab === "pending"
                        ? "bg-blue-500/15 text-[#2563eb] dark:text-blue-400"
                        : "bg-slate-700/50 text-slate-400"
                    )}
                  >
                    {pendingSessions.length}
                  </span>
                  {filterTab === "pending" && (
                    <span className="absolute bottom-0 left-0 right-0 h-[2px] rounded-full bg-[#2563eb] dark:bg-blue-400" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => setFilterTab("completed")}
                  className={clsx(
                    "relative pb-3 text-sm font-semibold flex items-center gap-2 transition-colors cursor-pointer",
                    filterTab === "completed"
                      ? "text-[#2563eb] dark:text-blue-400"
                      : "text-slate-500 hover:text-slate-200"
                  )}
                >
                  <span>
                    {period === "today"
                      ? "Completed today"
                      : period === "week"
                        ? "Completed this week"
                        : "Completed this month"}
                  </span>
                  <span
                    className={clsx(
                      "px-2 py-0.5 rounded-full text-[11px] font-bold tabular-nums",
                      filterTab === "completed"
                        ? "bg-blue-500/15 text-[#2563eb] dark:text-blue-400"
                        : "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                    )}
                  >
                    {completedSessions.length}
                  </span>
                  {filterTab === "completed" && (
                    <span className="absolute bottom-0 left-0 right-0 h-[2px] rounded-full bg-[#2563eb] dark:bg-blue-400" />
                  )}
                </button>
              </div>

              {/* Filter Popover Button */}
              <div className="relative pb-2.5" ref={filterMenuRef}>
                <button
                  type="button"
                  onClick={() => setFilterOpen((o) => !o)}
                  className={clsx(
                    "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer",
                    subFilter !== "all"
                      ? "bg-blue-500/10 border-blue-500/30 text-[#2563eb] dark:text-blue-400"
                      : "bg-slate-900/40 border-slate-700/60 text-slate-400 hover:text-slate-100 hover:border-slate-600"
                  )}
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  <span>Filter</span>
                  {subFilter !== "all" && (
                    <span className="w-1.5 h-1.5 rounded-full bg-[#2563eb]" />
                  )}
                </button>

                {filterOpen && (
                  <div className="absolute right-0 top-full mt-1.5 w-48 rounded-xl bg-slate-900 border border-slate-700/70 shadow-xl py-1.5 z-30">
                    {(filterTab === "pending"
                      ? [
                        { id: "all" as SubFilter, label: "All pending" },
                        { id: "awaiting" as SubFilter, label: "Customer paid (verify)" },
                        { id: "billed" as SubFilter, label: "Bill requested" },
                        { id: "active" as SubFilter, label: "Active dining" },
                      ]
                      : [
                        { id: "all" as SubFilter, label: "All methods" },
                        { id: "Cash" as SubFilter, label: "Cash only" },
                        { id: "UPI" as SubFilter, label: "UPI only" },
                        { id: "Card" as SubFilter, label: "Card only" },
                      ]
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          setSubFilter(opt.id);
                          setFilterOpen(false);
                        }}
                        className="w-full px-3.5 py-2 text-left text-xs flex items-center justify-between text-slate-300 hover:bg-slate-800 transition-colors cursor-pointer"
                      >
                        <span>{opt.label}</span>
                        {subFilter === opt.id && (
                          <Check className="w-3.5 h-3.5 text-[#2563eb] dark:text-blue-400" />
                        )}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Active Filter Chip */}
            {(subFilter !== "all" || globalSearch.trim()) && (
              <div className="px-5 py-2 bg-slate-900/40 border-b border-slate-700/40 flex items-center justify-between gap-2 text-xs">
                <span className="text-slate-400">
                  Showing {filteredSessions.length} matching{" "}
                  {filteredSessions.length === 1 ? "session" : "sessions"}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setSubFilter("all");
                    outletCtx?.setSearchQuery("");
                  }}
                  className="inline-flex items-center gap-1 text-[#2563eb] dark:text-blue-400 hover:underline font-medium cursor-pointer"
                >
                  <X className="w-3 h-3" />
                  Clear filters
                </button>
              </div>
            )}

            {/* Tab Content Body */}
            {filteredSessions.length === 0 ? (
              <div className="py-16 px-4 flex flex-col items-center justify-center text-center">
                <div className="w-12 h-12 rounded-2xl bg-slate-900/50 border border-slate-700/50 flex items-center justify-center mb-3.5">
                  <CheckCircle2 className="w-5 h-5 text-slate-400" />
                </div>
                <h3 className="text-sm font-bold text-slate-100">
                  {filterTab === "pending"
                    ? "You're all caught up"
                    : "No completed payments yet"}
                </h3>
                <p className="text-xs text-slate-500 mt-1 max-w-xs leading-relaxed">
                  {filterTab === "pending"
                    ? "New sessions will appear here as soon as a table asks for the bill."
                    : "Settled bills will appear here as soon as payments are confirmed."}
                </p>
              </div>
            ) : filterTab === "pending" ? (
              <div className="divide-y divide-slate-700/40">
                {filteredSessions.map((session) => (
                  <PendingSessionRow
                    key={session.id}
                    session={session}
                    onCollect={() => setSelectedSession(session)}
                  />
                ))}
              </div>
            ) : (
              /* Completed Tab: Clean Unified Table (No Duplicate Card!) */
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-700/40 text-[11px] font-semibold text-slate-500 bg-slate-900/30">
                      <th className="py-3 pl-5 pr-3">Session</th>
                      <th className="py-3 px-3">Table</th>
                      <th className="py-3 px-3">Method</th>
                      <th className="py-3 px-3">Time</th>
                      <th className="py-3 px-3">Status</th>
                      <th className="py-3 pl-3 pr-5 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-700/30 text-xs">
                    {filteredSessions.map((s) => (
                      <tr
                        key={s.id}
                        onClick={() => setCompletedSession(s)}
                        className="hover:bg-blue-500/[0.05] transition-colors cursor-pointer group"
                      >
                        <td className="py-3.5 pl-5 pr-3">
                          <p className="font-semibold text-slate-100 group-hover:text-[#2563eb] dark:group-hover:text-blue-400 transition-colors">
                            {s.session_code}
                          </p>
                          <p className="text-[11px] text-slate-500 mt-0.5 truncate max-w-[180px]">
                            {s.customer_name}
                          </p>
                        </td>
                        <td className="py-3.5 px-3 text-slate-300 font-medium whitespace-nowrap">
                          {s.table_name}
                        </td>
                        <td className="py-3.5 px-3 whitespace-nowrap">
                          <MethodPill method={s.payment_method} />
                        </td>
                        <td className="py-3.5 px-3 text-slate-400 whitespace-nowrap tabular-nums">
                          {formatShortTime(s.payment_confirmed_at || s.closed_at)}
                        </td>
                        <td className="py-3.5 px-3 whitespace-nowrap">
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 text-[11px] font-semibold">
                            Paid
                          </span>
                        </td>
                        <td className="py-3.5 pl-3 pr-5 text-right font-bold text-slate-100 tabular-nums whitespace-nowrap">
                          {formatCurrency(s.grand_total)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

        {/* ─── RIGHT COLUMN (1/3): Payment Methods + Recent Activity ─── */}
        <div className="xl:col-span-4 space-y-5">
          {/* Card 1: Payment Methods Donut Chart + Clear Color Legend */}
          <div className="rounded-2xl bg-slate-800 border border-slate-700/60 p-5 shadow-xs">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-slate-100">Payment methods</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {periodLabels[period].short} · from {metrics.sessionCount}{" "}
                  {metrics.sessionCount === 1 ? "session" : "sessions"}
                </p>
              </div>
              <span className="text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-md bg-slate-900/50 border border-slate-700/50 text-slate-400">
                Color key
              </span>
            </div>

            <div className="mt-5 flex items-center gap-5">
              <PaymentDonutChart
                cash={metrics.buckets.Cash.amount}
                upi={metrics.buckets.UPI.amount}
                card={metrics.buckets.Card.amount}
                centerLabel={activeDonutLabel}
                centerSub={activeDonutSub}
                highlighted={hoveredMethod}
              />

              {/* Clear Always-Colored Legend */}
              <div className="flex-1 space-y-2.5 min-w-0">
                {METHOD_META.map((m) => {
                  const bucket = metrics.buckets[m.key];
                  const isHighlighted = hoveredMethod === m.key;
                  return (
                    <div
                      key={m.key}
                      onMouseEnter={() => setHoveredMethod(m.key)}
                      onMouseLeave={() => setHoveredMethod(null)}
                      className={clsx(
                        "flex items-center justify-between gap-2 px-2 py-1.5 -mx-2 rounded-lg text-xs transition-colors cursor-default",
                        isHighlighted && "bg-slate-900/50"
                      )}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0 ring-2 ring-offset-1 ring-offset-transparent"
                          style={{ backgroundColor: m.hex }}
                        />
                        <span className="font-semibold text-slate-200 truncate">
                          {m.label}
                        </span>
                        <span
                          className={clsx(
                            "text-[10px] font-bold px-1.5 py-0.5 rounded-md tabular-nums shrink-0",
                            m.badgeClass
                          )}
                        >
                          {bucket.pct}%
                        </span>
                      </div>
                      <span className="font-semibold tabular-nums text-slate-100 shrink-0">
                        {formatCurrency(bucket.amount)}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Proportional Color Bar Breakdown */}
            <div className="mt-4 pt-3.5 border-t border-slate-700/40 space-y-2">
              <div className="h-2 w-full rounded-full bg-slate-900/60 overflow-hidden flex">
                {metrics.methodSum > 0 ? (
                  METHOD_META.map((m) => {
                    const pct = (metrics.buckets[m.key].amount / metrics.methodSum) * 100;
                    if (pct <= 0) return null;
                    return (
                      <div
                        key={m.key}
                        style={{ width: `${pct}%`, backgroundColor: m.hex }}
                        title={`${m.label}: ${Math.round(pct)}% (${formatCurrency(metrics.buckets[m.key].amount)})`}
                        className="h-full transition-all duration-500"
                      />
                    );
                  })
                ) : (
                  <div className="h-full w-full bg-slate-700/30" />
                )}
              </div>
              <div className="flex items-center justify-between text-[10px] text-slate-500">
                <span className="inline-flex items-center gap-1">
                  <span className="w-2 h-2 rounded-xs bg-[#2563eb]" /> Cash (Blue)
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2 h-2 rounded-xs bg-[#8b5cf6]" /> UPI (Violet)
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2 h-2 rounded-xs bg-[#f59e0b]" /> Card (Amber)
                </span>
              </div>
            </div>

            {(metrics.totalWaived > 0 || metrics.totalRefunded > 0) && (
              <div className="mt-3 pt-3 border-t border-slate-700/40 flex items-center justify-between text-[11px]">
                {metrics.totalWaived > 0 && (
                  <span className="text-purple-400 font-medium">
                    Waived: {formatCurrency(metrics.totalWaived)}
                  </span>
                )}
                {metrics.totalRefunded > 0 && (
                  <span className="text-red-400 font-medium">
                    Refunded: {formatCurrency(metrics.totalRefunded)}
                  </span>
                )}
              </div>
            )}
          </div>

          {/* Card 2: Recent Activity */}
          <div className="rounded-2xl bg-slate-800 border border-slate-700/60 p-5 shadow-xs">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-100">Recent activity</h2>
              {completedSessions.length > 0 && (
                <button
                  type="button"
                  onClick={() => setFilterTab("completed")}
                  className="text-xs font-semibold text-[#2563eb] dark:text-blue-400 hover:underline cursor-pointer"
                >
                  View all
                </button>
              )}
            </div>

            {completedSessions.length === 0 ? (
              <p className="text-xs text-slate-500 mt-4">
                No payment activity recorded yet.
              </p>
            ) : (
              <div className="mt-4 space-y-3.5">
                {completedSessions.slice(0, 5).map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setCompletedSession(s)}
                    className="w-full flex items-start gap-3 text-left group cursor-pointer rounded-xl p-1.5 -m-1.5 hover:bg-blue-500/[0.05] transition-colors"
                  >
                    <div className="w-8 h-8 rounded-full bg-emerald-500/15 flex items-center justify-center shrink-0 mt-0.5">
                      <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-semibold text-slate-100 group-hover:text-[#2563eb] dark:group-hover:text-blue-400 transition-colors truncate">
                        {s.payment_method || "Cash"} payment received
                      </p>
                      <p className="text-[11px] text-slate-500 mt-0.5 truncate tabular-nums">
                        {formatCurrency(s.grand_total)} · {s.session_code} ·{" "}
                        {formatShortTime(s.payment_confirmed_at || s.closed_at)}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ─── Payment Collection Modal ─── */}
      <Modal
        isOpen={!!selectedSession}
        onClose={() => setSelectedSession(null)}
        title={`Collect Payment — ${selectedSession?.table_name || ""}`}
        description={`Session: ${selectedSession?.session_code || ""}`}
        size="lg"
      >
        {selectedSession && (
          <PaymentPanel
            key={selectedSession.id}
            session={selectedSession}
            onConfirmPayment={handleConfirmPayment}
            isProcessing={isProcessing}
          />
        )}
      </Modal>

      {/* ─── Payment Receipt Modal ─── */}
      <Modal
        isOpen={!!completedSession}
        onClose={() => setCompletedSession(null)}
        title="Payment Receipt"
        size="lg"
      >
        {completedSession && <PaymentReceipt session={completedSession} />}
      </Modal>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════
// METHOD COLOR PILL
// ═══════════════════════════════════════════════════════════════════

function MethodPill({ method }: { method?: string | null }) {
  const lower = (method || "cash").toLowerCase();
  const meta =
    lower.includes("upi") || lower.includes("qr")
      ? METHOD_META[1]
      : lower.includes("card")
        ? METHOD_META[2]
        : METHOD_META[0];

  return (
    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-slate-900/50 border border-slate-700/50 text-[11px] font-semibold text-slate-200">
      <span
        className="w-2 h-2 rounded-full shrink-0"
        style={{ backgroundColor: meta.hex }}
      />
      {method || "Cash"}
    </span>
  );
}

// ═══════════════════════════════════════════════════════════════════
// PENDING SESSION ROW
// ═══════════════════════════════════════════════════════════════════

function PendingSessionRow({
  session,
  onCollect,
}: {
  session: DiningSession;
  onCollect: () => void;
}) {
  const isCustomerSubmitted =
    session.payment_status === "Partial" ||
    session.payment_status === "Awaiting Confirmation";

  const customerAppMatch = session.payment_notes?.match(/^\[Customer via ([^\]]+)\]/);
  const customerApp = customerAppMatch?.[1];

  return (
    <div
      onClick={onCollect}
      className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-blue-500/[0.05] transition-colors cursor-pointer group"
    >
      <div className="flex items-center gap-3.5 min-w-0">
        <div
          className={clsx(
            "w-10 h-10 rounded-xl border flex items-center justify-center shrink-0",
            isCustomerSubmitted
              ? "bg-blue-500/15 border-blue-500/25 text-[#2563eb] dark:text-blue-400"
              : "bg-amber-500/15 border-amber-500/25 text-amber-500"
          )}
        >
          <Receipt className="w-4 h-4" />
        </div>

        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <p className="text-sm font-bold text-slate-100 truncate">
              {session.table_name}
            </p>
            <span className="text-[11px] font-mono text-slate-500">
              {session.session_code}
            </span>
            <Badge
              variant={
                isCustomerSubmitted
                  ? "info"
                  : session.status === "Billed"
                    ? "warning"
                    : "default"
              }
              size="xs"
              dot={isCustomerSubmitted}
              dotPulse={isCustomerSubmitted}
            >
              {isCustomerSubmitted ? "Customer Paid" : session.status}
            </Badge>
          </div>

          <div className="flex items-center gap-3 text-[11px] text-slate-500 mt-1 flex-wrap">
            <span className="inline-flex items-center gap-1">
              <User className="w-3 h-3" />
              {session.customer_name}
            </span>
            <span className="inline-flex items-center gap-1">
              <Clock className="w-3 h-3" />
              {formatElapsedTime(getMinutesElapsed(session.opened_at))}
            </span>
            {customerApp && (
              <span className="text-[#2563eb] dark:text-blue-400 font-medium">
                via {customerApp}
              </span>
            )}
          </div>
        </div>
      </div>

      <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
        <p className="text-base font-extrabold tabular-nums text-slate-100">
          {formatCurrency(session.grand_total)}
        </p>

        <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#2563eb] text-white shadow-xs group-hover:bg-[#1d4ed8] transition-all">
          {isCustomerSubmitted ? "Verify" : "Collect"}
          <ChevronRight className="w-3.5 h-3.5" />
        </span>
      </div>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════
// PAYMENT METHODS SVG DONUT CHART
// ═══════════════════════════════════════════════════════════════════

function PaymentDonutChart({
  cash,
  upi,
  card,
  centerLabel,
  centerSub,
  highlighted,
}: {
  cash: number;
  upi: number;
  card: number;
  centerLabel: string;
  centerSub: string;
  highlighted: MethodKey | null;
}) {
  const total = cash + upi + card;
  const size = 100;
  const strokeWidth = 11;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;

  const segments: Array<{ key: MethodKey; value: number; color: string }> = (
    [
      { key: "Cash" as const, value: cash, color: "#2563eb" },
      { key: "UPI" as const, value: upi, color: "#8b5cf6" },
      { key: "Card" as const, value: card, color: "#f59e0b" },
    ] as Array<{ key: MethodKey; value: number; color: string }>
  ).filter((s) => s.value > 0);

  let cumulative = 0;

  return (
    <div className="relative w-[100px] h-[100px] shrink-0 flex items-center justify-center">
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth={strokeWidth}
          className="text-slate-700/35"
        />

        {total > 0 &&
          segments.map((seg) => {
            const pct = seg.value / total;
            const dash = pct * circumference;
            const offset = -cumulative * circumference;
            cumulative += pct;
            const dimmed = highlighted && highlighted !== seg.key;

            return (
              <circle
                key={seg.key}
                cx={size / 2}
                cy={size / 2}
                r={radius}
                fill="none"
                stroke={seg.color}
                strokeWidth={highlighted === seg.key ? strokeWidth + 2 : strokeWidth}
                strokeDasharray={`${dash} ${circumference - dash}`}
                strokeDashoffset={offset}
                strokeLinecap={segments.length === 1 ? "butt" : "round"}
                opacity={dimmed ? 0.3 : 1}
                className="transition-all duration-300"
              />
            );
          })}
      </svg>

      <div className="absolute inset-0 flex flex-col items-center justify-center text-center leading-tight">
        <span className="text-sm font-extrabold text-slate-100 tabular-nums">
          {centerLabel}
        </span>
        <span className="text-[10px] font-medium text-slate-500 mt-0.5">
          {centerSub}
        </span>
      </div>
    </div>
  );
}
