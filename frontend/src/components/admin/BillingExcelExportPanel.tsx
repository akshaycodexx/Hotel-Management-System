import { useState, useEffect, useCallback } from "react";
import toast from "react-hot-toast";
import {
  fetchBillingExportData,
  type BillingExportFilters,
  type BillingExportResponse,
} from "../../api/reportApi";
import { exportBillingWorkbook } from "../../utils/excelExport";
import { formatCurrency } from "../../utils/formatters";
import {
  FileSpreadsheet,
  Calendar,
  Clock,
  Search,
  RefreshCw,
  Receipt,
  Banknote,
  Smartphone,
  Percent,
  CheckCircle2,
  X,
} from "lucide-react";
import { clsx } from "clsx";

type PeriodMode = "day" | "range" | "month" | "year" | "all";

const MONTHS = [
  { value: "1", label: "January" },
  { value: "2", label: "February" },
  { value: "3", label: "March" },
  { value: "4", label: "April" },
  { value: "5", label: "May" },
  { value: "6", label: "June" },
  { value: "7", label: "July" },
  { value: "8", label: "August" },
  { value: "9", label: "September" },
  { value: "10", label: "October" },
  { value: "11", label: "November" },
  { value: "12", label: "December" },
];

const SHIFT_PRESETS = [
  { id: "full", label: "Full Day", from: "", to: "" },
  { id: "morning", label: "Morning (06–12)", from: "06:00", to: "11:59" },
  { id: "lunch", label: "Lunch (12–16)", from: "12:00", to: "15:59" },
  { id: "evening", label: "Evening (16–20)", from: "16:00", to: "19:59" },
  { id: "dinner", label: "Dinner (20–24)", from: "20:00", to: "23:59" },
];

function getTodayISO(): string {
  return new Date().toLocaleDateString("sv-SE");
}

