// src/components/accountant/ReviewCard.tsx
import React, { useState, useMemo, useEffect } from "react";
import { useAppDispatch, useAppSelector } from "../../store/hooks";
import { fetchMenuItems } from "../../store/slices/menuSlice";
import type { OrderRound } from "../../types/round";
import type { MenuItem } from "../../types/menu";
import { REJECTION_REASONS, type RejectionCode } from "../../types/round";
import Button from "../common/Button";
import Badge from "../common/Badge";
import Dropdown from "../common/Dropdown";
import {
  formatCurrency,
  formatRelativeTime,
} from "../../utils/formatters";
import {
  CheckCircle2,
  XCircle,
  Clock,
  User,
  ShoppingBag,
  AlertTriangle,
  FileText,
} from "lucide-react";

interface ReviewCardProps {
  round: OrderRound;
  onApprove: () => void;
  onReject: (reason: string, code: RejectionCode) => void;
}

// ─── Helpers ────────────────────────────────────────────────────────────────

const toNum = (v: unknown): number => {
  if (typeof v === "number") return Number.isFinite(v) ? v : 0;
  if (typeof v === "string") {
    const n = parseFloat(v);
    return Number.isFinite(n) ? n : 0;
  }
  return 0;
};

/** Normalize any rate to whole percentage (0.05 → 5, 5 → 5, "5" → 5). */
const normalizeRate = (v: unknown): number => {
  const n = toNum(v);
  if (n <= 0) return 0;
  return n < 1 ? n * 100 : n;
};

const round2 = (n: number) => Math.round(n * 100) / 100;

// ─── Component ──────────────────────────────────────────────────────────────

