import { useState, useEffect, useMemo, useCallback } from "react";
import {
  TrendingUp,
  Receipt,
  Clock,
  CreditCard,
  Banknote,
  Smartphone,
  PieChart as PieChartIcon,
  BarChart2,
  RefreshCw,
  Wallet,
  AlertCircle,
  Printer,
} from "lucide-react";
import { formatCurrency } from "../../utils/formatters";
import type { PosBootstrapData } from "../../api/posApi";
import { fetchBillingExportData, type BillingExportResponse } from "../../api/reportApi";
import { printPosDayEndReport } from "../../utils/posPrint";
import { clsx } from "clsx";

interface PosReportsViewProps {
  boot: PosBootstrapData;
}

type Period = "today" | "weekly" | "monthly";

function getPeriodDates(period: Period) {
  const end = new Date();
  const start = new Date();

  if (period === "today") {
    // start is today
  } else if (period === "weekly") {
    start.setDate(start.getDate() - 6); // Last 7 days
  } else if (period === "monthly") {
    start.setDate(start.getDate() - 29); // Last 30 days
  }

  const pad = (n: number) => String(n).padStart(2, "0");
  const toYMD = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

  return {
    date_from: toYMD(start),
    date_to: toYMD(end),
  };
}

export default function PosReportsView({ boot }: PosReportsViewProps) {
  const [period, setPeriod] = useState<Period>("today");
  const [reportData, setReportData] = useState<BillingExportResponse | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async (p: Period) => {
    setIsLoading(true);
    setError(null);
    try {
      const dates = getPeriodDates(p);
      const res = await fetchBillingExportData(dates);
      setReportData(res);
    } catch (err: unknown) {
      const e = err as { message?: string };
      setError(e.message || "Failed to load report data");
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData(period);
  }, [period, loadData]);

  // Fallback calculation using boot.live_orders if API returned 0 today
  const liveStats = useMemo(() => {
    const live = boot.live_orders || [];
    const paid = live.filter((o) => o.payment_status === "Completed");
    const totalSales = paid.reduce((sum, o) => sum + (o.grand_total || 0), 0);
    const totalOrders = live.length;
    const avgBill = totalOrders > 0 ? Math.round(totalSales / totalOrders) : 0;
    return { totalSales, totalOrders, avgBill, paidCount: paid.length };
  }, [boot.live_orders]);

  // Actual summary totals
  const totalSales = useMemo(() => {
    if (reportData && reportData.summary.paid_revenue > 0) {
      return reportData.summary.paid_revenue;
    }
    if (reportData && reportData.summary.net_grand_total > 0) {
      return reportData.summary.net_grand_total;
    }
    return period === "today" ? liveStats.totalSales : 0;
  }, [reportData, period, liveStats.totalSales]);

  const totalOrders = useMemo(() => {
    if (reportData && reportData.summary.total_bills > 0) {
      return reportData.summary.total_bills;
    }
    return period === "today" ? liveStats.totalOrders : 0;
  }, [reportData, period, liveStats.totalOrders]);

  const avgBill = useMemo(() => {
    if (reportData && reportData.summary.avg_bill_value > 0) {
      return reportData.summary.avg_bill_value;
    }
    return period === "today" ? liveStats.avgBill : 0;
  }, [reportData, period, liveStats.avgBill]);

  // Chart data points
  const chartPoints = useMemo(() => {
    if (!reportData) return [];

    if (period === "today") {
      // 8 standard business hour slots: 08 AM to 10 PM
      const slots = [
        { label: "08 AM", hours: [8, 9] },
        { label: "10 AM", hours: [10, 11] },
        { label: "12 PM", hours: [12, 13] },
        { label: "02 PM", hours: [14, 15] },
        { label: "04 PM", hours: [16, 17] },
        { label: "06 PM", hours: [18, 19] },
        { label: "08 PM", hours: [20, 21] },
        { label: "10 PM", hours: [22, 23] },
      ];

      const hourlyMap = new Map<number, number>();
      (reportData.hourly_breakdown || []).forEach((hb) => {
        const h = Number(hb.hour);
        if (!isNaN(h)) {
          hourlyMap.set(h, (hourlyMap.get(h) || 0) + (hb.revenue || 0));
        }
      });

      return slots.map((s) => {
        const val = s.hours.reduce((sum, h) => sum + (hourlyMap.get(h) || 0), 0);
        return { label: s.label, value: Math.round(val) };
      });
    }

    if (period === "weekly") {
      // 7 day breakdown
      const daily = reportData.daily_breakdown || [];
      if (daily.length > 0) {
        return daily.slice(-7).map((d) => {
          let dayName = d.date.slice(5);
          try {
            const dt = new Date(d.date + "T00:00:00");
            dayName = dt.toLocaleDateString("en-US", { weekday: "short" });
          } catch {}
          return {
            label: dayName,
            value: Math.round(d.total_revenue || 0),
          };
        });
      }
      return [
        { label: "Mon", value: 0 },
        { label: "Tue", value: 0 },
        { label: "Wed", value: 0 },
        { label: "Thu", value: 0 },
        { label: "Fri", value: 0 },
        { label: "Sat", value: 0 },
        { label: "Sun", value: 0 },
      ];
    }

    // Monthly breakdown (grouped or last days)
    const daily = reportData.daily_breakdown || [];
    if (daily.length > 0) {
      return daily.slice(-10).map((d) => ({
        label: d.date.slice(5),
        value: Math.round(d.total_revenue || 0),
      }));
    }
    return [
      { label: "Week 1", value: 0 },
      { label: "Week 2", value: 0 },
      { label: "Week 3", value: 0 },
      { label: "Week 4", value: 0 },
    ];
  }, [reportData, period]);

  const maxChartVal = useMemo(() => {
    const vals = chartPoints.map((d) => d.value);
    const m = Math.max(0, ...vals);
    return m > 0 ? m : 100;
  }, [chartPoints]);

  // Real Top Products
  const topProducts = useMemo(() => {
    if (reportData && reportData.items_summary && reportData.items_summary.length > 0) {
      const sorted = [...reportData.items_summary].sort((a, b) => b.total_qty - a.total_qty);
      return sorted.slice(0, 6).map((it) => ({
        name: it.item_name,
        category: it.category,
        count: it.total_qty,
        revenue: it.gross_sales,
        percentage: it.share_pct,
      }));
    }

    // Fallback from boot.live_orders / frequently_ordered
    if (boot.frequently_ordered && boot.frequently_ordered.length > 0) {
      const topFreq = boot.frequently_ordered.slice(0, 6);
      const totalSold = topFreq.reduce((sum, i) => sum + (i.total_sold || 0), 0);
      return topFreq.map((it) => ({
        name: it.name,
        category: it.category,
        count: it.total_sold || 0,
        revenue: (it.total_sold || 0) * it.price,
        percentage: totalSold > 0 ? Math.round(((it.total_sold || 0) / totalSold) * 100) : 0,
      }));
    }

    return [];
  }, [reportData, boot.frequently_ordered]);

  // Real Payment Breakdown
  const paymentBreakdown = useMemo(() => {
    if (reportData && reportData.payment_breakdown && reportData.payment_breakdown.length > 0) {
      return reportData.payment_breakdown.map((pm) => {
        const mLower = pm.method.toLowerCase();
        let icon = <Banknote className="w-4 h-4 text-emerald-600" />;
        let color = "bg-emerald-500";
        let lightColor = "bg-emerald-50 text-emerald-700";

        if (mLower.includes("upi") || mLower.includes("qr") || mLower.includes("online")) {
          icon = <Smartphone className="w-4 h-4 text-[#2563EB]" />;
          color = "bg-[#2563EB]";
          lightColor = "bg-blue-50 text-[#2563EB]";
        } else if (mLower.includes("card")) {
          icon = <CreditCard className="w-4 h-4 text-amber-600" />;
          color = "bg-amber-500";
          lightColor = "bg-amber-50 text-amber-700";
        } else if (mLower.includes("split")) {
          icon = <Wallet className="w-4 h-4 text-violet-600" />;
          color = "bg-violet-500";
          lightColor = "bg-violet-50 text-violet-700";
        }

        return {
          name: pm.method,
          bills: pm.bills,
          amount: pm.amount,
          percentage: pm.share_pct,
          icon,
          color,
          lightColor,
        };
      });
    }

    // Fallback from boot.live_orders
    const livePaid = (boot.live_orders || []).filter((o) => o.payment_status === "Completed");
    if (livePaid.length > 0) {
      const methodMap = new Map<string, { count: number; amount: number }>();
      let liveRev = 0;
      livePaid.forEach((o) => {
        const m = o.payment_method || "Cash";
        const amt = o.grand_total || 0;
        liveRev += amt;
        const cur = methodMap.get(m) || { count: 0, amount: 0 };
        methodMap.set(m, { count: cur.count + 1, amount: cur.amount + amt });
      });

      return Array.from(methodMap.entries()).map(([method, data]) => {
        const mLower = method.toLowerCase();
        let icon = <Banknote className="w-4 h-4 text-emerald-600" />;
        let color = "bg-emerald-500";
        let lightColor = "bg-emerald-50 text-emerald-700";

        if (mLower.includes("upi") || mLower.includes("qr")) {
          icon = <Smartphone className="w-4 h-4 text-[#2563EB]" />;
          color = "bg-[#2563EB]";
          lightColor = "bg-blue-50 text-[#2563EB]";
        } else if (mLower.includes("card")) {
          icon = <CreditCard className="w-4 h-4 text-amber-600" />;
          color = "bg-amber-500";
          lightColor = "bg-amber-50 text-amber-700";
        }

        return {
          name: method,
          bills: data.count,
          amount: data.amount,
          percentage: liveRev > 0 ? Math.round((data.amount / liveRev) * 100) : 0,
          icon,
          color,
          lightColor,
        };
      });
    }

    return [];
  }, [reportData, boot.live_orders]);

  const handlePrintShiftReport = () => {
    const cash = paymentBreakdown.find((p) => p.name.toLowerCase().includes("cash"));
    const upi = paymentBreakdown.find((p) => p.name.toLowerCase().includes("upi") || p.name.toLowerCase().includes("qr"));
    const card = paymentBreakdown.find((p) => p.name.toLowerCase().includes("card"));
    const dates = getPeriodDates(period);

    printPosDayEndReport(
      {
        period: period === "today" ? "Daily Shift Close" : period === "weekly" ? "Weekly Summary" : "Monthly Summary",
        date: dates.date_from === dates.date_to ? dates.date_from : `${dates.date_from} to ${dates.date_to}`,
        totalSales,
        totalOrders,
        avgBill,
        cashSales: cash?.amount || 0,
        cashBills: cash?.bills || 0,
        upiSales: upi?.amount || 0,
        upiBills: upi?.bills || 0,
        cardSales: card?.amount || 0,
        cardBills: card?.bills || 0,
        topProducts: topProducts.map((p) => ({ name: p.name, count: p.count, revenue: p.revenue })),
      },
      boot.restaurant
    );
  };

  return (
    <div className="pos-terminal-root space-y-6 animate-in fade-in-50 duration-200" data-pos-root>
      {/* ─── TOP FILTER BAR ─── */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-[#E2E8F0] p-4 rounded-2xl shadow-xs">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-base font-extrabold text-[#172033]">
              Sales & POS Analytics
            </h2>
            {isLoading && (
              <RefreshCw className="w-3.5 h-3.5 text-[#2563EB] animate-spin" />
            )}
          </div>
          <p className="text-xs font-semibold text-[#64748B]">
            Real-time business performance overview from verified sales records
          </p>
        </div>

        {/* Right Controls: Period Selector + Refresh */}
        <div className="flex items-center gap-2">
          <div className="inline-flex items-center p-1 rounded-xl bg-[#F3F6FB] border border-[#E2E8F0]">
            {(
              [
                { id: "today" as Period, label: "Today" },
                { id: "weekly" as Period, label: "This Week" },
                { id: "monthly" as Period, label: "This Month" },
              ] as const
            ).map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setPeriod(p.id)}
                className={clsx(
                  "px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer",
                  period === p.id
                    ? "bg-[#2563EB] text-white shadow-2xs"
                    : "text-[#64748B] hover:text-[#172033]"
                )}
              >
                {p.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => loadData(period)}
            disabled={isLoading}
            className="p-2 rounded-xl border border-[#E2E8F0] hover:bg-[#F3F6FB] text-[#64748B] hover:text-[#172033] transition-colors cursor-pointer"
            title="Refresh analytics data"
          >
            <RefreshCw className={clsx("w-4 h-4", isLoading && "animate-spin text-[#2563EB]")} />
          </button>

          <button
            type="button"
            onClick={handlePrintShiftReport}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 active:scale-95 text-white text-xs font-bold transition-all shadow-xs cursor-pointer"
            title="Print 80mm Shift Summary / Z-Report on thermal printer"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print Z-Report</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-2 p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs font-bold text-amber-800">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* ─── 3 PRIMARY STAT CARDS ─── */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* Total Sales */}
        <div className="bg-white border border-[#E2E8F0] rounded-2xl p-5 shadow-xs">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-bold uppercase tracking-wider text-[#64748B]">
              Total Sales
            </span>
            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#16A34A] bg-emerald-50 px-2 py-0.5 rounded-full">
              <TrendingUp className="w-3 h-3" />
              Verified
            </span>
          </div>
          <div className="text-3xl font-black text-[#172033] tracking-tight tabular-nums">
            {formatCurrency(totalSales)}
          </div>
          <span className="text-[11px] font-medium text-[#64748B] mt-1 block">
            {period === "today"
              ? "Paid revenue collected today"
              : `Total revenue across ${period === "weekly" ? "last 7 days" : "last 30 days"}`}
          </span>
        </div>

        {/* Total Orders */}
        <div className="bg-white border border-[#E2E8F0] rounded-2xl p-5 shadow-xs">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-bold uppercase tracking-wider text-[#64748B]">
              Total Orders
            </span>
            <div className="w-7 h-7 rounded-lg bg-[#EFF6FF] text-[#2563EB] flex items-center justify-center">
              <Receipt className="w-4 h-4" />
            </div>
          </div>
          <div className="text-3xl font-black text-[#172033] tracking-tight tabular-nums">
            {totalOrders}
          </div>
          <span className="text-[11px] font-medium text-[#64748B] mt-1 block">
            {reportData?.summary?.paid_bills !== undefined
              ? `${reportData.summary.paid_bills} Paid · ${reportData.summary.unpaid_bills} Unpaid / Running`
              : "Dine-In, Counter & Parcel combined"}
          </span>
        </div>

        {/* Average Bill Value */}
        <div className="bg-white border border-[#E2E8F0] rounded-2xl p-5 shadow-xs">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-bold uppercase tracking-wider text-[#64748B]">
              Average Bill Value
            </span>
            <div className="w-7 h-7 rounded-lg bg-[#EFF6FF] text-[#2563EB] flex items-center justify-center">
              <Clock className="w-4 h-4" />
            </div>
          </div>
          <div className="text-3xl font-black text-[#172033] tracking-tight tabular-nums">
            {formatCurrency(avgBill)}
          </div>
          <span className="text-[11px] font-medium text-[#64748B] mt-1 block">
            Average spend per order ticket
          </span>
        </div>
      </div>

      {/* ─── SALES OVERVIEW CHART & TIMELINE ─── */}
      <div className="bg-white border border-[#E2E8F0] rounded-2xl p-6 shadow-xs">
        <div className="flex items-center justify-between mb-6 pb-4 border-b border-[#E2E8F0]">
          <div>
            <h3 className="text-sm font-extrabold text-[#172033]">
              Sales Trend Overview
            </h3>
            <p className="text-xs font-semibold text-[#64748B]">
              Revenue distribution across {period === "today" ? "today's business hours" : period}
            </p>
          </div>
          <span className="text-xs font-extrabold text-[#2563EB] bg-[#EFF6FF] px-2.5 py-1 rounded-lg tabular-nums">
            Peak: {formatCurrency(Math.max(...chartPoints.map((d) => d.value), 0))}
          </span>
        </div>

        {/* Visual Bar Chart */}
        {chartPoints.length === 0 ? (
          <div className="h-44 flex items-center justify-center text-xs font-semibold text-[#64748B]">
            No sales data recorded for this period yet.
          </div>
        ) : (
          <div className="h-44 flex items-end justify-between gap-3 pt-6 px-2">
            {chartPoints.map((dp, i) => {
              const heightPct = dp.value > 0
                ? Math.max(12, Math.round((dp.value / maxChartVal) * 100))
                : 4;
              return (
                <div key={i} className="flex-1 flex flex-col items-center gap-2 group h-full justify-end">
                  <span className="text-[10px] font-bold text-[#64748B] opacity-0 group-hover:opacity-100 transition-opacity tabular-nums whitespace-nowrap">
                    {formatCurrency(dp.value)}
                  </span>
                  <div
                    style={{ height: `${heightPct}%` }}
                    className={clsx(
                      "w-full max-w-[48px] rounded-t-xl transition-all border",
                      dp.value > 0
                        ? "bg-[#EFF6FF] group-hover:bg-[#2563EB] border-[#2563EB]/30 group-hover:border-[#2563EB]"
                        : "bg-slate-100 border-slate-200"
                    )}
                  />
                  <span className="text-[10px] font-bold text-[#64748B] group-hover:text-[#172033] whitespace-nowrap">
                    {dp.label}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* ─── 2 COLUMNS: TOP PRODUCTS (LEFT) & PAYMENT DISTRIBUTION (RIGHT) ─── */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Top Products */}
        <div className="bg-white border border-[#E2E8F0] rounded-2xl p-6 shadow-xs">
          <div className="flex items-center justify-between pb-4 border-b border-[#E2E8F0] mb-5">
            <div>
              <h3 className="text-sm font-extrabold text-[#172033]">
                Top Products
              </h3>
              <p className="text-xs font-semibold text-[#64748B]">
                Best selling menu items by volume
              </p>
            </div>
            <BarChart2 className="w-4 h-4 text-[#2563EB]" />
          </div>

          {topProducts.length === 0 ? (
            <div className="py-12 text-center text-xs font-semibold text-[#64748B]">
              No menu items sold yet in this period.
            </div>
          ) : (
            <div className="space-y-4">
              {topProducts.map((p, idx) => (
                <div key={idx} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs font-bold">
                    <span className="text-[#172033] flex items-center gap-2 truncate">
                      <span className="text-[#64748B] text-[10px] w-4">#{idx + 1}</span>
                      <span className="truncate">{p.name}</span>
                    </span>
                    <div className="flex items-center gap-3 shrink-0">
                      <span className="text-[#64748B] text-[11px] font-semibold tabular-nums">
                        {p.count} sold
                      </span>
                      <span className="text-[#2563EB] tabular-nums font-extrabold">
                        {p.percentage}%
                      </span>
                    </div>
                  </div>
                  <div className="w-full bg-[#F3F6FB] h-2 rounded-full overflow-hidden border border-[#E2E8F0]">
                    <div
                      style={{ width: `${Math.min(100, Math.max(5, p.percentage))}%` }}
                      className="bg-[#2563EB] h-full rounded-full transition-all"
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Payment Methods Breakdown */}
        <div className="bg-white border border-[#E2E8F0] rounded-2xl p-6 shadow-xs">
          <div className="flex items-center justify-between pb-4 border-b border-[#E2E8F0] mb-5">
            <div>
              <h3 className="text-sm font-extrabold text-[#172033]">
                Payment Methods
              </h3>
              <p className="text-xs font-semibold text-[#64748B]">
                Cash, UPI and Card distribution
              </p>
            </div>
            <PieChartIcon className="w-4 h-4 text-[#2563EB]" />
          </div>

          {paymentBreakdown.length === 0 ? (
            <div className="py-12 text-center text-xs font-semibold text-[#64748B]">
              No completed payments recorded yet in this period.
            </div>
          ) : (
            <>
              {/* Segmented bar */}
              <div className="w-full h-4 rounded-xl flex overflow-hidden mb-6 border border-[#E2E8F0]">
                {paymentBreakdown.map((pm, i) => (
                  <div
                    key={i}
                    style={{ width: `${pm.percentage}%` }}
                    className={clsx(pm.color, "h-full transition-all")}
                    title={`${pm.name}: ${pm.percentage}% (${formatCurrency(pm.amount)})`}
                  />
                ))}
              </div>

              <div className="space-y-3">
                {paymentBreakdown.map((pm, i) => (
                  <div
                    key={i}
                    className="flex items-center justify-between p-3 rounded-xl bg-[#F3F6FB] border border-[#E2E8F0]"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-lg bg-white border border-[#E2E8F0] flex items-center justify-center shadow-2xs">
                        {pm.icon}
                      </div>
                      <div>
                        <span className="text-xs font-extrabold text-[#172033] block">
                          {pm.name}
                        </span>
                        <span className="text-[10px] font-semibold text-[#64748B] tabular-nums">
                          {formatCurrency(pm.amount)} · {pm.bills} bills
                        </span>
                      </div>
                    </div>

                    <div className="text-right">
                      <span className="text-sm font-black text-[#172033] block tabular-nums">
                        {pm.percentage}%
                      </span>
                      <span className="text-[10px] font-bold text-[#64748B]">
                        of total revenue
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
