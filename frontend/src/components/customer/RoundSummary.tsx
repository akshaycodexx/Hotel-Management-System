import React from "react";
import { clsx } from "clsx";
import type { OrderRound } from "../../types/round";
import { ROUND_STATUS_COLORS } from "../../types/round";
import Badge from "../common/Badge";
import { formatCurrency, formatTime } from "../../utils/formatters";
import { Clock, CheckCircle2, ChefHat, XCircle, Package, FileText } from "lucide-react";

interface RoundSummaryProps {
  round: OrderRound;
  compact?: boolean;
  showItems?: boolean;
  className?: string;
}

const STATUS_ICONS: Record<string, React.ReactNode> = {
  Locked: <Package className="w-3.5 h-3.5" />,
  "Pending Approval": <Clock className="w-3.5 h-3.5" />,
  Approved: <CheckCircle2 className="w-3.5 h-3.5" />,
  "In Kitchen Queue": <ChefHat className="w-3.5 h-3.5" />,
  Accepted: <ChefHat className="w-3.5 h-3.5" />,
  Preparing: <ChefHat className="w-3.5 h-3.5" />,
  Ready: <CheckCircle2 className="w-3.5 h-3.5" />,
  Served: <CheckCircle2 className="w-3.5 h-3.5" />,
  Rejected: <XCircle className="w-3.5 h-3.5" />,
};

export default function RoundSummary({
  round,
  compact = false,
  showItems = true,
  className,
}: RoundSummaryProps) {
  const statusColor = ROUND_STATUS_COLORS[round.status] || "";
  const isActive =
    round.status !== "Served" && round.status !== "Rejected";

  if (compact) {
    return (
      <div
        className={clsx(
          "flex items-center justify-between p-3 rounded-xl bg-slate-800/40 border border-slate-700/30",
          className
        )}
      >
        <div className="flex items-center gap-2.5">
          <div
            className={clsx(
              "w-7 h-7 rounded-lg flex items-center justify-center text-xs font-bold",
              isActive
                ? "bg-orange-500/15 text-orange-400"
                : round.status === "Rejected"
                ? "bg-red-500/15 text-red-400"
                : "bg-slate-700/60 text-slate-400"
            )}
          >
            {round.round_number}
          </div>
          <div>
            <p className="text-xs font-medium text-slate-200">
              Round {round.round_number}
            </p>
            <p className="text-[10px] text-slate-500">
              {round.items.length} items
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs font-medium text-slate-300">
            {formatCurrency(round.round_subtotal)}
          </span>
          <Badge variant={round.status === "Served" ? "teal" : round.status === "Rejected" ? "danger" : "primary"} size="xs">
            {round.status}
          </Badge>
        </div>
      </div>
    );
  }

  return (
    <div
      className={clsx(
        "bg-slate-800/50 border rounded-2xl overflow-hidden",
        isActive
          ? "border-orange-500/20"
          : round.status === "Rejected"
          ? "border-red-500/20"
          : "border-slate-700/30",
        className
      )}
    >
      {/* Header */}
      <div className="flex items-center justify-between p-4">
        <div className="flex items-center gap-3">
          <div
            className={clsx(
              "w-9 h-9 rounded-xl flex items-center justify-center",
              isActive
                ? "bg-orange-500/15 text-orange-400"
                : round.status === "Rejected"
                ? "bg-red-500/15 text-red-400"
                : "bg-teal-500/15 text-teal-400"
            )}
          >
            {STATUS_ICONS[round.status] || (
              <Package className="w-4 h-4" />
            )}
          </div>
          <div>
            <p className="text-sm font-bold text-slate-100">
              Round {round.round_number}
            </p>
            <p className="text-[10px] text-slate-500">
              {round.items.length} items ·{" "}
              {formatTime(round.locked_at || round.created_at)}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-sm font-bold text-orange-400">
            {formatCurrency(round.round_subtotal)}
          </span>
          <Badge
            variant={
              round.status === "Served"
                ? "teal"
                : round.status === "Rejected"
                ? "danger"
                : round.status === "Preparing"
                ? "warning"
                : "primary"
            }
            size="sm"
            dot
            dotPulse={isActive}
          >
            {round.status}
          </Badge>
        </div>
      </div>

      {/* Items */}
      {showItems && (
        <div className="px-4 pb-4 border-t border-slate-700/30 pt-3">
          <div className="space-y-2">
            {round.items.map((item) => (
              <div
                key={item.id}
                className="flex items-center justify-between text-sm"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-slate-500 text-xs w-5 text-right">
                    x{item.quantity}
                  </span>
                  <span className="text-slate-300 truncate">
                    {item.item_name}
                  </span>
                  {item.item_notes && (
                    <span className="text-[10px] text-slate-600 italic truncate">
                      ({item.item_notes})
                    </span>
                  )}
                </div>
                <span className="text-slate-400 shrink-0">
                  {formatCurrency(item.line_total)}
                </span>
              </div>
            ))}
          </div>

          {/* Special Instructions */}
          {round.special_instructions && (
            <div className="mt-3 p-2 rounded-lg bg-slate-700/30 border border-slate-600/20 flex items-center gap-1.5">
              <FileText className="w-3 h-3 text-slate-400 shrink-0" />
              <p className="text-[10px] text-slate-400">
                {round.special_instructions}
              </p>
            </div>
          )}

          {/* Rejection Reason */}
          {round.status === "Rejected" && round.rejection_reason && (
            <div className="mt-3 p-2 rounded-lg bg-red-500/10 border border-red-500/20">
              <p className="text-[10px] text-red-400 font-medium">
                ❌ Rejected: {round.rejection_reason}
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}