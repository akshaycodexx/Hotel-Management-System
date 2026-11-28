import { useState, useMemo, Fragment } from "react";
import type { PosLiveOrder } from "../../api/posApi";
import { formatCurrency } from "../../utils/formatters";
import {
  ChefHat,
  Clock,
  CheckCircle2,
  Printer,
  CreditCard,
  Plus,
  Utensils,
  ShoppingBag,
  Zap,
  Bell,
  Flame,
  ChevronDown,
  ChevronUp,
  Receipt,
  AlertCircle,
  Ban,
  Smartphone,
} from "lucide-react";
import { clsx } from "clsx";

interface PosLiveOrdersPanelProps {
  orders: PosLiveOrder[];
  busyOrderId: string | null;
  onPayOrder: (order: PosLiveOrder) => void;
  onAddMoreItems: (order: PosLiveOrder) => void;
  onMarkServed: (order: PosLiveOrder) => void;
  onCompleteOrder: (order: PosLiveOrder) => void;
  onPrintKot: (order: PosLiveOrder, roundNumber?: number) => void;
  onPrintReceipt: (order: PosLiveOrder) => void;
  onCancelOrder?: (order: PosLiveOrder, reason: string) => void;
  onApproveOrder?: (order: PosLiveOrder) => void;
}

type LiveFilter =
  | "active"
  | "all"
  | "counter"
  | "dine_in"
  | "takeaway"
  | "pending"
  | "preparing"
  | "ready"
  | "completed";

// Explicit light-theme badge styles (independent of any theme variable overrides)
const STATUS_BADGE: Record<
  string,
  { bg: string; text: string; border: string; label: string; icon: React.ReactNode }
> = {
  "In Kitchen": {
    bg: "bg-[#FEF3C7]",
    text: "text-[#92400E]",
    border: "border-[#FCD34D]",
    label: "Pending",
    icon: <Clock className="w-3 h-3 text-[#B45309]" />,
  },
  Preparing: {
    bg: "bg-[#DBEAFE]",
    text: "text-[#1D4ED8]",
    border: "border-[#BFDBFE]",
    label: "Preparing",
    icon: <Flame className="w-3 h-3 text-[#2563EB]" />,
  },
  Ready: {
    bg: "bg-[#DCFCE7]",
    text: "text-[#15803D]",
    border: "border-[#86EFAC]",
    label: "Ready to Serve",
    icon: <Bell className="w-3 h-3 text-[#16A34A] animate-bounce" />,
  },
  Served: {
    bg: "bg-[#F1F5F9]",
    text: "text-[#475569]",
    border: "border-[#CBD5E1]",
    label: "Served",
    icon: <CheckCircle2 className="w-3 h-3 text-[#16A34A]" />,
  },
  Completed: {
    bg: "bg-[#DCFCE7]",
    text: "text-[#15803D]",
    border: "border-[#86EFAC]",
    label: "Completed",
    icon: <CheckCircle2 className="w-3 h-3 text-[#16A34A]" />,
  },
};

