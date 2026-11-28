import { useState, useEffect, useCallback } from "react";
import toast from "react-hot-toast";
import {
  fetchPosHistory,
  fetchPosRunningSession,
  type PosHistoryOrder,
  type PosHistoryResponse,
  type PosSessionResponse,
} from "../../api/posApi";
import { fetchBillingExportData } from "../../api/reportApi";
import { exportBillingWorkbook } from "../../utils/excelExport";
import { formatCurrency } from "../../utils/formatters";
import {
  Search,
  Calendar,
  Receipt,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  X,
  ShoppingBag,
  FileSpreadsheet,
  Eye,
  Utensils,
  Zap,
} from "lucide-react";
import { clsx } from "clsx";

interface PosHistoryPanelProps {
  onViewBill: (fullSession: PosSessionResponse) => void;
}

function getLocalTodayISO(): string {
  return new Date().toLocaleDateString("sv-SE");
}

function formatDateTimeWithYear(raw?: string | null): { date: string; time: string } {
  if (!raw) return { date: "—", time: "" };
  const utc =
    raw.endsWith("Z") || raw.includes("+") || raw.includes("-", 10)
      ? raw
      : raw + "Z";
  const d = new Date(utc);
  if (Number.isNaN(d.getTime())) return { date: raw, time: "" };
  return {
    date: d.toLocaleDateString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    }),
    time: d.toLocaleTimeString("en-IN", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    }),
  };
}