export default function ReviewCard({
  round,
  onApprove,
  onReject,
}: ReviewCardProps) {
  const dispatch = useAppDispatch();
  const menuItems = useAppSelector((s) => s.menu.items);

  const [isRejecting, setIsRejecting] = useState(false);
  const [rejectionCode, setRejectionCode] = useState<RejectionCode | "">("");
  const [customReason, setCustomReason] = useState("");
  const [isApproving, setIsApproving] = useState(false);
  const [isRejectSubmitting, setIsRejectSubmitting] = useState(false);

  // Load menu items for GST/Discount lookup
  useEffect(() => {
    if (menuItems.length === 0) {
      dispatch(fetchMenuItems({ available_only: false }));
    }
  }, [dispatch, menuItems.length]);

  // Build menu lookup map
  const menuByBusyId = useMemo(() => {
    const map = new Map<string, MenuItem>();
    for (const m of menuItems) {
      if (m.busy_item_id) map.set(m.busy_item_id, m);
    }
    return map;
  }, [menuItems]);

  // ─── Enrich each item with GST/Discount + compute totals ─────────────
  const { enrichedItems, totals } = useMemo(() => {
    const items = round.items ?? [];
    let subtotal = 0;
    let discountTotal = 0;
    let taxTotal = 0;
    let weightedTaxSum = 0;
    let weightedTaxBase = 0;

    const enriched = items.map((it: any) => {
      const busyId = it.busy_item_id;
      const menu = busyId ? menuByBusyId.get(busyId) : undefined;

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

      subtotal += gross;
      discountTotal += discAmt;
      taxTotal += taxAmt;
      if (net > 0) {
        weightedTaxSum += taxRate * net;
        weightedTaxBase += net;
      }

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
    });

    const netSubtotal = subtotal - discountTotal;
    const grandTotal = round2(netSubtotal + taxTotal);
    const effectiveTaxRate =
      weightedTaxBase > 0 ? weightedTaxSum / weightedTaxBase : 0;

    return {
      enrichedItems: enriched,
      totals: {
        subtotal: round2(subtotal),
        discountTotal: round2(discountTotal),
        taxTotal: round2(taxTotal),
        grandTotal,
        effectiveTaxRate: round2(effectiveTaxRate),
      },
    };
  }, [round.items, menuByBusyId]);

  // ─── Actions ─────────────────────────────────────────────────────────
  const handleApprove = async () => {
    setIsApproving(true);
    try {
      await onApprove();
    } finally {
      setIsApproving(false);
    }
  };

  const handleRejectSubmit = async () => {
    if (!rejectionCode) return;
    const reason =
      rejectionCode === "CUSTOM"
        ? customReason.trim()
        : REJECTION_REASONS[rejectionCode];
    if (!reason) return;

    setIsRejectSubmitting(true);
    try {
      await onReject(reason, rejectionCode);
    } finally {
      setIsRejectSubmitting(false);
      setIsRejecting(false);
      setRejectionCode("");
      setCustomReason("");
    }
  };

  const rejectionOptions = Object.entries(REJECTION_REASONS).map(
    ([code, description]) => ({
      value: code,
      label: code === "CUSTOM" ? "Custom Reason" : code.replace(/_/g, " "),
      description,
    })
  );

  return (
    <div className="bg-slate-900/30 border border-slate-700/60 rounded-2xl overflow-hidden animate-slide-up">
      {/* ─── Header ─────────────────────────────────────────────────── */}
      <div className="p-4 border-b border-slate-700/40">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-500/15 border border-blue-500/25 flex items-center justify-center">
              <ShoppingBag className="w-5 h-5 text-[#2563eb] dark:text-blue-400" />
            </div>
            <div>
              <p className="text-sm font-bold text-slate-100">
                {round.round_code}
              </p>
              <div className="flex items-center gap-3 text-[11px] text-slate-500 mt-0.5">
                <span className="flex items-center gap-1">
                  <Clock className="w-3 h-3" />
                  {formatRelativeTime(round.locked_at)}
                </span>
                <span className="flex items-center gap-1">
                  <User className="w-3 h-3" />
                  Round {round.round_number}
                </span>
              </div>
            </div>
          </div>

          <Badge variant="info" size="sm" dot dotPulse>
            Pending
          </Badge>
        </div>
      </div>

      {/* ─── Items with GST/Discount breakdown ─────────────────────── */}
      <div className="p-4">
        <div className="space-y-3">
          {enrichedItems.map((it) => (
            <div
              key={it.id}
              className="border border-slate-700/30 rounded-xl p-3 bg-slate-900/30"
            >
              {/* Item name + base price */}
              <div className="flex items-center justify-between text-sm mb-1">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-5 h-5 rounded-md bg-slate-700/60 flex items-center justify-center text-[10px] font-bold text-slate-300 shrink-0">
                    {it.qty}
                  </span>
                  <span className="text-slate-200 truncate">
                    {it.item_name}
                  </span>
                  <span className="text-[10px] text-slate-600">
                    @ {formatCurrency(it.price)}
                  </span>
                </div>
                <span className="text-slate-300 font-medium shrink-0">
                  {formatCurrency(it.gross)}
                </span>
              </div>

              {/* Discount line */}
              {it.discPct > 0 && (
                <div className="flex items-center justify-between text-[11px] pl-7">
                  <span className="text-emerald-400/80">
                    Discount ({it.discPct}%)
                  </span>
                  <span className="text-emerald-400">
                    -{formatCurrency(it.discAmt)}
                  </span>
                </div>
              )}

              {/* GST line */}
              {it.taxRate > 0 && (
                <div className="flex items-center justify-between text-[11px] pl-7">
                  <span className="text-slate-500">GST ({it.taxRate}%)</span>
                  <span className="text-slate-400">
                    +{formatCurrency(it.taxAmt)}
                  </span>
                </div>
              )}

              {/* Line Total (only if there was any adjustment) */}
              {(it.discPct > 0 || it.taxRate > 0) && (
                <div className="flex items-center justify-between text-[11px] pl-7 pt-1 mt-1 border-t border-slate-700/30 font-semibold">
                  <span className="text-slate-400">Line Total</span>
                  <span className="text-slate-200">
                    {formatCurrency(it.lineTotal)}
                  </span>
                </div>
              )}
            </div>
          ))}
        </div>

        {/* Special Instructions */}
        {round.special_instructions && (
          <div className="mt-3 p-2 rounded-lg bg-amber-500/5 border border-amber-500/15">
            <p className="text-xs text-amber-300/90 flex items-center gap-1.5">
              <FileText className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span>{round.special_instructions}</span>
            </p>
          </div>
        )}

        {/* ─── Round Totals Summary ────────────────────────────────── */}
        <div className="mt-3 pt-3 border-t border-slate-700/30 space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-500">Subtotal</span>
            <span className="text-slate-300 font-medium">
              {formatCurrency(totals.subtotal)}
            </span>
          </div>

          {totals.discountTotal > 0 && (
            <div className="flex items-center justify-between text-xs">
              <span className="text-emerald-400">Discount</span>
              <span className="text-emerald-400 font-medium">
                -{formatCurrency(totals.discountTotal)}
              </span>
            </div>
          )}

          {totals.taxTotal > 0 && (
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-500">
                Tax
                {totals.effectiveTaxRate > 0
                  ? ` (${totals.effectiveTaxRate.toFixed(
                    totals.effectiveTaxRate % 1 === 0 ? 0 : 2
                  )}% GST)`
                  : ""}
              </span>
              <span className="text-slate-300 font-medium">
                {formatCurrency(totals.taxTotal)}
              </span>
            </div>
          )}

          <div className="flex items-center justify-between pt-2 mt-1 border-t border-slate-600/40">
            <span className="text-sm font-bold text-slate-100">
              Round Total
            </span>
            <span className="text-base font-bold text-[#2563eb] dark:text-blue-400 tabular-nums">
              {formatCurrency(totals.grandTotal)}
            </span>
          </div>
        </div>
      </div>

      {/* ─── Actions ────────────────────────────────────────────────── */}
      <div className="p-4 border-t border-slate-700/30 bg-slate-900/30">
        {!isRejecting ? (
          <div className="flex items-center gap-3">
            <Button
              variant="success"
              size="md"
              className="flex-1"
              onClick={handleApprove}
              isLoading={isApproving}
              leftIcon={<CheckCircle2 className="w-4 h-4" />}
            >
              Approve
            </Button>
            <Button
              variant="danger"
              size="md"
              className="flex-1"
              onClick={() => setIsRejecting(true)}
              leftIcon={<XCircle className="w-4 h-4" />}
            >
              Reject
            </Button>
          </div>
        ) : (
          <div className="space-y-3 animate-slide-up">
            <div className="flex items-center gap-2 text-sm text-red-400 font-medium">
              <AlertTriangle className="w-4 h-4" />
              Reject Order Round
            </div>

            <Dropdown
              options={rejectionOptions}
              value={rejectionCode}
              onChange={(v) => setRejectionCode(v as RejectionCode | "")}
              placeholder="Select rejection reason..."
              size="sm"
            />

            {rejectionCode === "CUSTOM" && (
              <textarea
                value={customReason}
                onChange={(e) => setCustomReason(e.target.value)}
                placeholder="Enter custom rejection reason..."
                rows={2}
                className="w-full bg-slate-700/50 border border-slate-600/40 rounded-lg px-3 py-2 text-sm text-slate-100 placeholder-slate-500 outline-none focus:border-red-500/50 resize-none"
                maxLength={500}
              />
            )}

            <div className="flex items-center gap-2">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setIsRejecting(false);
                  setRejectionCode("");
                  setCustomReason("");
                }}
              >
                Cancel
              </Button>
              <Button
                variant="danger"
                size="sm"
                className="flex-1"
                onClick={handleRejectSubmit}
                isLoading={isRejectSubmitting}
                disabled={
                  !rejectionCode ||
                  (rejectionCode === "CUSTOM" &&
                    customReason.trim().length < 5)
                }
              >
                Confirm Rejection
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}