function formatTime(raw?: string | null): string {
  if (!raw) return "—";
  const utc =
    raw.endsWith("Z") || raw.includes("+") || raw.includes("-", 10)
      ? raw
      : raw + "Z";
  const d = new Date(utc);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export default function PosLiveOrdersPanel({
  orders,
  busyOrderId,
  onPayOrder,
  onAddMoreItems,
  onMarkServed,
  onCompleteOrder,
  onPrintKot,
  onPrintReceipt,
  onCancelOrder,
  onApproveOrder,
}: PosLiveOrdersPanelProps) {
  const [filter, setFilter] = useState<LiveFilter>("all");
  const [expandedOrderId, setExpandedOrderId] = useState<string | null>(null);

  const isOrderDone = (o: PosLiveOrder) =>
    o.status === "Closed" || (!o.is_active && o.payment_status === "Completed");

  const counts = useMemo(() => {
    let active = 0;
    let completed = 0;
    let counter = 0;
    let dineIn = 0;
    let takeaway = 0;
    let pending = 0;
    let preparing = 0;
    let ready = 0;

    for (const o of orders) {
      const done = isOrderDone(o);
      if (!done) active++;
      else completed++;

      if (o.order_type === "Counter") counter++;
      if (o.order_type === "Dine-In") dineIn++;
      if (o.order_type === "Takeaway") takeaway++;
      if (o.kitchen_status === "In Kitchen") pending++;
      if (o.kitchen_status === "Preparing") preparing++;
      if (o.kitchen_status === "Ready") ready++;
    }
    return {
      active,
      completed,
      all: orders.length,
      counter,
      dineIn,
      takeaway,
      pending,
      preparing,
      ready,
    };
  }, [orders]);

  const filtered = useMemo(() => {
    return orders.filter((o) => {
      const done = isOrderDone(o);
      if (filter === "active") return !done;
      if (filter === "completed") return done;
      if (filter === "counter") return o.order_type === "Counter";
      if (filter === "dine_in") return o.order_type === "Dine-In";
      if (filter === "takeaway") return o.order_type === "Takeaway";
      if (filter === "pending") return o.kitchen_status === "In Kitchen";
      if (filter === "preparing") return o.kitchen_status === "Preparing";
      if (filter === "ready") return o.kitchen_status === "Ready";
      return true; // "all"
    });
  }, [orders, filter]);

  return (
    <div className="pos-terminal-root space-y-4 animate-in fade-in-50 duration-200" data-pos-root>
      {/* ─── FILTER TABS BAR (Mockup Screen 9) ─── */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-[#E2E8F0] p-2.5 rounded-2xl shadow-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: "active" as LiveFilter, label: `Active (${counts.active})` },
              { id: "all" as LiveFilter, label: `All (${counts.all})` },
              { id: "counter" as LiveFilter, label: `Counter (${counts.counter})` },
              { id: "dine_in" as LiveFilter, label: `Dine-In (${counts.dineIn})` },
              { id: "takeaway" as LiveFilter, label: `Parcel (${counts.takeaway})` },
              { id: "ready" as LiveFilter, label: `Ready (${counts.ready})` },
              { id: "completed" as LiveFilter, label: `Completed (${counts.completed})` },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setFilter(t.id)}
              className={clsx(
                "px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer",
                filter === t.id
                  ? "bg-[#2563EB] text-white shadow-2xs"
                  : "bg-[#F3F6FB] border border-[#E2E8F0] text-[#64748B] hover:text-[#172033] hover:bg-white"
              )}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 text-xs font-bold text-[#64748B]">
          <span className="w-2 h-2 rounded-full bg-[#16A34A] animate-pulse" />
          <span>Kitchen Live Sync (5s)</span>
        </div>
      </div>

      {/* ─── LIVE ORDERS TABLE VIEW ─── */}
      <div className="bg-white border border-[#E2E8F0] rounded-2xl shadow-xs overflow-hidden">
        {filtered.length === 0 ? (
          <div className="py-16 text-center">
            <ChefHat className="w-10 h-10 text-[#64748B] mx-auto mb-2 opacity-50" />
            <h4 className="text-sm font-bold text-[#172033]">No Live Orders in this View</h4>
            <p className="text-xs text-[#64748B] mt-1">
              Active Counter, Dine-In and Parcel orders will appear here automatically.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[11px] font-extrabold uppercase tracking-wider text-[#475569]">
                  <th className="py-3 px-4">Order No.</th>
                  <th className="py-3 px-4">Type</th>
                  <th className="py-3 px-4">Table</th>
                  <th className="py-3 px-4">Customer</th>
                  <th className="py-3 px-4">Time</th>
                  <th className="py-3 px-4">Items / Preparation</th>
                  <th className="py-3 px-4">Kitchen Status</th>
                  <th className="py-3 px-4">Payment</th>
                  <th className="py-3 px-4 text-right">Total</th>
                  <th className="py-3 px-4 text-center">Actions & Handover</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0] text-xs">
                {filtered.map((order) => {
                  const isPaid = order.payment_status === "Completed";
                  const isAwaitingUpi = order.payment_status === "Awaiting Confirmation";
                  const hasPendingRounds = (order.rounds || []).some(
                    (r) => r.status === "Pending Approval" || r.status === "Draft" || r.status === "Locked"
                  );
                  const isBusy = busyOrderId === order.id;
                  const isDone = isOrderDone(order);
                  const badge = isDone
                    ? STATUS_BADGE.Completed
                    : (STATUS_BADGE[order.kitchen_status] || STATUS_BADGE["Served"]);
                  const orderNo = order.token_number || `#${order.id.slice(0, 4).toUpperCase()}`;
                  const orderTime = formatTime(order.opened_at || (order as any).created_at);
                  const isExpanded = expandedOrderId === order.id;

                  // Extract all ordered items across rounds
                  const allItems = (order.rounds || []).flatMap((r) => r.items || []);
                  const totalItemsCount = allItems.reduce((acc, it) => acc + (it.quantity || 1), 0);
                  const itemsSummaryText = allItems
                    .map((it) => `${it.quantity}× ${it.item_name}`)
                    .slice(0, 2)
                    .join(", ");
                  const remainingItemsCount = Math.max(0, allItems.length - 2);

                  return (
                    <Fragment key={order.id}>
                      <tr
                        className={clsx(
                          "transition-colors",
                          order.kitchen_status === "Ready"
                            ? "bg-[#F0FDF4]/60 hover:bg-[#DCFCE7]/40"
                            : "hover:bg-[#F8FAFC]"
                        )}
                      >
                        {/* Order No */}
                        <td className="py-3.5 px-4 font-black text-[#172033]">
                          <span className="text-sm font-black text-[#172033] block">
                            {orderNo}
                          </span>
                          <span className="text-[10px] text-[#64748B] font-mono">
                            {order.session_code || order.id.slice(0, 8)}
                          </span>
                        </td>

                        {/* Type */}
                        <td className="py-3.5 px-4">
                          <span className="inline-flex items-center gap-1.5 font-bold text-[#172033]">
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
                        <td className="py-3.5 px-4 font-bold text-[#172033]">
                          {order.table_name ? (
                            <div className="inline-flex items-center gap-1.5 flex-wrap">
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#EFF6FF] text-[#2563EB] font-extrabold border border-[#2563EB]/20">
                                {order.table_name}
                              </span>
                              {order.guest_count && order.guest_count > 1 && (
                                <span className="text-[10px] font-bold text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded border border-slate-200">
                                  {order.guest_count}p
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="text-[#94A3B8]">—</span>
                          )}
                        </td>

                        {/* Customer */}
                        <td className="py-3.5 px-4">
                          <p className="font-bold text-[#172033]">{order.customer_name || "Guest"}</p>
                          {order.customer_phone && order.customer_phone !== "0000000000" && (
                            <span className="text-[10px] text-[#64748B] block">
                              {order.customer_phone}
                            </span>
                          )}
                        </td>

                        {/* Time */}
                        <td className="py-3.5 px-4 text-[#475569] font-semibold tabular-nums">
                          {orderTime}
                        </td>

                        {/* Items / Preparation Preview ("Kiya Kar Rahahu") */}
                        <td className="py-3.5 px-4 max-w-[200px]">
                          {allItems.length === 0 ? (
                            <span className="text-[11px] text-[#94A3B8]">No items loaded</span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setExpandedOrderId(isExpanded ? null : order.id)}
                              className="text-left group cursor-pointer"
                              title="Click to view all items and instructions"
                            >
                              <div className="flex items-center gap-1.5">
                                <span className="font-bold text-xs text-[#172033] group-hover:text-[#2563EB] transition-colors truncate block">
                                  {itemsSummaryText || `${totalItemsCount} items`}
                                </span>
                                {remainingItemsCount > 0 && (
                                  <span className="text-[10px] font-bold text-[#2563EB] bg-[#EFF6FF] px-1.5 py-0.5 rounded-md shrink-0">
                                    +{remainingItemsCount}
                                  </span>
                                )}
                                {isExpanded ? (
                                  <ChevronUp className="w-3.5 h-3.5 text-[#64748B] shrink-0" />
                                ) : (
                                  <ChevronDown className="w-3.5 h-3.5 text-[#64748B] shrink-0" />
                                )}
                              </div>
                              <span className="text-[10px] text-[#64748B] font-medium block">
                                {order.rounds?.length || 1} KOT round{order.rounds?.length > 1 ? "s" : ""}
                              </span>
                            </button>
                          )}
                        </td>

                        {/* Status (Light Theme Soft Colors) */}
                        <td className="py-3.5 px-4">
                          <div
                            className={clsx(
                              "inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border shadow-2xs",
                              badge.bg,
                              badge.text,
                              badge.border
                            )}
                          >
                            {badge.icon}
                            <span>{badge.label}</span>
                          </div>
                        </td>

                        {/* Payment Status */}
                        <td className="py-3.5 px-4">
                          {isPaid ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#DCFCE7] text-[#15803D] border border-[#86EFAC]">
                              <CheckCircle2 className="w-3 h-3 text-[#16A34A]" />
                              <span>Paid ({order.payment_method || "Cash"})</span>
                            </span>
                          ) : isAwaitingUpi ? (
                            <span
                              className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-blue-50 text-blue-700 border border-blue-300 animate-pulse"
                              title={`Customer paid via mobile UPI. Ref: ${order.payment_reference || "Pending verify"}`}
                            >
                              <Smartphone className="w-3 h-3 text-blue-600" />
                              <span>Verify UPI</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#FEE2E2] text-[#B91C1C] border border-[#FCA5A5]">
                              <AlertCircle className="w-3 h-3 text-[#DC2626]" />
                              <span>Unpaid</span>
                            </span>
                          )}
                        </td>

                        {/* Total */}
                        <td className="py-3.5 px-4 text-right font-black text-sm text-[#172033] tabular-nums">
                          {formatCurrency(order.grand_total)}
                        </td>

                        {/* Actions & Handover Controls */}
                        <td className="py-3.5 px-4">
                          <div className="flex items-center justify-center gap-1.5 flex-wrap">
                            {/* 0. APPROVE KOT BUTTON: For customer QR orders awaiting staff approval */}
                            {hasPendingRounds && onApproveOrder && !isDone ? (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => onApproveOrder(order)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-black transition-colors cursor-pointer shadow-xs animate-bounce"
                                title="Customer ordered via QR. Click to approve and send ticket to Kitchen"
                              >
                                <ChefHat className="w-3.5 h-3.5 stroke-[2.5]" />
                                <span>Approve KOT</span>
                              </button>
                            ) : null}

                            {/* 1. SERVE BUTTON: Show prominently when Ready or to mark served! */}
                            {!isDone && order.kitchen_status !== "Served" ? (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => onMarkServed(order)}
                                className={clsx(
                                  "inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-black cursor-pointer transition-all shadow-xs",
                                  order.kitchen_status === "Ready"
                                    ? "bg-[#16A34A] hover:bg-emerald-700 text-white animate-pulse"
                                    : "bg-[#2563EB] hover:bg-blue-700 text-white"
                                )}
                                title="Mark food served to customer / table"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5 stroke-[2.5]" />
                                <span>Serve</span>
                              </button>
                            ) : null}

                            {/* 2. PAY / VERIFY BUTTON: If Unpaid, show prominent Pay or Verify button! */}
                            {!isPaid ? (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => onPayOrder(order)}
                                className={clsx(
                                  "inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-white text-xs font-black transition-colors cursor-pointer shadow-xs",
                                  isAwaitingUpi
                                    ? "bg-blue-600 hover:bg-blue-700 animate-pulse"
                                    : "bg-[#16A34A] hover:bg-emerald-700"
                                )}
                                title={isAwaitingUpi ? "Verify customer mobile UPI payment" : "Collect payment from guest"}
                              >
                                {isAwaitingUpi ? (
                                  <>
                                    <Smartphone className="w-3.5 h-3.5" />
                                    <span>Verify UPI</span>
                                  </>
                                ) : (
                                  <>
                                    <CreditCard className="w-3.5 h-3.5" />
                                    <span>Pay</span>
                                  </>
                                )}
                              </button>
                            ) : null}

                            {/* 3. DONE / COMPLETE BUTTON:
                                - If Counter / Parcel: When paid and food handed over, cashier marks "Done" to finalize!
                                - If Dine-In: When paid and meal finished, cashier marks "Done (Free Table)"!
                            */}
                            {!isDone ? (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => onCompleteOrder(order)}
                                className={clsx(
                                  "inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-black transition-all cursor-pointer shadow-xs active:scale-95",
                                  isPaid
                                    ? "bg-[#16A34A] hover:bg-emerald-700 text-white shadow-emerald-500/20"
                                    : "bg-[#F1F5F9] hover:bg-[#E2E8F0] text-[#172033] border border-[#CBD5E1]"
                                )}
                                title={
                                  order.order_type === "Dine-In" && order.table_name
                                    ? "Meal finished — mark Done & release table"
                                    : "Order finished — mark Done & complete handover"
                                }
                              >
                                <CheckCircle2 className="w-3.5 h-3.5 stroke-[2.5]" />
                                <span>
                                  {order.order_type === "Dine-In" && order.table_name
                                    ? "Done (Free Table)"
                                    : "Done"}
                                </span>
                              </button>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-[#DCFCE7] text-[#15803D] border border-[#86EFAC] text-xs font-black shadow-2xs">
                                <CheckCircle2 className="w-3.5 h-3.5 text-[#16A34A]" />
                                <span>Done</span>
                              </span>
                            )}

                            {/* 4. ADD ITEMS BUTTON: For active orders (Dine-In or unpaid counter/takeaway) */}
                            {!isDone && (order.order_type === "Dine-In" || !isPaid) && (
                              <button
                                type="button"
                                onClick={() => onAddMoreItems(order)}
                                title="Add more items to this order"
                                className="p-1.5 rounded-xl bg-white border border-[#E2E8F0] text-[#475569] hover:text-[#2563EB] hover:border-[#2563EB] cursor-pointer shadow-2xs transition-colors"
                              >
                                <Plus className="w-3.5 h-3.5" />
                              </button>
                            )}

                            {/* 5. CANCEL / VOID BUTTON */}
                            {!isPaid && !isDone && onCancelOrder && (
                              <button
                                type="button"
                                onClick={() => {
                                  const reason = window.prompt("Reason for voiding/cancelling order:", "Customer cancelled");
                                  if (reason !== null && reason.trim()) {
                                    onCancelOrder(order, reason.trim());
                                  }
                                }}
                                title="Cancel / Void this unpaid order"
                                className="p-1.5 rounded-xl bg-white border border-[#FEE2E2] text-[#DC2626] hover:bg-[#FEF2F2] hover:border-[#EF4444] cursor-pointer shadow-2xs transition-colors"
                              >
                                <Ban className="w-3.5 h-3.5" />
                              </button>
                            )}

                            {/* 6. PRINT KOT BUTTON */}
                            <button
                              type="button"
                              onClick={() => onPrintKot(order)}
                              title="Print KOT Ticket"
                              className="p-1.5 rounded-xl bg-white border border-[#E2E8F0] text-[#475569] hover:text-[#2563EB] hover:border-[#2563EB] cursor-pointer shadow-2xs transition-colors"
                            >
                              <Printer className="w-3.5 h-3.5" />
                            </button>

                            {/* 7. VIEW BILL / RECEIPT BUTTON */}
                            <button
                              type="button"
                              onClick={() => onPrintReceipt(order)}
                              title="View or print bill receipt"
                              className="p-1.5 rounded-xl bg-white border border-[#E2E8F0] text-[#475569] hover:text-[#2563EB] hover:border-[#2563EB] cursor-pointer shadow-2xs transition-colors"
                            >
                              <Receipt className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>

                      {/* Expanded Accordion: Detailed Items & KOT Rounds */}
                      {isExpanded && (
                        <tr className="bg-[#F8FAFC]">
                          <td colSpan={10} className="p-4 border-b border-[#E2E8F0]">
                            <div className="bg-white p-4 rounded-xl border border-[#E2E8F0] shadow-2xs space-y-3">
                              <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-2">
                                <div className="flex items-center gap-2">
                                  <ChefHat className="w-4 h-4 text-[#2563EB]" />
                                  <span className="text-xs font-black text-[#172033]">
                                    Order Items Breakdown · {order.rounds?.length || 1} KOT Round(s)
                                  </span>
                                </div>
                                <span className="text-xs font-bold text-[#64748B]">
                                  Total: {formatCurrency(order.grand_total)}
                                </span>
                              </div>

                              <div className="space-y-3">
                                {(order.rounds || []).map((round) => (
                                  <div
                                    key={round.id}
                                    className="p-3 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] space-y-1.5"
                                  >
                                    <div className="flex items-center justify-between text-[11px] font-bold text-[#64748B]">
                                      <span>
                                        Round #{round.round_number} ({round.round_code})
                                      </span>
                                      <div className="flex items-center gap-2">
                                        <span className="text-[#2563EB] font-bold">{round.status}</span>
                                        {round.status === "Pending Approval" && onApproveOrder && (
                                          <button
                                            type="button"
                                            onClick={() => onApproveOrder(order)}
                                            title="Approve this round & send to Kitchen"
                                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500 text-white text-[10px] font-bold shadow-2xs hover:bg-amber-600 transition-colors cursor-pointer"
                                          >
                                            <ChefHat className="w-3 h-3" />
                                            <span>Approve</span>
                                          </button>
                                        )}
                                        <button
                                          type="button"
                                          onClick={() => onPrintKot(order, round.round_number)}
                                          title={`Print KOT for Round #${round.round_number}`}
                                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white border border-[#CBD5E1] text-[#334155] hover:text-[#2563EB] hover:border-[#2563EB] text-[10px] font-bold shadow-2xs transition-colors cursor-pointer"
                                        >
                                          <Printer className="w-3 h-3" />
                                          <span>Print KOT</span>
                                        </button>
                                      </div>
                                    </div>

                                    {round.special_instructions && (
                                      <p className="text-[11px] text-amber-700 font-semibold bg-amber-50 p-1.5 rounded-md border border-amber-200">
                                        Note: {round.special_instructions}
                                      </p>
                                    )}

                                    <div className="divide-y divide-[#E2E8F0]">
                                      {round.items.map((it) => (
                                        <div
                                          key={it.id}
                                          className="flex items-center justify-between py-1.5 text-xs"
                                        >
                                          <div className="flex items-center gap-2">
                                            <span className="w-5 h-5 rounded-md bg-white border border-[#E2E8F0] flex items-center justify-center font-bold text-[#2563EB] text-[11px]">
                                              {it.quantity}
                                            </span>
                                            <span className="font-bold text-[#172033]">
                                              {it.item_name}
                                            </span>
                                            {it.item_notes && (
                                              <span className="text-[10px] text-amber-600 bg-amber-50 px-1.5 py-0.5 rounded">
                                                {it.item_notes}
                                              </span>
                                            )}
                                          </div>
                                          <span className="font-extrabold text-[#172033] tabular-nums">
                                            {formatCurrency(it.line_total)}
                                          </span>
                                        </div>
                                      ))}
                                    </div>
                                  </div>
                                ))}
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