export default function PosHistoryPanel({ onViewBill }: PosHistoryPanelProps) {
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [exactDate, setExactDate] = useState<string>(getLocalTodayISO());
  const [paymentMethod, setPaymentMethod] = useState<string>("");
  const [orderType, setOrderType] = useState<string>("");
  const [page, setPage] = useState(1);

  const [data, setData] = useState<PosHistoryResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [openingId, setOpeningId] = useState<string | null>(null);

  // Debounce search
  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(search.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [search]);

  const loadHistory = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchPosHistory({
        page,
        per_page: 20,
        search: debouncedSearch || undefined,
        date: exactDate || undefined,
        payment_method: paymentMethod || undefined,
        order_type: orderType || undefined,
      });
      setData(res);
    } catch (err: unknown) {
      const e = err as { message?: string };
      toast.error(e.message || "Failed to load order history");
    } finally {
      setLoading(false);
    }
  }, [page, debouncedSearch, exactDate, paymentMethod, orderType]);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  const handleExportExcel = async () => {
    if (exporting) return;
    setExporting(true);
    try {
      const exportData = await fetchBillingExportData({
        source: "POS",
        search: debouncedSearch || undefined,
        date: exactDate || undefined,
        payment_method: paymentMethod || undefined,
        order_type: orderType || undefined,
      });

      if (!exportData.bills || exportData.bills.length === 0) {
        toast.error("No billing records found for export.");
        return;
      }

      await exportBillingWorkbook(exportData, `POS_History_${exactDate || "All"}`);
      toast.success(`Exported ${exportData.bills.length} bills to Excel`);
    } catch (err: unknown) {
      const e = err as { message?: string };
      toast.error(e.message || "Excel export failed");
    } finally {
      setExporting(false);
    }
  };

  const handleOpenBill = async (order: PosHistoryOrder) => {
    setOpeningId(order.id);
    try {
      const full = await fetchPosRunningSession(order.id);
      onViewBill(full);
    } catch (err: unknown) {
      const e = err as { message?: string };
      toast.error(e.message || "Could not load bill details");
    } finally {
      setOpeningId(null);
    }
  };

  const orders = data?.orders ?? [];
  const summary = data?.summary ?? {
    total_orders: 0,
    total_revenue: 0,
    cash_total: 0,
    online_total: 0,
  };
  const pagination = data?.pagination ?? { page: 1, per_page: 20, total: 0, total_pages: 1 };

  return (
    <div className="pos-terminal-root space-y-4 animate-in fade-in-50 duration-200" data-pos-root>
      {/* ─── FILTER CONTROLS BAR ─── */}
      <div className="bg-white border border-[#E2E8F0] p-3.5 rounded-2xl shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Search Box */}
          <div className="relative flex-1 min-w-[240px]">
            <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search order no, customer, phone, table..."
              className="w-full pl-9 pr-8 py-2 rounded-xl bg-[#F3F6FB] border border-[#E2E8F0] text-xs text-[#172033] placeholder:text-[#64748B] focus:outline-none focus:border-[#2563EB]"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#64748B] hover:text-[#172033] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Quick Filters */}
          <div className="flex flex-wrap items-center gap-2">
            {/* Date Input */}
            <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#F3F6FB] border border-[#E2E8F0] text-xs">
              <Calendar className="w-3.5 h-3.5 text-[#2563EB]" />
              <input
                type="date"
                value={exactDate}
                onChange={(e) => {
                  setExactDate(e.target.value);
                  setPage(1);
                }}
                className="bg-transparent text-xs font-bold text-[#172033] focus:outline-none cursor-pointer"
              />
              {exactDate && (
                <button
                  type="button"
                  onClick={() => setExactDate("")}
                  title="Show all dates"
                  className="text-[#64748B] hover:text-[#172033]"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>

            {/* Order Type Filter */}
            <select
              value={orderType}
              onChange={(e) => {
                setOrderType(e.target.value);
                setPage(1);
              }}
              className="px-3 py-2 rounded-xl bg-[#F3F6FB] border border-[#E2E8F0] text-xs font-bold text-[#172033] focus:outline-none cursor-pointer"
            >
              <option value="">All Types</option>
              <option value="Counter">Counter</option>
              <option value="Dine-In">Dine-In</option>
              <option value="Takeaway">Parcel</option>
            </select>

            {/* Payment Method Filter */}
            <select
              value={paymentMethod}
              onChange={(e) => {
                setPaymentMethod(e.target.value);
                setPage(1);
              }}
              className="px-3 py-2 rounded-xl bg-[#F3F6FB] border border-[#E2E8F0] text-xs font-bold text-[#172033] focus:outline-none cursor-pointer"
            >
              <option value="">All Payments</option>
              <option value="Cash">Cash</option>
              <option value="UPI">UPI</option>
              <option value="Card">Card</option>
            </select>

            {/* Export Excel Button */}
            <button
              type="button"
              onClick={handleExportExcel}
              disabled={exporting}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-bold text-[#16A34A] hover:bg-emerald-100 transition-colors cursor-pointer shadow-2xs"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>{exporting ? "Exporting..." : "Excel"}</span>
            </button>
          </div>
        </div>

        {/* Summary Stats Row */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-[#E2E8F0]">
          <div className="bg-[#F3F6FB] p-2.5 rounded-xl border border-[#E2E8F0]">
            <span className="text-[10px] font-bold text-[#64748B] uppercase block">
              Total Bills
            </span>
            <span className="text-sm font-black text-[#172033]">
              {summary.total_orders}
            </span>
          </div>
          <div className="bg-[#F3F6FB] p-2.5 rounded-xl border border-[#E2E8F0]">
            <span className="text-[10px] font-bold text-[#64748B] uppercase block">
              Total Revenue
            </span>
            <span className="text-sm font-black text-[#2563EB]">
              {formatCurrency(summary.total_revenue)}
            </span>
          </div>
          <div className="bg-[#F3F6FB] p-2.5 rounded-xl border border-[#E2E8F0]">
            <span className="text-[10px] font-bold text-[#64748B] uppercase block">
              Cash Revenue
            </span>
            <span className="text-sm font-black text-[#16A34A]">
              {formatCurrency(summary.cash_total)}
            </span>
          </div>
          <div className="bg-[#F3F6FB] p-2.5 rounded-xl border border-[#E2E8F0]">
            <span className="text-[10px] font-bold text-[#64748B] uppercase block">
              Online / UPI
            </span>
            <span className="text-sm font-black text-[#2563EB]">
              {formatCurrency(summary.online_total)}
            </span>
          </div>
        </div>
      </div>

      {/* ─── ORDERS TABLE (Mockup Screen 10) ─── */}
      <div className="bg-white border border-[#E2E8F0] rounded-2xl shadow-xs overflow-hidden">
        {loading ? (
          <div className="py-16 text-center text-xs font-semibold text-[#64748B]">
            <RefreshCw className="w-6 h-6 text-[#2563EB] animate-spin mx-auto mb-2" />
            Loading order history...
          </div>
        ) : orders.length === 0 ? (
          <div className="py-16 text-center">
            <Receipt className="w-10 h-10 text-[#64748B] mx-auto mb-2 opacity-50" />
            <h4 className="text-sm font-bold text-[#172033]">No Past Orders Found</h4>
            <p className="text-xs text-[#64748B] mt-1">
              Try adjusting the date, payment filter, or search keywords.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E2E8F0] bg-[#F3F6FB] text-[11px] font-extrabold uppercase tracking-wider text-[#64748B]">
                  <th className="py-3 px-4">Order No.</th>
                  <th className="py-3 px-4">Date & Time</th>
                  <th className="py-3 px-4">Customer</th>
                  <th className="py-3 px-4">Type</th>
                  <th className="py-3 px-4">Table</th>
                  <th className="py-3 px-4 text-right">Total</th>
                  <th className="py-3 px-4 text-center">Payment</th>
                  <th className="py-3 px-4 text-center">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0] text-xs">
                {orders.map((order) => {
                  const dt = formatDateTimeWithYear(order.opened_at || order.closed_at || "");
                  const isOpening = openingId === order.id;

                  return (
                    <tr
                      key={order.id}
                      className="hover:bg-[#F3F6FB] transition-colors group"
                    >
                      {/* Order No */}
                      <td className="py-3.5 px-4 font-black text-[#172033]">
                        {order.token_number || order.session_code || `#${order.id.slice(0, 5)}`}
                      </td>

                      {/* Date & Time */}
                      <td className="py-3.5 px-4 text-[#64748B]">
                        <span className="block font-bold text-[#172033]">{dt.time}</span>
                        <span className="text-[10px]">{dt.date}</span>
                      </td>

                      {/* Customer */}
                      <td className="py-3.5 px-4 font-semibold text-[#172033]">
                        {order.customer_name || "Guest"}
                        {order.customer_phone && (
                          <span className="block text-[10px] text-[#64748B]">
                            {order.customer_phone}
                          </span>
                        )}
                      </td>

                      {/* Type */}
                      <td className="py-3.5 px-4">
                        <span className="inline-flex items-center gap-1 font-bold text-[#172033]">
                          {order.order_type === "Dine-In" ? (
                            <Utensils className="w-3.5 h-3.5 text-[#2563EB]" />
                          ) : order.order_type === "Takeaway" ? (
                            <ShoppingBag className="w-3.5 h-3.5 text-[#2563EB]" />
                          ) : (
                            <Zap className="w-3.5 h-3.5 text-[#2563EB]" />
                          )}
                          <span>{order.order_type === "Takeaway" ? "Parcel" : order.order_type}</span>
                        </span>
                      </td>

                      {/* Table */}
                      <td className="py-3.5 px-4 font-semibold text-[#172033]">
                        {order.table_name || "—"}
                      </td>

                      {/* Total */}
                      <td className="py-3.5 px-4 text-right font-black text-[#172033] tabular-nums">
                        {formatCurrency(order.grand_total)}
                      </td>

                      {/* Payment */}
                      <td className="py-3.5 px-4 text-center">
                        <span
                          className={clsx(
                            "inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold border",
                            order.payment_method === "Cash"
                              ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                              : order.payment_method === "UPI"
                                ? "bg-blue-50 text-[#2563EB] border-blue-200"
                                : "bg-amber-50 text-amber-700 border-amber-200"
                          )}
                        >
                          {order.payment_method || "Paid"}
                        </span>
                      </td>

                      {/* Action: View Details */}
                      <td className="py-3.5 px-4 text-center">
                        <button
                          type="button"
                          onClick={() => handleOpenBill(order)}
                          disabled={isOpening}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#EFF6FF] border border-[#2563EB]/20 text-[#2563EB] hover:bg-[#2563EB] hover:text-white text-xs font-bold transition-all cursor-pointer shadow-2xs"
                        >
                          {isOpening ? (
                            <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Eye className="w-3.5 h-3.5" />
                          )}
                          <span>View</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination Bar */}
        {pagination.total_pages > 1 && (
          <div className="flex items-center justify-between px-4 py-3 border-t border-[#E2E8F0] bg-[#F3F6FB]">
            <span className="text-xs text-[#64748B]">
              Showing page <b className="text-[#172033]">{pagination.page}</b> of{" "}
              <b className="text-[#172033]">{pagination.total_pages}</b> ({pagination.total} orders)
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={pagination.page <= 1}
                className="p-1.5 rounded-lg border border-[#E2E8F0] bg-white text-[#172033] disabled:opacity-40 cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setPage((p) => Math.min(pagination.total_pages, p + 1))}
                disabled={pagination.page >= pagination.total_pages}
                className="p-1.5 rounded-lg border border-[#E2E8F0] bg-white text-[#172033] disabled:opacity-40 cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
