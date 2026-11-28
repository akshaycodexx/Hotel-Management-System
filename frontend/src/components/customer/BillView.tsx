// src/components/customer/BillView.tsx
import { useEffect, useState, useCallback, useMemo, useRef } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useAppSelector, useAppDispatch } from "../../store/hooks";
import { getSessionBill, leaveTableSession } from "../../api/sessionApi";
import { getSessionRounds } from "../../api/roundApi";
import { fetchMenuItems } from "../../store/slices/menuSlice";
import { apiGet } from "../../api/axios";
import type { BillSummary, ConsolidatedTableBill } from "../../types/session";
import type { OrderRound } from "../../types/round";
import type { MenuItem } from "../../types/menu";
import ChefLoader from "../ChefLoader";
import Button from "../common/Button";
import Badge from "../common/Badge";
import EmptyState from "../common/EmptyState";
import Modal from "../common/Modal";
import PaymentReceipt from "../payment/PaymentReceipt";
import { formatCurrency, formatDate, formatDateTime, formatTime } from "../../utils/formatters";
import { downloadCustomerBillPdf } from "../../utils/customerBillPdf";
import { useRestaurantSettings } from "../../hooks/useRestaurantSettings";
import { useGlobalTimezone } from "../../hooks/useGlobalTimezone";
import { useNotification } from "../../hooks/useNotification";
import { useLiveSync } from "../../utils/liveSync";
import { useDiningSession } from "../../hooks/useDiningSession";
import {
  Receipt,
  CreditCard,
  CheckCircle2,
  Clock,
  ChevronDown,
  ChevronUp,
  Sparkles,
  Download,
  Eye,
  User,
  Users,
  LogOut,
  ArrowRight,
} from "lucide-react";
import toast from "react-hot-toast";
import { clsx } from "clsx";

