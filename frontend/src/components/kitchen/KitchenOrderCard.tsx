import { clsx } from "clsx";
import type { KitchenOrderCard as KitchenOrderCardType } from "../../types/kitchen";
import KitchenTimer from "./KitchenTimer";
import Button from "../common/Button";
import {
  Play, CheckCircle2, Utensils, AlertTriangle,
  User, MapPin, StickyNote, ShoppingBag, Zap,
} from "lucide-react";

interface KitchenOrderCardProps {
  order: KitchenOrderCardType;
  onAccept: (roundId: string) => void;
  onMarkPreparing: (roundId: string) => void;
  onMarkReady: (roundId: string) => void;
  onMarkServed?: (roundId: string) => void;
}

export default function KitchenOrderCard({
  order,
  onAccept,
  onMarkPreparing,
  onMarkReady,
}: KitchenOrderCardProps) {
  const { round, table, customer_name, is_priority, order_type, token_number } = order;
  const status = round.status;
  const isParcel = order_type === "Takeaway";
  const isCounter = order_type === "Counter";

  const getActionButton = () => {
    switch (status as string) {
      case "In Kitchen Queue":
      case "Approved":
        return (
          <Button
            variant="primary"
            size="sm"
            fullWidth
            onClick={() => onAccept(round.id)}
            leftIcon={<Play className="w-3.5 h-3.5" />}
          >
            Accept
          </Button>
        );
      case "Kitchen Accepted":
      case "Accepted":
        return (
          <Button
            variant="warning"
            size="sm"
            fullWidth
            onClick={() => onMarkPreparing(round.id)}
            leftIcon={<Utensils className="w-3.5 h-3.5" />}
          >
            Start Preparing
          </Button>
        );
      case "Preparing":
        return (
          <Button
            variant="success"
            size="sm"
            fullWidth
            onClick={() => onMarkReady(round.id)}
            leftIcon={<CheckCircle2 className="w-3.5 h-3.5" />}
          >
            {isParcel ? "Mark Packed & Ready" : "Mark Ready"}
          </Button>
        );
      case "Ready":
        return (
          <div className="py-2.5 px-3 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex flex-col items-center justify-center gap-1 text-center shadow-sm">
            <div className="flex items-center gap-2 text-xs font-semibold text-emerald-500 dark:text-emerald-400">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shrink-0" />
              <span>
                {isParcel
                  ? "Parcel Packed & Ready"
                  : isCounter
                    ? "Counter Order Ready"
                    : "Food Ready on Counter"}
              </span>
            </div>
            <span className="text-[10px] text-slate-400 font-medium">
              {isParcel
                ? `Send packed parcel to Counter (${token_number || "Parcel"})`
                : isCounter
                  ? `Hand over at Counter (${token_number || "Counter"})`
                  : "Waiting for Waiter to deliver & mark served"}
            </span>
          </div>
        );
      default:
        return null;
    }
  };

  return (
    <div
      className={clsx(
        "bg-slate-800/80 border rounded-xl overflow-hidden transition-all shadow-sm",
        is_priority && status !== "Served"
          ? "border-red-500/50 shadow-md shadow-red-500/10 ring-1 ring-red-500/30"
          : isParcel && status !== "Served"
            ? "border-violet-500/60 ring-1 ring-violet-500/20"
            : status === "Served"
              ? "border-teal-500/20 bg-slate-900/60 opacity-80 hover:opacity-100"
              : "border-slate-700/60 hover:border-slate-600/80"
      )}
    >
      {/* Prominent PARCEL / TAKEAWAY Banner — So Chef Immediately Packs & Sends to Counter! */}
      {isParcel && status !== "Served" && (
        <div
          className="px-3 py-1.5 flex items-center justify-between gap-2"
          style={{ backgroundColor: "#7c3aed", color: "#ffffff" }}
        >
          <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider">
            <ShoppingBag className="w-3.5 h-3.5 shrink-0" />
            <span>PARCEL · Pack &amp; Send to Counter</span>
          </span>
          {token_number && (
            <span className="text-[10px] font-mono font-extrabold px-1.5 py-0.5 rounded bg-white/20">
              {token_number}
            </span>
          )}
        </div>
      )}

      {/* Priority Banner — Active waiting orders only */}
      {is_priority && status !== "Served" && (
        <div className="bg-red-500/20 border-b border-red-500/30 px-3 py-1 flex items-center gap-1.5 animate-pulse">
          <AlertTriangle className="w-3.5 h-3.5 text-red-400" />
          <span className="text-[10px] font-bold text-red-400 uppercase tracking-wider">
            Priority — Long Wait
          </span>
        </div>
      )}

      {/* Card Header */}
      <div className="p-3 border-b border-slate-700/30">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            {/* Table / POS Token Badge */}
            <div
              className={clsx(
                "min-w-[2.25rem] h-9 px-2 rounded-xl border flex items-center justify-center shrink-0",
                isParcel
                  ? "bg-violet-500/15 border-violet-500/35"
                  : isCounter
                    ? "bg-amber-500/15 border-amber-500/35"
                    : "bg-orange-500/15 border-orange-500/30"
              )}
            >
              <span
                className={clsx(
                  "text-xs font-bold font-mono whitespace-nowrap",
                  isParcel
                    ? "text-violet-600 dark:text-violet-400"
                    : isCounter
                      ? "text-amber-600 dark:text-amber-400"
                      : "text-orange-500 dark:text-orange-400"
                )}
              >
                {table?.busy_table_code || table?.table_code || (table?.table_name ? table.table_name.replace(/[^0-9]/g, "") : "") || "?"}
              </span>
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <p className="text-sm font-bold text-slate-100 truncate">
                  Round {round.round_number}
                </p>
                {/* Clear Order Type Pill: PARCEL vs DINE-IN vs COUNTER */}
                {isParcel ? (
                  <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-violet-500/15 border border-violet-500/35 text-[10px] font-extrabold uppercase text-violet-600 dark:text-violet-400">
                    <ShoppingBag className="w-2.5 h-2.5" />
                    Parcel
                  </span>
                ) : isCounter ? (
                  <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/35 text-[10px] font-extrabold uppercase text-amber-600 dark:text-amber-400">
                    <Zap className="w-2.5 h-2.5" />
                    Counter
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-blue-500/15 border border-blue-500/35 text-[10px] font-extrabold uppercase text-[#2563eb] dark:text-blue-400">
                    <Utensils className="w-2.5 h-2.5" />
                    Dine-In
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2 text-[10px] text-slate-400 flex-wrap mt-0.5">
                <span className="flex items-center gap-0.5 truncate">
                  <User className="w-2.5 h-2.5 text-slate-500 shrink-0" />
                  <span className="truncate">{customer_name || "Guest"}</span>
                </span>
                <span className="flex items-center gap-0.5 truncate">
                  <MapPin className="w-2.5 h-2.5 text-slate-500 shrink-0" />
                  <span className="truncate">{table?.table_name}</span>
                </span>
              </div>
            </div>
          </div>

          {/* Timer or Completed Status */}
          {status === "Served" ? (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-teal-500/15 border border-teal-500/30 text-teal-400 text-[10px] font-bold font-mono">
              <CheckCircle2 className="w-3 h-3" />
              Served
            </span>
          ) : (round.approved_at || round.locked_at || round.created_at) ? (
            <KitchenTimer
              startTime={round.approved_at || round.locked_at || round.created_at || ""}
              warningThresholdMinutes={15}
              dangerThresholdMinutes={25}
            />
          ) : null}
        </div>
      </div>

      {/* Items List */}
      <div className="p-3">
        <div className="space-y-1.5">
          {round.items.map((item) => (
            <div
              key={item.id}
              className="flex items-center justify-between py-0.5"
            >
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-6 h-6 rounded-lg bg-orange-500/15 border border-orange-500/25 flex items-center justify-center text-xs font-bold font-mono text-orange-400 shrink-0">
                  {item.quantity}
                </span>
                <span className="text-sm font-semibold text-slate-100 truncate">
                  {item.item_name}
                </span>
              </div>
              {item.item_notes && (
                <span className="text-[10px] text-amber-400/90 italic shrink-0 ml-2 bg-amber-500/10 px-2 py-0.5 rounded border border-amber-500/20">
                  <span className="font-semibold text-amber-300 not-italic mr-1">Note:</span>
                  {item.item_notes}
                </span>
              )}
            </div>
          ))}
        </div>

        {/* Special Instructions */}
        {round.special_instructions && (
          <div className="mt-3 p-2 rounded-lg bg-amber-500/10 border border-amber-500/20 flex items-start gap-1.5">
            <StickyNote className="w-3 h-3 text-amber-400 shrink-0 mt-0.5" />
            <p className="text-xs text-amber-300 font-medium">
              {round.special_instructions}
            </p>
          </div>
        )}
      </div>

      {/* Action Button */}
      {getActionButton() && (
        <div className="p-3 pt-0">
          {getActionButton()}
        </div>
      )}
    </div>
  );
}