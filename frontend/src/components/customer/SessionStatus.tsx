import React from "react";
import { clsx } from "clsx";
import { useAppSelector } from "../../store/hooks";
import Badge from "../common/Badge";
import { SESSION_STATUS_COLORS } from "../../utils/constants";
import { formatTime, formatElapsedTime, getMinutesElapsed, formatCurrency } from "../../utils/formatters";
import { useGlobalTimezone } from "../../hooks/useGlobalTimezone";
import {
  Clock, Hash, User, Phone, Receipt,
  CalendarDays, MapPin,
} from "lucide-react";

interface SessionStatusProps {
  compact?: boolean;
  className?: string;
}

export default function SessionStatus({
  compact = false,
  className,
}: SessionStatusProps) {
  useGlobalTimezone();
  const session = useAppSelector((state) => state.session.currentSession);

  if (!session) return null;

  const elapsed = getMinutesElapsed(session.opened_at);
  const statusColor =
    SESSION_STATUS_COLORS[session.status] ||
    SESSION_STATUS_COLORS.Active;

  if (compact) {
    return (
      <div
        className={clsx(
          "flex items-center gap-3 p-3 rounded-xl bg-slate-800/40 border border-slate-700/30",
          className
        )}
      >
        <div
          className={clsx(
            "w-2 h-2 rounded-full",
            session.status === "Active"
              ? "bg-emerald-400 animate-pulse"
              : "bg-slate-400"
          )}
        />
        <div className="flex-1 min-w-0">
          <p className="text-xs font-medium text-slate-300 truncate">
            {session.table_name} · {session.session_code}
          </p>
        </div>
        <Badge
          variant={
            session.payment_status === "Completed"
              ? "success"
              : session.status === "Active"
                ? "success"
                : session.status === "Billed"
                  ? "warning"
                  : "default"
          }
          size="xs"
        >
          {session.payment_status === "Completed" ? "Paid" : session.status}
        </Badge>
      </div>
    );
  }

  return (
    <div
      className={clsx(
        "bg-slate-800/50 border border-slate-700/40 rounded-2xl p-4 space-y-3",
        className
      )}
    >
      {/* Header */}
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-bold text-slate-200">
          Session Details
        </h3>
        <Badge
          variant={
            session.payment_status === "Completed"
              ? "success"
              : session.status === "Active"
                ? "success"
                : session.status === "Billed"
                  ? "warning"
                  : session.status === "Closed"
                    ? "default"
                    : "info"
          }
          size="sm"
          dot
          dotPulse={session.status === "Active"}
        >
          {session.payment_status === "Completed" ? "Paid" : session.status}
        </Badge>
      </div>

      {/* Details Grid */}
      <div className="grid grid-cols-2 gap-2">
        <DetailRow
          icon={<Hash className="w-3 h-3" />}
          label="Session"
          value={session.session_code}
        />
        <DetailRow
          icon={<MapPin className="w-3 h-3" />}
          label="Table"
          value={session.table_name}
        />
        <DetailRow
          icon={<User className="w-3 h-3" />}
          label="Customer"
          value={session.customer_name}
        />
        <DetailRow
          icon={<Phone className="w-3 h-3" />}
          label="Phone"
          value={session.customer_phone}
        />
        <DetailRow
          icon={<Clock className="w-3 h-3" />}
          label="Started"
          value={formatTime(session.opened_at)}
        />
        <DetailRow
          icon={<CalendarDays className="w-3 h-3" />}
          label="Duration"
          value={formatElapsedTime(elapsed)}
        />
      </div>

      {/* Running Total */}
      {session.grand_total > 0 && (
        <div className="flex items-center justify-between pt-3 border-t border-slate-700/30">
          <div className="flex items-center gap-1.5 text-xs text-slate-400">
            <Receipt className="w-3 h-3" />
            Running Total
          </div>
          <span className="text-sm font-bold text-orange-400">
            {formatCurrency(session.grand_total)}
          </span>
        </div>
      )}
    </div>
  );
}

function DetailRow({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
}) {
  return (
    <div className="flex items-center gap-2">
      <span className="text-slate-600 shrink-0">{icon}</span>
      <div className="min-w-0">
        <p className="text-[10px] text-slate-600 leading-none">{label}</p>
        <p className="text-xs text-slate-300 font-medium truncate">
          {value}
        </p>
      </div>
    </div>
  );
}