interface BillViewProps {
  onRequestBill?: () => void;
  isRequestingBill?: boolean;
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

const toNum = (v: unknown): number => {
  if (typeof v === "number") return Number.isFinite(v) ? v : 0;
  if (typeof v === "string") {
    const n = parseFloat(v);
    return Number.isFinite(n) ? n : 0;
  }
  return 0;
};

/** 0.05 → 5, 5 → 5, "5" → 5 */
const normalizeRate = (v: unknown): number => {
  const n = toNum(v);
  if (n <= 0) return 0;
  return n < 1 ? n * 100 : n;
};

const round2 = (n: number) => Math.round(n * 100) / 100;

// ─── Component ───────────────────────────────────────────────────────────────

export default function BillView({
  onRequestBill,
  isRequestingBill = false,
}: BillViewProps) {
  useGlobalTimezone();
  const restaurantSettings = useRestaurantSettings();
  const dispatch = useAppDispatch();
  const { endSession } = useDiningSession();
  const session = useAppSelector((s) => s.session.currentSession);
  const isBillRequested = useAppSelector((s) => s.session.isBillRequested);
  const menuItems = useAppSelector((s) => s.menu.items);

  const [bill, setBill] = useState<BillSummary | null>(null);
  const [rounds, setRounds] = useState<OrderRound[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [expandedRounds, setExpandedRounds] = useState<Set<number>>(new Set());

  const navigate = useNavigate();
  const { tableId } = useParams<{ tableId: string }>();
  const [searchParams] = useSearchParams();
  const { notifySuccess } = useNotification();

  const [isReceiptModalOpen, setIsReceiptModalOpen] = useState(
    searchParams.get("showReceipt") === "true" ||
    searchParams.get("showReceipt") === "1"
  );
  const [autoPrintReceipt, setAutoPrintReceipt] = useState(
    searchParams.get("download") === "true"
  );

  const [billMode, setBillMode] = useState<"individual" | "table">("individual");
  const [tableBill, setTableBill] = useState<ConsolidatedTableBill | null>(null);
  const [isLoadingTableBill, setIsLoadingTableBill] = useState(false);

  const loadTableBill = useCallback(async () => {
    const tid = session?.table_id || tableId;
    if (!tid) return;
    setIsLoadingTableBill(true);
    try {
      const res = await apiGet<ConsolidatedTableBill>(`/tables/${tid}/bill`);
      setTableBill(res.data);
    } catch (err: any) {
      console.warn("Could not load table bill:", err);
    } finally {
      setIsLoadingTableBill(false);
    }
  }, [session?.table_id, tableId]);

  // ─── Fetch bill + rounds in parallel ────────────────────────────────────
  const fetchData = useCallback(async () => {
    if (!session?.id) return;
    try {
      const [billData, roundsData] = await Promise.all([
        getSessionBill(session.id),
        getSessionRounds(session.id),
      ]);
      setBill(billData);
      setRounds(roundsData ?? []);
      setError(null);
    } catch (err: unknown) {
      const e = err as { message?: string; status?: number };
      if (e.status === 401 || e.status === 404) {
        endSession();
        if (tableId) navigate(`/table/${tableId}`, { replace: true });
        return;
      }
      setError(e.message || "Failed to load bill");
    } finally {
      setIsLoading(false);
    }
  }, [session?.id, endSession, tableId, navigate]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  // Re-fetch whenever session payment status or status changes
  useEffect(() => {
    if (session?.id) {
      fetchData();
    }
  }, [session?.id, session?.payment_status, session?.status, fetchData]);

  // Detect when accountant marks payment as completed -> auto-notify & open receipt modal
  const prevPaymentStatusRef = useRef(session?.payment_status);
  useEffect(() => {
    const prev = prevPaymentStatusRef.current;
    const curr = session?.payment_status;
    prevPaymentStatusRef.current = curr;

    if (
      prev &&
      prev !== "Completed" &&
      (curr === "Completed" || session?.status === "Closed")
    ) {
      notifySuccess(
        "Payment Confirmed ✅",
        "Your bill has been accepted! You can now view and download your receipt."
      );
      setIsReceiptModalOpen(true);
      setAutoPrintReceipt(false);
      fetchData();
    }
  }, [session?.payment_status, session?.status, notifySuccess, fetchData]);

  // Real-time broadcast sync when accountant completes payment
  useLiveSync(["PAYMENT_COMPLETED", "SESSION_UPDATED"], (_event, payload) => {
    if (!session?.id) return;
    if (!payload?.sessionId || payload.sessionId === session.id) {
      fetchData();
      if (_event === "PAYMENT_COMPLETED") {
        notifySuccess(
          "Payment Confirmed ✅",
          "Bill accepted by billing desk."
        );
        setIsReceiptModalOpen(true);
      }
    }
  });

  // Load menu items for GST/Discount lookup
  useEffect(() => {
    if (menuItems.length === 0) {
      dispatch(fetchMenuItems({ available_only: false }));
    }
  }, [dispatch, menuItems.length]);

  // ─── Lookup map: busy_item_id → MenuItem ────────────────────────────────
  const menuByBusyId = useMemo(() => {
    const map = new Map<string, MenuItem>();
    for (const m of menuItems) {
      if (m.busy_item_id) map.set(m.busy_item_id, m);
    }
    return map;
  }, [menuItems]);

  // ─── Enrich an item with GST/Discount from menu master ─────────────────
  const enrichItem = useCallback(
    (it: any) => {
      const busyId = it.busy_item_id;
      const menu = busyId ? menuByBusyId.get(busyId) : undefined;

      // Rates: prefer menu master, fallback to what backend gave
      const taxRate = normalizeRate(
        menu?.tax_rate ?? (menu as any)?.gst_rate ?? it.tax_rate
      );
      const discPct = normalizeRate(
        (menu as any)?.discount ?? it.discount_percent
      );

      const qty = toNum(it.quantity);
      const price = toNum(it.unit_price);
      const gross = qty * price;
      const discAmt = round2((gross * discPct) / 100);
      const net = gross - discAmt;
      const taxAmt = round2((net * taxRate) / 100);
      const lineTotal = round2(net + taxAmt);

      return {
        id: it.id,
        item_name: it.item_name,
        qty,
        price,
        gross: round2(gross),
        discPct,
        discAmt,
        taxRate,
        taxAmt,
        net: round2(net),
        lineTotal,
      };
    },
    [menuByBusyId]
  );

  // ─── Compute enriched totals + per-round data ───────────────────────────
  const { enrichedRounds, totals } = useMemo(() => {
    if (!rounds || rounds.length === 0) {
      return {
        enrichedRounds: [],
        totals: {
          subtotal: toNum(bill?.subtotal),
          discountTotal: toNum(bill?.discount_amount),
          taxTotal: toNum(bill?.tax_amount),
          grandTotal: toNum(bill?.grand_total),
          effectiveTaxRate: normalizeRate(bill?.tax_rate),
        },
      };
    }

    let subtotal = 0;
    let discountTotal = 0;
    let taxTotal = 0;
    let weightedTaxSum = 0;
    let weightedTaxBase = 0;

    const enriched = rounds
      // Exclude rejected rounds
      .filter((r) => r.status !== "Rejected" && r.status !== "Draft")
      // Sort newest first (bill display order)
      .sort((a, b) => toNum(b.round_number) - toNum(a.round_number))
      .map((round) => {
        const items = (round.items ?? []).map(enrichItem);

        let roundTotal = 0;
        for (const it of items) {
          subtotal += it.gross;
          discountTotal += it.discAmt;
          taxTotal += it.taxAmt;
          roundTotal += it.lineTotal;
          if (it.net > 0) {
            weightedTaxSum += it.taxRate * it.net;
            weightedTaxBase += it.net;
          }
        }

        return {
          round_number: toNum(round.round_number),
          round_code: round.round_code,
          status: round.status,
          items_count: items.length,
          round_total: round2(roundTotal || toNum(round.round_subtotal)),
          items,
        };
      });

    const netSubtotal = subtotal - discountTotal;
    const grandTotal = netSubtotal + taxTotal;
    const effectiveTaxRate =
      weightedTaxBase > 0 ? weightedTaxSum / weightedTaxBase : 0;

    return {
      enrichedRounds: enriched,
      totals: {
        subtotal: round2(subtotal),
        discountTotal: round2(discountTotal),
        taxTotal: round2(taxTotal),
        grandTotal: round2(grandTotal),
        effectiveTaxRate: round2(effectiveTaxRate),
      },
    };
  }, [rounds, bill, enrichItem]);

  const toggleRound = (n: number) => {
    setExpandedRounds((prev) => {
      const next = new Set(prev);
      if (next.has(n)) next.delete(n);
      else next.add(n);
      return next;
    });
  };

  if (isLoading) {
    return (
      <div className="flex-1 flex items-center justify-center min-h-48">
        <ChefLoader variant="inline" />
      </div>
    );
  }

  if (error || !bill) {
    return (
      <EmptyState
        icon={<Receipt className="w-8 h-8 text-slate-400" />}
        title="Bill Not Available"
        description={error || "Your bill will appear here once orders are placed"}
        size="sm"
        action={{
          label: "Leave Table & Re-Login",
          variant: "outline",
          onClick: () => {
            endSession();
            if (tableId) navigate(`/table/${tableId}`, { replace: true });
          },
        }}
      />
    );
  }

  const isPaid = session?.payment_status === "Completed" || session?.status === "Closed";
  const { subtotal, discountTotal, taxTotal, grandTotal, effectiveTaxRate } =
    totals;

  const handleDirectDownloadPdf = () => {
    if (!session) return;
    try {
      // Consolidate line items from bill.items or active rounds
      const pdfItems =
        bill?.items && bill.items.length > 0
          ? bill.items.map((it) => ({
            item_name: it.item_name,
            quantity: toNum(it.quantity),
            unit_price: toNum(it.unit_price),
            line_total: toNum(it.line_total) || round2(toNum(it.unit_price) * toNum(it.quantity)),
            item_notes: it.item_notes,
          }))
          : (() => {
            const map = new Map<
              string,
              { item_name: string; quantity: number; unit_price: number; line_total: number; item_notes?: string | null }
            >();
            for (const r of enrichedRounds) {
              for (const it of r.items) {
                const key = `${it.item_name}_${it.unitPrice}`;
                const existing = map.get(key);
                if (existing) {
                  existing.quantity += it.qty;
                  existing.line_total = round2(existing.line_total + it.gross);
                } else {
                  map.set(key, {
                    item_name: it.item_name,
                    quantity: it.qty,
                    unit_price: it.unitPrice,
                    line_total: it.gross,
                    item_notes: it.item_notes,
                  });
                }
              }
            }
            return Array.from(map.values());
          })();

      const finalSubtotal = toNum(bill?.subtotal) || subtotal;
      const finalDiscount = toNum(bill?.discount_amount) || discountTotal;
      const finalTax = toNum(bill?.tax_amount) || taxTotal;
      const finalCgst = toNum(bill?.cgst_amount) || (finalTax > 0 ? round2(finalTax / 2) : 0);
      const finalSgst = toNum(bill?.sgst_amount) || (finalTax > 0 ? round2(finalTax / 2) : 0);
      const finalGrand = toNum(bill?.grand_total) || grandTotal;
      const finalPackaging = toNum((bill as any)?.packaging_charge ?? (session as any)?.packaging_charge);

      const filename = downloadCustomerBillPdf({
        restaurantName:
          bill?.restaurant_name ||
          (session as any)?.restaurant_name ||
          restaurantSettings.restaurantName ||
          "Restaurant",
        restaurantAddress:
          bill?.restaurant_address ||
          (session as any)?.restaurant_address ||
          restaurantSettings.restaurantAddress ||
          "",
        restaurantPhone:
          bill?.restaurant_phone ||
          (session as any)?.restaurant_phone ||
          restaurantSettings.restaurantPhone ||
          "",
        restaurantGST:
          bill?.restaurant_gst ||
          (session as any)?.restaurant_gst ||
          restaurantSettings.restaurantGST ||
          "",
        invoiceNo: bill?.session_code || session.session_code || `INV-${session.id.slice(0, 8).toUpperCase()}`,
        tableName: session.table_name || "Table",
        customerName: session.customer_name || "Guest",
        customerPhone: session.customer_phone,
        dateStr: formatDate(session.business_date || session.opened_at),
        timeStr: formatTime(session.payment_confirmed_at || session.closed_at || session.opened_at),
        items: pdfItems,
        subtotal: finalSubtotal,
        discount: finalDiscount,
        packagingCharge: finalPackaging,
        cgst: finalCgst,
        sgst: finalSgst,
        taxTotal: finalTax,
        effectiveTaxRate: effectiveTaxRate || normalizeRate(bill?.tax_rate),
        grandTotal: finalGrand,
        paymentMethod: bill?.payment_method || session.payment_method || "Cash",
        paymentStatus: session.payment_status || (isPaid ? "Completed" : "Pending"),
        paymentRef: bill?.payment_reference || session.payment_reference || null,
        busyRef: session.busy_invoice_ref || session.busy_sales_order_ref || null,
      });

      toast.success(`Downloaded ${filename}`);
    } catch (err) {
      console.error("Direct PDF download failed:", err);
      toast.error("Could not generate PDF directly. Opening receipt preview...");
      setAutoPrintReceipt(true);
      setIsReceiptModalOpen(true);
    }
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Receipt className="w-5 h-5 text-orange-400" />
          <h2 className="text-base font-bold text-slate-100">Your Bill</h2>
        </div>
        <div className="flex items-center gap-2">
          {session && grandTotal > 0 && (
            <Button
              variant="outline"
              size="xs"
              onClick={handleDirectDownloadPdf}
              leftIcon={<Download className="w-3.5 h-3.5" />}
              className="!border-blue-500/40 !text-blue-400 hover:!bg-blue-500/10"
            >
              PDF
            </Button>
          )}
          {isPaid && (
            <Button
              variant="outline"
              size="xs"
              onClick={() => {
                setAutoPrintReceipt(false);
                setIsReceiptModalOpen(true);
              }}
              leftIcon={<Eye className="w-3.5 h-3.5" />}
              className="!border-emerald-500/40 !text-emerald-400 hover:!bg-emerald-500/10"
            >
              View Receipt
            </Button>
          )}
          {session && (
            <Badge
              variant={isPaid ? "success" : "warning"}
              size="sm"
              dot
              dotPulse={!isPaid}
            >
              {session.payment_status}
            </Badge>
          )}
        </div>
      </div>

      {/* Toggle between Individual Diner Bill and Full Table Consolidated Bill */}
      <div className="flex rounded-xl bg-slate-800/80 p-1 border border-slate-700/60 shadow-sm">
        <button
          type="button"
          onClick={() => setBillMode("individual")}
          className={clsx(
            "flex-1 py-1.5 px-3 text-xs font-semibold rounded-lg transition-all flex items-center justify-center gap-1.5",
            billMode === "individual"
              ? "bg-orange-500 text-white shadow-md shadow-orange-500/20"
              : "text-slate-400 hover:text-slate-200"
          )}
        >
          <User className="w-3.5 h-3.5" />
          My Bill ({session?.customer_name || "Self"})
        </button>
        <button
          type="button"
          onClick={() => {
            setBillMode("table");
            loadTableBill();
          }}
          className={clsx(
            "flex-1 py-1.5 px-3 text-xs font-semibold rounded-lg transition-all flex items-center justify-center gap-1.5",
            billMode === "table"
              ? "bg-orange-500 text-white shadow-md shadow-orange-500/20"
              : "text-slate-400 hover:text-slate-200"
          )}
        >
          <Users className="w-3.5 h-3.5" />
          Full Table Bill
        </button>
      </div>

      {billMode === "table" ? (
        isLoadingTableBill ? (
          <div className="py-4 bg-slate-800/40 rounded-2xl border border-slate-700/40">
            <ChefLoader variant="inline" />
          </div>
        ) : !tableBill ? (
          <EmptyState
            icon={<Receipt className="w-8 h-8 text-slate-400" />}
            title="Table Bill Unavailable"
            description="Could not load the consolidated bill for this table."
          />
        ) : (
          <div className="bg-slate-800/60 border border-slate-700/40 rounded-2xl overflow-hidden shadow-xl">
            {/* Table Header */}
            <div className="bg-gradient-to-r from-orange-500/10 to-amber-500/10 border-b border-slate-700/30 px-5 py-4 text-center">
              <h3 className="text-xl font-bold text-slate-100 tracking-tight">
                {tableBill.table?.restaurant_name || "Restaurant"}
              </h3>
              <p className="text-xs text-slate-300 font-semibold mt-1">
                {tableBill.table?.table_name || `Table #${tableBill.table?.busy_table_code}`} · Consolidated Table Bill
              </p>
              <div className="mt-2 inline-flex items-center gap-1.5 bg-orange-500/10 border border-orange-500/20 px-2.5 py-1 rounded-full text-xs text-orange-300 font-medium">
                <Users className="w-3 h-3 text-orange-400" />
                <span>{tableBill.diner_count} Active Diners Ordering at Table</span>
              </div>
            </div>

            <div className="p-4 space-y-4">
              {/* Diners Breakdown */}
              <div>
                <p className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-2">
                  Diners & Individual Balances
                </p>
                <div className="space-y-1.5">
                  {tableBill.diners.map((d) => (
                    <div
                      key={d.id}
                      className="px-3 py-2 rounded-xl bg-slate-800 border border-slate-700/50 flex items-center justify-between text-xs"
                    >
                      <div className="flex items-center gap-2">
                        <User className="w-3.5 h-3.5 text-orange-400" />
                        <div>
                          <span className="font-semibold text-slate-200">{d.customer_name}</span>
                          <span className="text-[10px] text-slate-400 ml-1.5 font-mono">
                            ({d.session_code})
                          </span>
                        </div>
                      </div>
                      <div className="text-right">
                        <span className="font-mono font-bold text-slate-200">
                          {formatCurrency(d.grand_total ?? 0)}
                        </span>
                        <span className="text-[9px] text-slate-400 ml-1.5 uppercase font-medium">
                          {d.payment_status}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Combined Items */}
              <div>
                <p className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-2">
                  All Table Items ({tableBill.items.length})
                </p>
                <div className="rounded-xl border border-slate-700/40 divide-y divide-slate-700/30 overflow-hidden bg-slate-900/30">
                  {tableBill.items.map((it, idx) => (
                    <div key={it.id || idx} className="px-3 py-2 flex items-center justify-between text-xs">
                      <div>
                        <span className="text-orange-400 font-mono font-bold mr-1.5">{it.quantity}×</span>
                        <span className="text-slate-200">{it.item_name}</span>
                        <span className="text-[10px] text-slate-400 ml-1.5 font-normal">
                          (ordered by {it.customer_name})
                        </span>
                      </div>
                      <span className="font-mono text-slate-300">
                        {formatCurrency(it.line_total ?? (it.quantity * it.unit_price))}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Totals */}
              <div className="p-4 rounded-xl bg-slate-900/60 border border-slate-700/40 space-y-1.5">
                <div className="flex justify-between text-xs text-slate-400">
                  <span>Table Subtotal:</span>
                  <span className="font-mono text-slate-200">{formatCurrency(tableBill.subtotal)}</span>
                </div>
                {tableBill.tax_amount > 0 && (
                  <div className="flex justify-between text-xs text-slate-400">
                    <span>Taxes (GST):</span>
                    <span className="font-mono text-slate-200">+{formatCurrency(tableBill.tax_amount)}</span>
                  </div>
                )}
                {tableBill.discount_amount > 0 && (
                  <div className="flex justify-between text-xs text-emerald-400">
                    <span>Discount:</span>
                    <span className="font-mono">-{formatCurrency(tableBill.discount_amount)}</span>
                  </div>
                )}
                <div className="pt-2 border-t border-slate-700/60 flex justify-between items-center text-sm font-bold">
                  <span className="text-slate-100">Full Table Grand Total:</span>
                  <span className="font-mono text-base text-emerald-400">
                    {formatCurrency(tableBill.grand_total)}
                  </span>
                </div>
              </div>

              {/* Action */}
              <Button
                variant="primary"
                size="lg"
                fullWidth
                onClick={() => navigate(`/table/${tableId || session?.table_id}/payment`)}
                leftIcon={<CreditCard className="w-4 h-4" />}
                className="bg-emerald-600 hover:bg-emerald-500 text-white font-bold"
              >
                Proceed to Payment ({formatCurrency(tableBill.grand_total)})
              </Button>
            </div>
          </div>
        )
      ) : (
        <>
          {/* Bill Card */}
          <div className="bg-slate-800/60 border border-slate-700/40 rounded-2xl overflow-hidden">
            {/* Restaurant Header */}
            <div className="bg-gradient-to-r from-orange-500/10 to-amber-500/10 border-b border-slate-700/30 px-5 py-4 text-center">
              <h3 className="text-xl font-bold text-slate-100 tracking-tight">
                {bill?.restaurant_name || session?.restaurant_name || "Restaurant"}
              </h3>
              {(bill?.restaurant_address || session?.restaurant_address) && (
                <p className="text-xs text-slate-400 mt-1">
                  {bill?.restaurant_address || session?.restaurant_address}
                </p>
              )}
              <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[11px] text-slate-400 mt-1">
                {(bill?.restaurant_phone || session?.restaurant_phone) && (
                  <span>Ph: {bill?.restaurant_phone || session?.restaurant_phone}</span>
                )}
                {(bill?.restaurant_gst || session?.restaurant_gst) && (
                  <span className="font-mono">GSTIN: {bill?.restaurant_gst || session?.restaurant_gst}</span>
                )}
              </div>
              <div className="border-t border-slate-700/40 mt-3 pt-2">
                <p className="text-xs font-semibold text-slate-200">
                  {session?.table_name} · Session {session?.session_code}
                </p>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  {session?.customer_name} · {formatDateTime(session?.opened_at)}
                </p>
              </div>
            </div>

            {/* Body */}
            <div className="p-5 space-y-2">
              {enrichedRounds.map((round) => {
                const expanded = expandedRounds.has(round.round_number);
                const hasItems = round.items.length > 0;

                return (
                  <div
                    key={round.round_number}
                    className="rounded-xl border border-slate-700/30 overflow-hidden"
                  >
                    <button
                      onClick={() => hasItems && toggleRound(round.round_number)}
                      disabled={!hasItems}
                      className={clsx(
                        "w-full flex items-center justify-between px-3 py-2 transition-colors",
                        hasItems && "hover:bg-slate-700/30 cursor-pointer",
                        !hasItems && "cursor-default"
                      )}
                    >
                      <span className="flex items-center gap-2 text-sm text-slate-300">
                        Round {round.round_number}
                        <span className="text-[10px] text-slate-500">
                          ({round.items_count}{" "}
                          {round.items_count === 1 ? "item" : "items"})
                        </span>
                        {hasItems &&
                          (expanded ? (
                            <ChevronUp className="w-3.5 h-3.5 text-slate-500" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5 text-slate-500" />
                          ))}
                      </span>
                      <span className="text-sm text-slate-100 font-semibold">
                        {formatCurrency(round.round_total)}
                      </span>
                    </button>

                    {expanded && hasItems && (
                      <div className="px-3 pb-3 pt-2 space-y-2 text-xs border-t border-slate-700/20 bg-slate-900/20 animate-slide-up">
                        {round.items.map((it, idx) => (
                          <div
                            key={it.id ?? `${round.round_number}-${idx}`}
                            className="border-t border-slate-700/20 pt-2 first:border-t-0 first:pt-0"
                          >
                            {/* Item name + base price */}
                            <div className="flex items-center justify-between">
                              <span className="text-slate-300 font-medium">
                                <span className="text-slate-500">x{it.qty}</span>{" "}
                                {it.item_name}
                              </span>
                              <span className="text-slate-400">
                                {formatCurrency(it.gross)}
                              </span>
                            </div>

                            {/* Discount */}
                            {it.discPct > 0 && (
                              <div className="flex items-center justify-between pl-4 text-[10px] mt-0.5">
                                <span className="text-emerald-400/80">
                                  Discount ({it.discPct}%)
                                </span>
                                <span className="text-emerald-400">
                                  -{formatCurrency(it.discAmt)}
                                </span>
                              </div>
                            )}

                            {/* GST */}
                            {it.taxRate > 0 && (
                              <div className="flex items-center justify-between pl-4 text-[10px] mt-0.5">
                                <span className="text-slate-500">
                                  GST ({it.taxRate}%)
                                </span>
                                <span className="text-slate-400">
                                  +{formatCurrency(it.taxAmt)}
                                </span>
                              </div>
                            )}

                            {/* Line Total */}
                            <div className="flex items-center justify-between pl-4 text-[10px] mt-1 pt-1 border-t border-slate-700/20 font-semibold">
                              <span className="text-slate-400">Line Total</span>
                              <span className="text-slate-200">
                                {formatCurrency(it.lineTotal)}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}

              {/* Divider */}
              <div className="border-t border-dashed border-slate-600/40 my-3" />

              {/* Subtotal */}
              <div className="flex items-center justify-between text-sm">
                <span className="text-slate-400">Subtotal</span>
                <span className="text-slate-200 font-medium">
                  {formatCurrency(subtotal)}
                </span>
              </div>

              {/* Discount */}
              {discountTotal > 0 && (
                <div className="flex items-center justify-between text-sm">
                  <span className="text-emerald-400">Discount</span>
                  <span className="text-emerald-400 font-medium">
                    -{formatCurrency(discountTotal)}
                  </span>
                </div>
              )}

              {/* Tax */}
              {taxTotal > 0 && (
                <div className="flex items-center justify-between text-sm">
                  <span className="text-slate-400">
                    Tax
                    {effectiveTaxRate > 0
                      ? ` (${effectiveTaxRate.toFixed(
                        effectiveTaxRate % 1 === 0 ? 0 : 2
                      )}% GST)`
                      : ""}
                  </span>
                  <span className="text-slate-200 font-medium">
                    {formatCurrency(taxTotal)}
                  </span>
                </div>
              )}

              {/* Grand Total */}
              <div className="border-t border-slate-600/40 pt-3 mt-2 flex items-center justify-between">
                <span className="text-lg font-bold text-slate-100">Grand Total</span>
                <span className="text-xl font-bold text-orange-400">
                  {formatCurrency(grandTotal)}
                </span>
              </div>
            </div>

            {/* Payment Status Footer */}
            <div
              className={clsx(
                "px-5 py-3 border-t border-slate-700/30",
                isPaid ? "bg-emerald-500/5" : "bg-amber-500/5"
              )}
            >
              <div className="flex items-center justify-center gap-2 text-sm font-medium">
                {isPaid ? (
                  <>
                    <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                    <span className="text-emerald-400">Payment Received</span>
                  </>
                ) : (
                  <>
                    <Clock className="w-4 h-4 text-amber-400" />
                    <span className="text-amber-400">
                      {session?.payment_status === "Partial" || session?.payment_status === "Awaiting Confirmation"
                        ? "Payment submitted — awaiting verification"
                        : isBillRequested
                          ? "Bill requested — proceed to payment"
                          : "Ready to request bill"}
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Actions */}
          {!isPaid && (() => {
            // Detect submission state
            const isAwaitingConfirmation =
              session?.payment_status === "Partial" ||
              session?.payment_status === "Awaiting Confirmation";

            // Extract which method customer used (from notes "[Customer via GPay]")
            const customerAppMatch = session?.payment_notes?.match(/^\[Customer via ([^\]]+)\]/);
            const customerApp = customerAppMatch?.[1];

            // ─── State A: Payment already submitted, waiting for accountant ───
            if (isAwaitingConfirmation) {
              return (
                <div className="space-y-3">
                  <div className="p-4 rounded-2xl bg-blue-500/10 border border-blue-500/25">
                    <div className="flex items-start gap-3">
                      <div className="w-10 h-10 rounded-xl bg-blue-500/20 flex items-center justify-center shrink-0">
                        <Clock className="w-5 h-5 text-blue-400 animate-pulse" />
                      </div>
                      <div className="flex-1">
                        <p className="text-sm font-semibold text-blue-400 mb-0.5">
                          Payment Under Verification
                        </p>
                        <p className="text-xs text-slate-400 leading-relaxed">
                          {customerApp ? (
                            <>Your payment via <strong className="text-slate-200">{customerApp}</strong> has been submitted. </>
                          ) : (
                            "Your payment has been submitted. "
                          )}
                          Our billing desk will confirm it shortly. You'll see the receipt once verified.
                        </p>
                        {session?.payment_reference && (
                          <p className="text-[10px] text-slate-500 mt-2 font-mono">
                            Ref: {session.payment_reference}
                          </p>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Allow customer to cancel and re-select if they made a mistake */}
                  <Button
                    variant="ghost"
                    size="sm"
                    fullWidth
                    onClick={() => navigate(`/table/${tableId}/payment`)}
                  >
                    Change Payment Method
                  </Button>
                </div>
              );
            }

            // ─── State B: Bill not requested yet ───
            if (!isBillRequested && onRequestBill) {
              return (
                <Button
                  variant="outline"
                  size="lg"
                  fullWidth
                  onClick={onRequestBill}
                  isLoading={isRequestingBill}
                  loadingText="Requesting Bill..."
                  leftIcon={<CreditCard className="w-4 h-4" />}
                >
                  Request Final Bill
                </Button>
              );
            }

            // ─── State C: Bill requested, ready to pay ───
            if (isBillRequested) {
              return (
                <Button
                  variant="primary"
                  size="lg"
                  fullWidth
                  onClick={() => navigate(`/table/${tableId}/payment`)}
                  leftIcon={<Sparkles className="w-4 h-4" />}
                >
                  Proceed to Payment
                </Button>
              );
            }

            return null;
          })()}

          {isPaid && (
            <div className="space-y-4 animate-slide-up">
              {/* Official Payment Confirmed Banner */}
              <div className="p-5 rounded-2xl bg-gradient-to-br from-emerald-500/15 via-emerald-500/5 to-slate-900/40 border border-emerald-500/30 shadow-lg shadow-emerald-500/5">
                <div className="flex items-start gap-3.5">
                  <div className="w-12 h-12 rounded-2xl bg-emerald-500/20 border border-emerald-500/30 flex items-center justify-center shrink-0 shadow-inner">
                    <CheckCircle2 className="w-6 h-6 text-emerald-400" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <h3 className="text-base font-bold text-slate-100 flex items-center gap-2">
                        Payment Verified & Received
                      </h3>
                      <Badge variant="success" size="xs">
                        {session?.payment_method || "Paid"}
                      </Badge>
                    </div>
                    <p className="text-xs text-slate-300 mt-1 leading-relaxed">
                      Total of <strong className="text-emerald-400 font-bold">{formatCurrency(grandTotal)}</strong> has been accepted by the billing desk.
                    </p>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-2 text-[11px] text-slate-400 font-mono">
                      {session?.session_code && (
                        <span>Invoice: {session.session_code}</span>
                      )}
                      {session?.payment_confirmed_at && (
                        <span className="flex items-center gap-1 font-sans">
                          <Clock className="w-3 h-3 text-slate-500" />
                          {new Date(session.payment_confirmed_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </span>
                      )}
                      {session?.payment_reference && (
                        <span>Ref: {session.payment_reference}</span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Action Buttons: View Bill & Download Bill */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-4 pt-4 border-t border-emerald-500/20">
                  <Button
                    variant="primary"
                    size="md"
                    onClick={() => {
                      setAutoPrintReceipt(false);
                      setIsReceiptModalOpen(true);
                    }}
                    leftIcon={<Eye className="w-4 h-4" />}
                    className="w-full justify-center !bg-emerald-600 hover:!bg-emerald-500 text-white font-semibold shadow-md shadow-emerald-600/20 active:scale-98 transition-all"
                  >
                    View Bill / Receipt
                  </Button>
                  <Button
                    variant="secondary"
                    size="md"
                    onClick={handleDirectDownloadPdf}
                    leftIcon={<Download className="w-4 h-4" />}
                    className="w-full justify-center border border-slate-700 bg-slate-800/80 hover:bg-slate-700 text-slate-200 font-semibold active:scale-98 transition-all"
                  >
                    Download Bill (PDF)
                  </Button>
                </div>
              </div>

              <div className="text-center space-y-3 pt-1">
                <p className="text-xs text-slate-400">
                  Thank you for dining with us! Please visit again.
                </p>
                {session?.busy_invoice_ref && (
                  <p className="text-[11px] text-slate-600 font-mono">
                    BUSY Voucher Ref: {session.busy_invoice_ref}
                  </p>
                )}

                <div className="pt-2">
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        if (session?.id) {
                          await leaveTableSession(session.id);
                        }
                      } catch {
                        // ignore leave api failure
                      }
                      localStorage.removeItem("rms_last_customer_phone");
                      localStorage.removeItem("rms_last_customer_name");
                      endSession();
                      toast.success("Thank you for dining with us! Table released.");
                      if (tableId) navigate(`/table/${tableId}`, { replace: true });
                    }}
                    className="group w-full flex items-center justify-center gap-2.5 px-5 py-3.5 rounded-xl
                           bg-gradient-to-r from-orange-500 to-amber-500
                           hover:from-orange-600 hover:to-amber-600
                           text-white text-sm font-bold tracking-wide
                           shadow-lg shadow-orange-500/25 hover:shadow-xl hover:shadow-orange-500/35
                           hover:-translate-y-0.5 active:translate-y-0 active:scale-[0.98]
                           transition-all duration-200 cursor-pointer"
                  >
                    <LogOut className="w-4 h-4 shrink-0" />
                    <span>Finish &amp; Leave Table</span>
                    <ArrowRight className="w-4 h-4 shrink-0 transition-transform duration-200 group-hover:translate-x-1" />
                  </button>
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {/* Customer Payment Receipt Modal */}
      <Modal
        isOpen={isReceiptModalOpen}
        onClose={() => {
          setIsReceiptModalOpen(false);
          setAutoPrintReceipt(false);
        }}
        title="Payment Receipt"
        description={session?.session_code ? `Tax Invoice · ${session.session_code}` : undefined}
        size="lg"
      >
        {session && (
          <PaymentReceipt
            session={session}
            bill={bill ?? undefined}
            rounds={rounds}
            autoPrint={autoPrintReceipt}
          />
        )}
      </Modal>
    </div>
  );
}