function getMonthStartISO(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`;
}

export default function BillingExcelExportPanel() {
  const currentYear = new Date().getFullYear();
  const years = [currentYear, currentYear - 1, currentYear - 2, currentYear - 3];

  const [periodMode, setPeriodMode] = useState<PeriodMode>("day");
  const [exactDate, setExactDate] = useState<string>(getTodayISO());
  const [dateFrom, setDateFrom] = useState<string>(getMonthStartISO());
  const [dateTo, setDateTo] = useState<string>(getTodayISO());
  const [month, setMonth] = useState<string>(String(new Date().getMonth() + 1));
  const [year, setYear] = useState<string>(String(currentYear));

  // Time-wise filter
  const [timeFrom, setTimeFrom] = useState<string>("");
  const [timeTo, setTimeTo] = useState<string>("");

  // Granular filters
  const [source, setSource] = useState<"ALL" | "POS" | "QR">("ALL");
  const [orderType, setOrderType] = useState<string>("");
  const [paymentMethod, setPaymentMethod] = useState<string>("");
  const [paymentStatus, setPaymentStatus] = useState<string>("");
  const [search, setSearch] = useState<string>("");
  const [debouncedSearch, setDebouncedSearch] = useState<string>("");

  const [data, setData] = useState<BillingExportResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [exporting, setExporting] = useState<boolean>(false);

  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedSearch(search.trim()), 300);
    return () => window.clearTimeout(t);
  }, [search]);

  const buildFilters = useCallback((): BillingExportFilters => {
    const f: BillingExportFilters = {
      source,
      order_type: orderType || undefined,
      payment_method: paymentMethod || undefined,
      payment_status: paymentStatus || undefined,
      time_from: timeFrom || undefined,
      time_to: timeTo || undefined,
      search: debouncedSearch || undefined,
    };

    if (periodMode === "day") {
      f.date = exactDate || getTodayISO();
    } else if (periodMode === "range") {
      f.date_from = dateFrom || undefined;
      f.date_to = dateTo || undefined;
    } else if (periodMode === "month") {
      f.month = month;
      f.year = year;
    } else if (periodMode === "year") {
      f.year = year;
    }
    return f;
  }, [
    periodMode,
    exactDate,
    dateFrom,
    dateTo,
    month,
    year,
    timeFrom,
    timeTo,
    source,
    orderType,
    paymentMethod,
    paymentStatus,
    debouncedSearch,
  ]);

  const loadPreview = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchBillingExportData(buildFilters());
      setData(res);
    } catch (err: unknown) {
      const e = err as { message?: string };
      toast.error(e.message || "Failed to load billing export preview");
    } finally {
      setLoading(false);
    }
  }, [buildFilters]);

  useEffect(() => {
    loadPreview();
  }, [loadPreview]);

  const handleDownloadExcel = async () => {
    if (exporting) return;
    setExporting(true);
    try {
      const fresh = await fetchBillingExportData(buildFilters());
      setData(fresh);
      if (!fresh.bills || fresh.bills.length === 0) {
        toast.error("No billing records found for the selected filter.");
        return;
      }

      const tag =
        periodMode === "day"
          ? `Day_${exactDate}`
          : periodMode === "range"
            ? `${dateFrom}_to_${dateTo}`
            : periodMode === "month"
              ? `Month_${year}-${month.padStart(2, "0")}`
              : periodMode === "year"
                ? `Year_${year}`
                : "All_History";
      const timeTag = timeFrom || timeTo ? `_${(timeFrom || "0000").replace(":", "")}-${(timeTo || "2359").replace(":", "")}` : "";

      await exportBillingWorkbook(fresh, `Billing_${tag}${timeTag}`);
      toast.success(`Downloaded Excel (${fresh.bills.length} bills · ${fresh.meta.include_audit ? "5" : "5"} structured sheets)`);
    } catch (err: unknown) {
      const e = err as { message?: string };
      toast.error(e.message || "Excel export failed");
    } finally {
      setExporting(false);
    }
  };

  const resetAll = () => {
    setPeriodMode("day");
    setExactDate(getTodayISO());
    setTimeFrom("");
    setTimeTo("");
    setSource("ALL");
    setOrderType("");
    setPaymentMethod("");
    setPaymentStatus("");
    setSearch("");
  };

  const summary = data?.summary;
  const bills = data?.bills ?? [];
  const cashTotal = data?.payment_breakdown.find((p) => p.method === "Cash")?.amount ?? 0;
  const onlineTotal =
    (data?.payment_breakdown.find((p) => p.method === "UPI")?.amount ?? 0) +
    (data?.payment_breakdown.find((p) => p.method === "Card")?.amount ?? 0);

  return (
    <div className="space-y-4">
      {/* ─── FILTER & DOWNLOAD HEADER CARD ─── */}
      <div className="rounded-2xl bg-slate-800 border border-slate-700/60 p-4 sm:p-5 space-y-4 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-100 flex items-center gap-2">
              <FileSpreadsheet className="w-5 h-5 text-emerald-500" />
              <span>Structured Billing &amp; History Excel Export</span>
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              CA-ready multi-sheet <code>.xlsx</code> workbook (Summary + GST Slabs, Bill Ledger, Item Sales, Day &amp; Hourly Trend, Staff &amp; Audit)
            </p>
          </div>

          <button
            type="button"
            disabled={exporting || loading || bills.length === 0}
            onClick={handleDownloadExcel}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs sm:text-sm font-extrabold shadow-md shadow-emerald-600/20 disabled:opacity-45 cursor-pointer transition-all"
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>
              {exporting
                ? "Building Excel..."
                : `Download Excel (.xlsx)${bills.length > 0 ? ` · ${bills.length} Bills` : ""}`}
            </span>
          </button>
        </div>

        {/* Row 1: Period Mode Selector (Day / Date Range / Month / Year / All) */}
        <div className="flex flex-wrap items-center gap-2.5 pt-1 border-t border-slate-700/50">
          <div className="inline-flex items-center p-1 rounded-xl bg-slate-900/60 border border-slate-700/60">
            {(
              [
                { id: "day" as PeriodMode, label: "Per Day" },
                { id: "range" as PeriodMode, label: "Date Range" },
                { id: "month" as PeriodMode, label: "Per Month" },
                { id: "year" as PeriodMode, label: "Per Year" },
                { id: "all" as PeriodMode, label: "All Time" },
              ]
            ).map((pm) => (
              <button
                key={pm.id}
                type="button"
                onClick={() => setPeriodMode(pm.id)}
                className={clsx(
                  "px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer",
                  periodMode === pm.id
                    ? "bg-[#2563eb] text-white shadow-xs"
                    : "text-slate-400 hover:text-slate-100"
                )}
              >
                {pm.label}
              </button>
            ))}
          </div>

          {/* Dynamic Date Pickers for Active Period Mode */}
          {periodMode === "day" && (
            <div className="inline-flex items-center gap-1.5 px-2.5 h-9 rounded-xl bg-slate-950/70 border border-slate-700/60">
              <Calendar className="w-3.5 h-3.5 text-slate-400" />
              <input
                type="date"
                value={exactDate}
                onChange={(e) => setExactDate(e.target.value)}
                className="bg-transparent text-xs font-semibold text-slate-100 focus:outline-none"
              />
            </div>
          )}

          {periodMode === "range" && (
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center gap-1.5 px-2.5 h-9 rounded-xl bg-slate-950/70 border border-slate-700/60">
                <span className="text-[11px] text-slate-500">From</span>
                <input
                  type="date"
                  value={dateFrom}
                  onChange={(e) => setDateFrom(e.target.value)}
                  className="bg-transparent text-xs font-semibold text-slate-100 focus:outline-none"
                />
              </div>
              <div className="inline-flex items-center gap-1.5 px-2.5 h-9 rounded-xl bg-slate-950/70 border border-slate-700/60">
                <span className="text-[11px] text-slate-500">To</span>
                <input
                  type="date"
                  value={dateTo}
                  onChange={(e) => setDateTo(e.target.value)}
                  className="bg-transparent text-xs font-semibold text-slate-100 focus:outline-none"
                />
              </div>
            </div>
          )}

          {periodMode === "month" && (
            <div className="flex items-center gap-2">
              <select
                value={month}
                onChange={(e) => setMonth(e.target.value)}
                className="h-9 px-3 rounded-xl bg-slate-950/70 border border-slate-700/60 text-xs font-semibold text-slate-100"
              >
                {MONTHS.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </select>
              <select
                value={year}
                onChange={(e) => setYear(e.target.value)}
                className="h-9 px-3 rounded-xl bg-slate-950/70 border border-slate-700/60 text-xs font-semibold text-slate-100"
              >
                {years.map((y) => (
                  <option key={y} value={String(y)}>
                    {y}
                  </option>
                ))}
              </select>
            </div>
          )}

          {periodMode === "year" && (
            <select
              value={year}
              onChange={(e) => setYear(e.target.value)}
              className="h-9 px-3 rounded-xl bg-slate-950/70 border border-slate-700/60 text-xs font-semibold text-slate-100"
            >
              {years.map((y) => (
                <option key={y} value={String(y)}>
                  Year {y}
                </option>
              ))}
            </select>
          )}
        </div>

        {/* Row 2: Time-Wise Filter (From Time – To Time + Quick Shift Chips) */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-400">
            <Clock className="w-3.5 h-3.5 text-[#2563eb]" />
            <span>Time Filter:</span>
          </div>

          <div className="inline-flex items-center gap-1.5 px-2.5 h-8 rounded-lg bg-slate-950/70 border border-slate-700/60">
            <span className="text-[10px] text-slate-500">From</span>
            <input
              type="time"
              value={timeFrom}
              onChange={(e) => setTimeFrom(e.target.value)}
              className="bg-transparent text-xs font-semibold text-slate-100 focus:outline-none"
            />
          </div>

          <div className="inline-flex items-center gap-1.5 px-2.5 h-8 rounded-lg bg-slate-950/70 border border-slate-700/60">
            <span className="text-[10px] text-slate-500">To</span>
            <input
              type="time"
              value={timeTo}
              onChange={(e) => setTimeTo(e.target.value)}
              className="bg-transparent text-xs font-semibold text-slate-100 focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1">
            {SHIFT_PRESETS.map((sp) => {
              const active = timeFrom === sp.from && timeTo === sp.to;
              return (
                <button
                  key={sp.id}
                  type="button"
                  onClick={() => {
                    setTimeFrom(sp.from);
                    setTimeTo(sp.to);
                  }}
                  className={clsx(
                    "px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer",
                    active
                      ? "bg-blue-500/15 border-[#2563eb] text-[#2563eb] dark:text-blue-400"
                      : "bg-slate-900/40 border-slate-700/60 text-slate-400 hover:text-slate-100"
                  )}
                >
                  {sp.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Row 3: Search + Source + Order Type + Payment Mode + Status */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search bill no, guest, phone, token, table..."
              className="w-full h-9 pl-8 pr-7 rounded-xl bg-slate-950/70 border border-slate-700/60 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-[#2563eb]"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-200 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <select
            value={source}
            onChange={(e) => setSource(e.target.value as "ALL" | "POS" | "QR")}
            className="h-9 px-2.5 rounded-xl bg-slate-950/70 border border-slate-700/60 text-xs text-slate-100"
          >
            <option value="ALL">All Sources (POS + QR)</option>
            <option value="POS">POS Only</option>
            <option value="QR">Customer QR Only</option>
          </select>

          <select
            value={orderType}
            onChange={(e) => setOrderType(e.target.value)}
            className="h-9 px-2.5 rounded-xl bg-slate-950/70 border border-slate-700/60 text-xs text-slate-100"
          >
            <option value="">All Types</option>
            <option value="Counter">Counter</option>
            <option value="Dine-In">Dine-In</option>
            <option value="Takeaway">Parcel (Takeaway)</option>
          </select>

          <select
            value={paymentMethod}
            onChange={(e) => setPaymentMethod(e.target.value)}
            className="h-9 px-2.5 rounded-xl bg-slate-950/70 border border-slate-700/60 text-xs text-slate-100"
          >
            <option value="">All Modes</option>
            <option value="Cash">Cash</option>
            <option value="UPI">UPI</option>
            <option value="Card">Card</option>
          </select>

          <select
            value={paymentStatus}
            onChange={(e) => setPaymentStatus(e.target.value)}
            className="h-9 px-2.5 rounded-xl bg-slate-950/70 border border-slate-700/60 text-xs text-slate-100"
          >
            <option value="">All Status</option>
            <option value="Completed">Paid Only</option>
            <option value="Pending">Unpaid Only</option>
            <option value="Refunded">Refunded</option>
            <option value="Waived">Waived</option>
          </select>

          <button
            type="button"
            onClick={resetAll}
            className="h-9 px-3 rounded-xl bg-slate-900/50 border border-slate-700/60 text-xs font-semibold text-slate-400 hover:text-slate-100 cursor-pointer"
          >
            Reset
          </button>

          <button
            type="button"
            onClick={loadPreview}
            disabled={loading}
            className="h-9 px-3 rounded-xl bg-slate-900/50 border border-slate-700/60 text-xs font-semibold text-slate-300 hover:text-white inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={clsx("w-3.5 h-3.5", loading && "animate-spin")} />
            <span>Sync</span>
          </button>
        </div>
      </div>

      {/* ─── LIVE RECONCILED SUMMARY KPI STRIP ─── */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="rounded-2xl bg-slate-800 border border-slate-700/60 p-3.5">
          <div className="flex items-center justify-between text-[11px] font-semibold text-slate-400">
            <span>Matching Bills</span>
            <Receipt className="w-3.5 h-3.5 text-[#2563eb]" />
          </div>
          <p className="text-xl font-extrabold text-slate-100 mt-1 tabular-nums">
            {summary?.total_bills ?? 0}
          </p>
          <p className="text-[10px] text-slate-500 mt-0.5">
            {summary?.paid_bills ?? 0} paid · {summary?.unpaid_bills ?? 0} unpaid
          </p>
        </div>

        <div className="rounded-2xl bg-slate-800 border border-slate-700/60 p-3.5">
          <div className="flex items-center justify-between text-[11px] font-semibold text-slate-400">
            <span>Paid Revenue</span>
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
          </div>
          <p className="text-xl font-extrabold text-emerald-500 mt-1 tabular-nums">
            {formatCurrency(summary?.paid_revenue ?? 0)}
          </p>
          <p className="text-[10px] text-slate-500 mt-0.5">
            Avg {formatCurrency(summary?.avg_bill_value ?? 0)} / bill
          </p>
        </div>

        <div className="rounded-2xl bg-slate-800 border border-slate-700/60 p-3.5">
          <div className="flex items-center justify-between text-[11px] font-semibold text-slate-400">
            <span>Total GST</span>
            <Percent className="w-3.5 h-3.5 text-amber-500" />
          </div>
          <p className="text-xl font-extrabold text-slate-100 mt-1 tabular-nums">
            {formatCurrency(summary?.total_gst ?? 0)}
          </p>
          <p className="text-[10px] text-slate-500 mt-0.5">
            CGST {formatCurrency(summary?.total_cgst ?? 0)} + SGST {formatCurrency(summary?.total_sgst ?? 0)}
          </p>
        </div>

        <div className="rounded-2xl bg-slate-800 border border-slate-700/60 p-3.5">
          <div className="flex items-center justify-between text-[11px] font-semibold text-slate-400">
            <span>Cash Collected</span>
            <Banknote className="w-3.5 h-3.5 text-blue-500" />
          </div>
          <p className="text-xl font-extrabold text-slate-100 mt-1 tabular-nums">
            {formatCurrency(cashTotal)}
          </p>
        </div>

        <div className="rounded-2xl bg-slate-800 border border-slate-700/60 p-3.5">
          <div className="flex items-center justify-between text-[11px] font-semibold text-slate-400">
            <span>Online (UPI/Card)</span>
            <Smartphone className="w-3.5 h-3.5 text-violet-500" />
          </div>
          <p className="text-xl font-extrabold text-slate-100 mt-1 tabular-nums">
            {formatCurrency(onlineTotal)}
          </p>
        </div>
      </div>

      {/* ─── WORKBOOK SHEETS PREVIEW & BILL LEDGER SAMPLE ─── */}
      <div className="rounded-2xl bg-slate-800 border border-slate-700/60 shadow-xs overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-700/50 flex flex-wrap items-center justify-between gap-2 bg-slate-900/30">
          <p className="text-xs font-bold text-slate-200">
            Live Bill Preview ({bills.length} matching bill{bills.length !== 1 ? "s" : ""})
          </p>
          <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-semibold text-slate-400">
            <span className="px-2 py-0.5 rounded bg-slate-800 border border-slate-700">1. Executive Summary + GST</span>
            <span className="px-2 py-0.5 rounded bg-slate-800 border border-slate-700">2. Bill-Wise Ledger</span>
            <span className="px-2 py-0.5 rounded bg-slate-800 border border-slate-700">3. Item-Wise Sales</span>
            <span className="px-2 py-0.5 rounded bg-slate-800 border border-slate-700">4. Day &amp; Time-Wise</span>
            <span className="px-2 py-0.5 rounded bg-slate-800 border border-slate-700">5. Staff &amp; Audit</span>
          </div>
        </div>

        {loading ? (
          <div className="py-12 text-center text-xs text-slate-400">Loading live SQL Server billing data...</div>
        ) : bills.length === 0 ? (
          <div className="py-12 text-center text-xs text-slate-500">
            No bills match this date / time / filter selection.
          </div>
        ) : (
          <div className="overflow-x-auto max-h-[380px] overflow-y-auto">
            <table className="w-full text-left border-collapse">
              <thead className="sticky top-0 bg-slate-900 z-10">
                <tr className="border-b border-slate-700/60 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  <th className="py-2.5 px-3">Date &amp; Time</th>
                  <th className="py-2.5 px-3">Bill / Token</th>
                  <th className="py-2.5 px-3">Source / Type</th>
                  <th className="py-2.5 px-3">Guest &amp; Table</th>
                  <th className="py-2.5 px-3 text-right">Subtotal</th>
                  <th className="py-2.5 px-3 text-right">GST</th>
                  <th className="py-2.5 px-3 text-right">Total</th>
                  <th className="py-2.5 px-3 text-center">Payment</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-700/35 text-xs">
                {bills.slice(0, 50).map((b) => (
                  <tr key={b.bill_no} className="hover:bg-slate-900/25">
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <span className="font-semibold text-slate-100">{b.date}</span>
                      <span className="block text-[10px] text-slate-500">{b.time} IST</span>
                    </td>
                    <td className="py-2.5 px-3">
                      <span className="font-bold text-slate-100">{b.token !== "—" ? b.token : b.order_type}</span>
                      <span className="block text-[10px] font-mono text-slate-500">{b.bill_no}</span>
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap text-slate-300">
                      <span className="px-1.5 py-0.5 rounded bg-blue-500/15 text-[#2563eb] dark:text-blue-400 text-[10px] font-bold mr-1">
                        {b.source}
                      </span>
                      <span>{b.order_type}</span>
                    </td>
                    <td className="py-2.5 px-3">
                      <span className="font-semibold text-slate-100">{b.customer_name}</span>
                      <span className="block text-[10px] text-slate-500">{b.table}</span>
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums text-slate-300">
                      {formatCurrency(b.subtotal)}
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums text-slate-400">
                      {formatCurrency(b.gst_total)}
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums font-extrabold text-slate-100">
                      {formatCurrency(b.grand_total)}
                    </td>
                    <td className="py-2.5 px-3 text-center whitespace-nowrap">
                      <span
                        className={clsx(
                          "px-2 py-0.5 rounded-full text-[10px] font-bold",
                          b.payment_status === "Paid"
                            ? "bg-emerald-500/15 text-emerald-500"
                            : "bg-amber-500/15 text-amber-500"
                        )}
                      >
                        {b.payment_status} · {b.payment_method}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {bills.length > 50 && (
              <p className="py-2.5 text-center text-[11px] text-slate-400 bg-slate-900/30 border-t border-slate-700/40">
                Showing first 50 of {bills.length} bills — all {bills.length} bills will be included in the downloaded Excel workbook.
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
