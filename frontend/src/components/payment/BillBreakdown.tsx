import React from "react";
import type { DiningSession } from "../../types/session";
import { formatCurrency, formatDateTime } from "../../utils/formatters";
import Badge from "../common/Badge";
import { Receipt, MapPin, User, Hash } from "lucide-react";

interface BillBreakdownProps {
  session: DiningSession;
  className?: string;
}

export default function BillBreakdown({
  session,
  className,
}: BillBreakdownProps) {
  return (
    <div
      className={`bg-slate-800/60 border border-slate-700/40 rounded-2xl overflow-hidden ${className}`}
    >
      {/* Header */}
      <div className="p-4 border-b border-slate-700/30 bg-slate-900/30">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Receipt className="w-4 h-4 text-orange-400" />
            <span className="text-sm font-bold text-slate-200">
              Bill Summary
            </span>
          </div>
          <Badge
            variant={
              session.payment_status === "Completed"
                ? "success"
                : session.payment_status === "Pending"
                ? "warning"
                : "default"
            }
            size="xs"
          >
            {session.payment_status}
          </Badge>
        </div>

        {/* Session Info */}
        <div className="flex items-center gap-4 mt-2 text-[11px] text-slate-500">
          <span className="flex items-center gap-1">
            <Hash className="w-3 h-3" />
            {session.session_code}
          </span>
          <span className="flex items-center gap-1">
            <MapPin className="w-3 h-3" />
            {session.table_name}
          </span>
          <span className="flex items-center gap-1">
            <User className="w-3 h-3" />
            {session.customer_name}
          </span>
        </div>
      </div>

      {/* Amounts */}
      <div className="p-4 space-y-2.5">
        <Row label="Subtotal" value={formatCurrency(session.subtotal)} />
        <Row
          label="Tax (GST)"
          value={formatCurrency(session.tax_amount)}
        />
        {session.discount_amount > 0 && (
          <Row
            label="Discount"
            value={`-${formatCurrency(session.discount_amount)}`}
            valueColor="text-emerald-400"
          />
        )}

        <div className="border-t border-dashed border-slate-600/40 pt-2.5 mt-1">
          <div className="flex items-center justify-between">
            <span className="text-base font-bold text-slate-100">
              Grand Total
            </span>
            <span className="text-xl font-bold text-orange-400">
              {formatCurrency(session.grand_total)}
            </span>
          </div>
        </div>
      </div>

      {/* BUSY Reference */}
      {session.busy_sales_order_ref && (
        <div className="px-4 pb-3">
          <p className="text-[10px] text-slate-600">
            BUSY Order: {session.busy_sales_order_ref}
            {session.busy_invoice_ref && (
              <> · Invoice: {session.busy_invoice_ref}</>
            )}
          </p>
        </div>
      )}
    </div>
  );
}

function Row({
  label,
  value,
  valueColor = "text-slate-300",
}: {
  label: string;
  value: string;
  valueColor?: string;
}) {
  return (
    <div className="flex items-center justify-between text-sm">
      <span className="text-slate-400">{label}</span>
      <span className={`font-medium ${valueColor}`}>{value}</span>
    </div>
  );
}