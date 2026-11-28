import { useState, useMemo } from "react";
import Modal from "../common/Modal";
import type { PosTableInfo } from "../../api/posApi";
import {
  reservePosTable,
  cancelPosTableReservation,
  checkInPosTableReservation,
} from "../../api/posApi";
import { formatCurrency, getReservationOverdueMinutes } from "../../utils/formatters";
import { emitLiveEvent } from "../../utils/liveSync";
import {
  Search,
  X,
  Check,
  Users,
  Calendar,
  Plus,
  Minus,
  Clock,
} from "lucide-react";
import { clsx } from "clsx";
import toast from "react-hot-toast";

interface PosTableListModalProps {
  isOpen: boolean;
  onClose: () => void;
  tables: PosTableInfo[];
  selectedTableId?: string | null;
  onSelectTable: (tableId: string | null, pax?: number) => void;
  onResumeOccupiedTable?: (tableId: string) => void;
  onRefreshTables?: () => void;
  onCheckInReservation?: (table: PosTableInfo) => void;
}

type TableFilter = "all" | "available" | "occupied" | "reserved";

export const getTableActiveSession = (t: PosTableInfo) => {
  return (
    t.current_session ||
    (t.active_sessions && t.active_sessions[0]) ||
    (t.active_diners && (t.active_diners[0] as any)) ||
    null
  );
};

export const getTableCapacity = (t: PosTableInfo): number => {
  return Math.max(1, Number(t.capacity) || 4);
};

export const getTableOccupiedSeats = (t: PosTableInfo): number => {
  if (typeof t.occupied_seats === "number") {
    return t.occupied_seats;
  }
  if (t.active_diners && t.active_diners.length > 0) {
    return t.active_diners.reduce((acc: number, d: any) => acc + (Number(d.guest_count) || 1), 0);
  }
  if (t.current_session || t.current_session_id) {
    return getTableCapacity(t);
  }
  return 0;
};

export const getTableFreeSeats = (t: PosTableInfo): number => {
  if (typeof t.free_seats === "number") {
    return t.free_seats;
  }
  const cap = getTableCapacity(t);
  const occ = getTableOccupiedSeats(t);
  return Math.max(0, cap - occ);
};

export const isTableOccupied = (t: PosTableInfo): boolean => {
  return getTableOccupiedSeats(t) > 0 || ["Occupied", "Ordering", "Serving", "Billing"].includes(t.status);
};

export const isTablePaidBooked = (t: PosTableInfo): boolean => {
  if (t.is_paid_booked) return true;
  const sess = getTableActiveSession(t);
  if (sess?.payment_status === "Completed") return true;
  if (t.active_diners && t.active_diners.length > 0) {
    return t.active_diners.every((d: any) => d.payment_status === "Completed");
  }
  return false;
};

export default function PosTableListModal({
  isOpen,
  onClose,
  tables,
  selectedTableId,
  onSelectTable,
  onResumeOccupiedTable,
  onRefreshTables,
  onCheckInReservation,
}: PosTableListModalProps) {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<TableFilter>("all");
  const [highlightedId, setHighlightedId] = useState<string | null>(selectedTableId || null);
  const [pax, setPax] = useState<number>(2);

  // Reservation Form Modal state
  const [showReserveForm, setShowReserveForm] = useState(false);
  const [reserveTableId, setReserveTableId] = useState<string>("");
  const [resName, setResName] = useState("");
  const [resPhone, setResPhone] = useState("");
  const [resPax, setResPax] = useState<number>(2);
  const [resTime, setResTime] = useState("");
  const [resNotes, setResNotes] = useState("");
  const [isSubmittingReservation, setIsSubmittingReservation] = useState(false);

  // Filtered tables calculation
  const filteredTables = useMemo(() => {
    let list = tables;

    if (filter === "available") {
      list = list.filter((t) => {
        const free = getTableFreeSeats(t);
        return free > 0 && t.status !== "Reserved" && t.status !== "Inactive";
      });
    } else if (filter === "occupied") {
      list = list.filter((t) => getTableOccupiedSeats(t) > 0 && t.status !== "Reserved");
    } else if (filter === "reserved") {
      list = list.filter((t) => t.status === "Reserved");
    }

    const q = search.trim().toLowerCase();
    if (q) {
      list = list.filter(
        (t) =>
          t.table_name.toLowerCase().includes(q) ||
          String(t.capacity).includes(q) ||
          (t.location && t.location.toLowerCase().includes(q)) ||
          (t.reservation_name && t.reservation_name.toLowerCase().includes(q)) ||
          (t.reservation_phone && t.reservation_phone.includes(q))
      );
    }

    return list;
  }, [tables, filter, search]);

  const counts = useMemo(() => {
    const total = tables.length;
    const reserved = tables.filter((t) => t.status === "Reserved").length;
    const occupied = tables.filter((t) => getTableOccupiedSeats(t) > 0 && t.status !== "Reserved").length;
    const available = tables.filter((t) => {
      const free = getTableFreeSeats(t);
      return free > 0 && t.status !== "Reserved" && t.status !== "Inactive";
    }).length;
    return { total, available, occupied, reserved };
  }, [tables]);

  const selectedTable = useMemo(() => {
    return tables.find((t) => t.id === highlightedId) || null;
  }, [tables, highlightedId]);

  const handleCardClick = (t: PosTableInfo) => {
    if (t.status === "Reserved") {
      // Don't select reserved table directly for a random new order
      return;
    }

    const free = getTableFreeSeats(t);
    const cap = getTableCapacity(t);
    const activeSess = getTableActiveSession(t);

    if (activeSess && onResumeOccupiedTable) {
      // Table already has an active order -> resume existing order (for Round 2 KOT / Bill settlement)
      onResumeOccupiedTable(t.id);
      onClose();
      return;
    }

    setHighlightedId(t.id);
    // Default pax to current pax or clamp to remaining free seats
    setPax((prev) => Math.min(Math.max(1, prev || 2), free || cap));
  };

  const handleConfirmSelect = () => {
    if (!highlightedId) {
      toast.error("Please select a table first");
      return;
    }
    onSelectTable(highlightedId, pax);
    onClose();
  };

  // Open reservation form for a specific table or general
  const handleOpenReserveModal = (t?: PosTableInfo) => {
    if (t) {
      setReserveTableId(t.id);
      setResPax(Math.max(1, t.capacity || 2));
    } else {
      const firstAvailable = tables.find((tbl) => tbl.status === "Available");
      setReserveTableId(firstAvailable ? firstAvailable.id : tables[0]?.id || "");
      setResPax(2);
    }
    setResName("");
    setResPhone("");
    setResTime(
      new Date().toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", hour12: true })
    );
    setResNotes("");
    setShowReserveForm(true);
  };

  // Submit reservation
  const handleSubmitReservation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reserveTableId) {
      toast.error("Please choose a table to reserve");
      return;
    }
    if (!resName.trim()) {
      toast.error("Guest name is required for reservation");
      return;
    }

    setIsSubmittingReservation(true);
    try {
      await reservePosTable(reserveTableId, {
        reservation_name: resName.trim(),
        reservation_phone: resPhone.trim() || undefined,
        reservation_pax: resPax > 0 ? resPax : undefined,
        reservation_time: resTime.trim() || undefined,
        reservation_notes: resNotes.trim() || undefined,
      });

      toast.success(`Table reserved for ${resName}!`);
      setShowReserveForm(false);
      onRefreshTables?.();
      emitLiveEvent("TABLES_UPDATED", { tableId: reserveTableId });
    } catch (err: any) {
      toast.error(err?.message || "Failed to reserve table");
    } finally {
      setIsSubmittingReservation(false);
    }
  };

  // Cancel reservation
  const handleCancelReservation = async (tableId: string, tableName: string) => {
    if (!window.confirm(`Cancel reservation for ${tableName}? This will make the table Available.`)) {
      return;
    }
    try {
      await cancelPosTableReservation(tableId);
      toast.success(`Reservation for ${tableName} cancelled`);
      onRefreshTables?.();
      emitLiveEvent("TABLES_UPDATED", { tableId });
    } catch (err: any) {
      toast.error(err?.message || "Failed to cancel reservation");
    }
  };

  // Check-In reserved guest
  const handleCheckIn = async (table: PosTableInfo) => {
    try {
      await checkInPosTableReservation(table.id);
      toast.success(`Guest ${table.reservation_name || "Guest"} checked in!`);
      if (onCheckInReservation) {
        onCheckInReservation(table);
      } else {
        onSelectTable(table.id, table.reservation_pax || getTableCapacity(table));
      }
      onClose();
      onRefreshTables?.();
      emitLiveEvent("TABLES_UPDATED", { tableId: table.id });
    } catch (err: any) {
      toast.error(err?.message || "Failed to check in reservation");
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Select Table (Dine-In)"
      description="Choose table to start new order, allocate seats (Pax), or manage reservations"
      size="full"
      className="max-w-4xl"
    >
      <div className="space-y-4 py-1">
        {/* Controls Row: Status Filters + Reserve Button + Search */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Status Pills */}
          <div className="inline-flex items-center p-1 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700/80 gap-1 overflow-x-auto max-w-full">
            {(
              [
                { id: "all" as TableFilter, label: "All", count: counts.total },
                { id: "available" as TableFilter, label: "Available", count: counts.available },
                { id: "occupied" as TableFilter, label: "Occupied", count: counts.occupied },
                { id: "reserved" as TableFilter, label: "Reserved", count: counts.reserved },
              ]
            ).map((f) => {
              const isActive = filter === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFilter(f.id)}
                  className={clsx(
                    "px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer whitespace-nowrap flex items-center gap-1.5",
                    isActive
                      ? "bg-blue-600 text-white shadow-xs"
                      : "text-[#334155] dark:text-slate-300 hover:text-[#0f172a] dark:hover:text-white hover:bg-white dark:hover:bg-slate-700/80 hover:shadow-2xs"
                  )}
                >
                  <span>{f.label}</span>
                  <span
                    className={clsx(
                      "px-1.5 py-0.2 rounded-full text-[10px] font-extrabold",
                      isActive
                        ? "bg-white/20 text-white"
                        : "bg-slate-200 dark:bg-slate-700 text-[#0f172a] dark:text-slate-200"
                    )}
                  >
                    {f.count}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2.5 w-full sm:w-auto">
            {/* Reserve Table Button */}
            <button
              type="button"
              onClick={() => handleOpenReserveModal()}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 active:scale-95 text-white text-xs font-bold transition-all shadow-xs hover:shadow cursor-pointer shrink-0"
            >
              <Calendar className="w-3.5 h-3.5" />
              <span>+ Reserve Table</span>
            </button>

            {/* Search Box */}
            <div className="relative flex-1 sm:w-56">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search table or guest..."
                className="w-full h-9 pl-9 pr-8 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs text-[#0f172a] dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-blue-500 focus:bg-white dark:focus:bg-slate-800 shadow-2xs transition-colors"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch("")}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Inline Reservation Form Drawer */}
        {showReserveForm && (
          <form
            onSubmit={handleSubmitReservation}
            className="p-4 rounded-2xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-800/60 shadow-sm space-y-3 transition-all"
          >
            <div className="flex items-center justify-between pb-2 border-b border-amber-200 dark:border-amber-800/50">
              <div className="flex items-center gap-2">
                <Calendar className="w-4 h-4 text-amber-700 dark:text-amber-400" />
                <span className="text-xs font-black text-amber-900 dark:text-amber-200 uppercase tracking-wide">
                  Reserve Table For Guest
                </span>
              </div>
              <button
                type="button"
                onClick={() => setShowReserveForm(false)}
                className="text-amber-700 dark:text-amber-400 hover:text-amber-950 text-xs font-bold cursor-pointer"
              >
                ✕ Cancel
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
              {/* Table Selector */}
              <div>
                <label className="block text-[11px] font-bold text-[#334155] dark:text-slate-200 mb-1">
                  Table <span className="text-rose-500">*</span>
                </label>
                <select
                  value={reserveTableId}
                  onChange={(e) => setReserveTableId(e.target.value)}
                  className="w-full h-8 px-2.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 text-xs font-semibold text-[#0f172a] dark:text-white focus:outline-none focus:border-amber-500 focus:ring-1 focus:ring-amber-500/20"
                  required
                >
                  {tables
                    .filter((t) => t.status === "Available" || t.id === reserveTableId)
                    .map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.table_name} ({t.capacity} Seats / Pax)
                      </option>
                    ))}
                </select>
              </div>

              {/* Guest Name */}
              <div>
                <label className="block text-[11px] font-bold text-[#334155] dark:text-slate-200 mb-1">
                  Guest Name <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  value={resName}
                  onChange={(e) => setResName(e.target.value)}
                  placeholder="e.g. Akshay Sharma"
                  className="w-full h-8 px-2.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 text-xs font-medium text-[#0f172a] dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-amber-500 focus:ring-1 focus:ring-amber-500/20"
                  required
                />
              </div>

              {/* Guest Phone */}
              <div>
                <label className="block text-[11px] font-bold text-[#334155] dark:text-slate-200 mb-1">
                  Phone (Optional)
                </label>
                <input
                  type="tel"
                  value={resPhone}
                  onChange={(e) => setResPhone(e.target.value.replace(/\D/g, "").slice(0, 10))}
                  placeholder="10-digit mobile"
                  className="w-full h-8 px-2.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 text-xs font-medium text-[#0f172a] dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-amber-500 focus:ring-1 focus:ring-amber-500/20"
                />
              </div>

              {/* Pax & Time */}
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-bold text-[#334155] dark:text-slate-200 mb-1">
                    Guests (Pax)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={20}
                    value={resPax}
                    onChange={(e) => setResPax(Math.max(1, parseInt(e.target.value, 10) || 1))}
                    className="w-full h-8 px-2.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 text-xs font-bold text-[#0f172a] dark:text-white text-center focus:outline-none focus:border-amber-500 focus:ring-1 focus:ring-amber-500/20"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#334155] dark:text-slate-200 mb-1">
                    Time
                  </label>
                  <input
                    type="text"
                    value={resTime}
                    onChange={(e) => setResTime(e.target.value)}
                    placeholder="e.g. 07:30 PM"
                    className="w-full h-8 px-2.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 text-xs font-medium text-[#0f172a] dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-amber-500 focus:ring-1 focus:ring-amber-500/20"
                  />
                </div>
              </div>
            </div>

            {/* Notes */}
            <div className="flex items-center gap-3">
              <input
                type="text"
                value={resNotes}
                onChange={(e) => setResNotes(e.target.value)}
                placeholder="Special notes / seating instructions (optional)..."
                className="flex-1 h-8 px-2.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 text-xs font-medium text-[#0f172a] dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-amber-500 focus:ring-1 focus:ring-amber-500/20"
              />
              <button
                type="submit"
                disabled={isSubmittingReservation}
                className="px-5 h-8 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold cursor-pointer transition-all shadow-xs shrink-0"
              >
                {isSubmittingReservation ? "Reserving..." : "Confirm Reservation"}
              </button>
            </div>
          </form>
        )}

        {/* Tables Grid */}
        <div className="max-h-[58vh] overflow-y-auto pr-1 scrollbar-thin">
          {filteredTables.length === 0 ? (
            <div className="py-16 text-center text-xs font-semibold text-slate-400">
              No tables match your filter criteria.
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3.5">
              {filteredTables.map((t) => {
                const cap = getTableCapacity(t);
                const occ = getTableOccupiedSeats(t);
                const free = getTableFreeSeats(t);
                const isReserved = t.status === "Reserved";
                const isPaidBooked = isTablePaidBooked(t);
                const isFull = occ >= cap;
                const isPartial = occ > 0 && occ < cap;
                const isSelected = highlightedId === t.id && !isReserved;
                const activeSess = getTableActiveSession(t);

                const amount =
                  t.consolidated_grand_total ??
                  t.table_total_amount ??
                  activeSess?.grand_total ??
                  0;

                // Color schemes based on exact state
                const cardBorderBg = isSelected
                  ? "bg-blue-50/90 dark:bg-blue-950/50 border-2 border-blue-600 dark:border-blue-500 ring-4 ring-blue-500/20 shadow-lg -translate-y-1"
                  : isReserved
                    ? "bg-amber-50/60 dark:bg-amber-950/25 border border-amber-300 dark:border-amber-700/80 hover:border-amber-500 hover:shadow-lg hover:shadow-amber-500/15 hover:-translate-y-1 hover:bg-amber-50 dark:hover:bg-amber-950/40"
                    : isPaidBooked
                      ? "bg-violet-50/60 dark:bg-violet-950/25 border border-violet-300 dark:border-violet-700/80 hover:border-violet-500 hover:shadow-lg hover:shadow-violet-500/15 hover:-translate-y-1 hover:bg-violet-50 dark:hover:bg-violet-950/40"
                      : isFull
                        ? "bg-rose-50/50 dark:bg-rose-950/25 border border-rose-300 dark:border-rose-700/80 hover:border-rose-500 hover:shadow-lg hover:shadow-rose-500/15 hover:-translate-y-1 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                        : isPartial
                          ? "bg-sky-50/50 dark:bg-sky-950/25 border border-sky-300 dark:border-sky-700/80 hover:border-sky-500 hover:shadow-lg hover:shadow-sky-500/15 hover:-translate-y-1 hover:bg-sky-50 dark:hover:bg-sky-950/40"
                          : "bg-white dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700/80 hover:border-emerald-500 dark:hover:border-emerald-400 hover:shadow-lg hover:shadow-emerald-500/15 hover:-translate-y-1 hover:bg-emerald-50/25 dark:hover:bg-slate-800";

                return (
                  <div
                    key={t.id}
                    onClick={() => handleCardClick(t)}
                    className={clsx(
                      "relative rounded-2xl p-4 border transition-all duration-200 ease-out select-none flex flex-col justify-between min-h-[155px] cursor-pointer group shadow-2xs",
                      cardBorderBg
                    )}
                  >
                    {/* Header: Table Name + Status Badge */}
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <h4
                          className="text-base font-extrabold text-[#0f172a] dark:text-white group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors truncate"
                          title={t.table_name}
                        >
                          {t.table_name}
                        </h4>
                        {t.location && (
                          <p className="text-[11px] text-[#64748b] dark:text-slate-400 font-medium truncate mt-0.5">
                            {t.location}
                          </p>
                        )}
                      </div>

                      {/* Status Dot / Pill */}
                      {isReserved ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-900 border border-amber-300 dark:bg-amber-950/70 dark:text-amber-300 dark:border-amber-700 shrink-0">
                          <Calendar className="w-3 h-3" />
                          Reserved
                        </span>
                      ) : isPaidBooked ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-violet-100 text-violet-900 border border-violet-300 dark:bg-violet-950/70 dark:text-violet-300 dark:border-violet-700 shrink-0">
                          <Check className="w-3 h-3" />
                          Paid
                        </span>
                      ) : isFull ? (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-rose-100 text-rose-900 border border-rose-300 dark:bg-rose-950/70 dark:text-rose-300 dark:border-rose-700 shrink-0">
                          <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
                          Booked
                        </span>
                      ) : isPartial ? (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-sky-100 text-sky-900 border border-sky-300 dark:bg-sky-950/70 dark:text-sky-300 dark:border-sky-700 shrink-0">
                          <span className="w-1.5 h-1.5 rounded-full bg-sky-500" />
                          {free} Free
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-300/80 dark:bg-emerald-950/70 dark:text-emerald-300 dark:border-emerald-700 shrink-0">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                          Available
                        </span>
                      )}
                    </div>

                    {/* Middle Details */}
                    {isReserved ? (() => {
                      const overdueMins = getReservationOverdueMinutes(t.reservation_time);
                      return (
                        /* Reserved Table Details */
                        <div className="my-2 p-2.5 rounded-xl bg-amber-100/70 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/40 text-xs text-amber-950 dark:text-amber-200 space-y-0.5">
                          <div className="flex items-center justify-between font-bold">
                            <span className="truncate">{t.reservation_name || "Guest"}</span>
                            <span className="shrink-0">{t.reservation_pax || cap} Pax</span>
                          </div>
                          <div className="flex items-center justify-between text-[11px] text-amber-900/80 dark:text-amber-400">
                            <span>{t.reservation_time || "Today"}</span>
                            {t.reservation_phone && <span>{t.reservation_phone}</span>}
                          </div>
                          {overdueMins > 15 && (
                            <div className="flex items-center gap-1 text-[10px] font-bold text-rose-700 dark:text-rose-400 bg-rose-100/90 dark:bg-rose-950/70 px-2 py-0.5 rounded-md mt-1">
                              <Clock className="w-3 h-3 shrink-0" />
                              <span>Overdue ({overdueMins}m past time)</span>
                            </div>
                          )}
                        </div>
                      );
                    })() : (
                      /* Seating & Occupancy Metrics */
                      <div className="my-2 space-y-1.5">
                        <div className="flex items-center justify-between text-xs font-semibold">
                          <span className="flex items-center gap-1 text-[#475569] dark:text-slate-300 font-semibold">
                            <Users className="w-3.5 h-3.5" />
                            <span>{cap} Seats</span>
                          </span>
                          <span
                            className={clsx(
                              "text-[11px] font-bold tabular-nums",
                              isFull
                                ? "text-rose-700 dark:text-rose-400"
                                : isPartial
                                  ? "text-sky-700 dark:text-sky-400"
                                  : "text-emerald-700 dark:text-emerald-400"
                            )}
                          >
                            {occ > 0 ? `${occ}/${cap} Occupied (${free} Free)` : `All ${cap} Free`}
                          </span>
                        </div>

                        {/* Visual Seat Fill Progress Bar */}
                        <div className="w-full h-1.5 bg-slate-100 dark:bg-slate-700 rounded-full overflow-hidden">
                          <div
                            className={clsx(
                              "h-full rounded-full transition-all duration-300",
                              isPaidBooked
                                ? "bg-violet-600"
                                : isFull
                                  ? "bg-rose-500"
                                  : isPartial
                                    ? "bg-sky-500"
                                    : "bg-emerald-500"
                            )}
                            style={{ width: `${Math.min(100, Math.round((occ / cap) * 100))}%` }}
                          />
                        </div>

                        {/* Diner Summary or Running Amount */}
                        <div className="flex items-center justify-between text-[11px] pt-0.5 font-medium">
                          {occ > 0 ? (
                            <>
                              <span className="text-[#64748b] dark:text-slate-400 truncate">
                                {t.active_diner_count ? `${t.active_diner_count} group(s)` : "Active Order"}
                              </span>
                              {amount > 0 && (
                                <span className="font-extrabold text-[#0f172a] dark:text-white tabular-nums">
                                  {formatCurrency(amount)}
                                </span>
                              )}
                            </>
                          ) : (
                            <span className="text-emerald-700 dark:text-emerald-400 font-semibold text-[11px]">
                              Ready for walk-in
                            </span>
                          )}
                        </div>
                      </div>
                    )}

                    {/* Footer / Action Buttons */}
                    <div className="pt-2 border-t border-slate-100 dark:border-slate-700/60 flex items-center justify-between gap-1.5 text-xs">
                      {isReserved ? (
                        /* Check-In and Cancel Reservation buttons */
                        <div className="flex items-center gap-1.5 w-full">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleCheckIn(t);
                            }}
                            className="flex-1 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white font-bold text-xs text-center transition-all cursor-pointer shadow-xs hover:shadow"
                          >
                            Check-In
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleCancelReservation(t.id, t.table_name);
                            }}
                            className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-rose-300 dark:border-rose-700 hover:bg-rose-50 dark:hover:bg-rose-950/30 active:scale-95 text-rose-600 dark:text-rose-400 font-bold text-xs transition-all cursor-pointer shadow-2xs hover:shadow-xs"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : activeSess ? (
                        /* Table with Active Session: View / Resume Bill */
                        <div className="flex items-center justify-between w-full">
                          <span className="text-[11px] font-bold text-rose-700 dark:text-rose-400">
                            {isFull ? "Booked" : "Active Order"}
                          </span>
                          <span className="text-[11px] font-bold text-blue-600 dark:text-blue-400 hover:underline">
                            View / Add Items →
                          </span>
                        </div>
                      ) : isPartial ? (
                        /* Partial Table: Option to seat on remaining seats */
                        <div className="flex items-center justify-between w-full">
                          <span className="text-[11px] font-bold text-sky-700 dark:text-sky-400">
                            {free} Free
                          </span>
                          <span className="text-[11px] font-bold text-blue-600 dark:text-blue-400 group-hover:underline">
                            Seat More →
                          </span>
                        </div>
                      ) : (
                        /* Completely Available Table: Quick Reserve or Select */
                        <div className="flex items-center justify-between w-full">
                          <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400 group-hover:translate-x-0.5 transition-transform inline-flex items-center gap-1">
                            {isSelected ? "✓ Selected" : "Click to select"}
                          </span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleOpenReserveModal(t);
                            }}
                            title="Reserve this table"
                            className="text-[11px] font-bold text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/60 hover:bg-amber-100 dark:hover:bg-amber-900/60 border border-amber-300/80 dark:border-amber-700/80 px-2.5 py-1 rounded-lg transition-all active:scale-95 cursor-pointer shadow-2xs hover:shadow-xs"
                          >
                            + Reserve
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Modal Footer: Pax Adjustment & Table Selection Confirmation */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-3.5 border-t border-slate-200 dark:border-slate-800">
          {/* Seating Pax Selector for Chosen Table */}
          {selectedTable ? (
            <div className="flex items-center gap-2.5">
              <span className="text-xs font-bold text-[#334155] dark:text-slate-200">
                Guests for {selectedTable.table_name}:
              </span>
              <div className="inline-flex items-center rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 shadow-2xs p-0.5">
                <button
                  type="button"
                  onClick={() => setPax((p) => Math.max(1, p - 1))}
                  className="w-7 h-7 rounded-lg flex items-center justify-center text-slate-700 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-700 cursor-pointer transition-all active:scale-90"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <span className="w-8 text-center text-xs font-black text-blue-600 dark:text-blue-400">
                  {pax}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setPax((p) => Math.min(getTableFreeSeats(selectedTable) || getTableCapacity(selectedTable), p + 1))
                  }
                  className="w-7 h-7 rounded-lg flex items-center justify-center text-slate-700 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-700 cursor-pointer transition-all active:scale-90"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
              <span className="text-[11px] font-semibold text-[#64748b] dark:text-slate-400">
                (Max {getTableFreeSeats(selectedTable)} free seats)
              </span>
            </div>
          ) : (
            <span className="text-xs text-[#64748b] dark:text-slate-400 font-medium">
              Click on an available table to select and allocate seats
            </span>
          )}

          <div className="flex items-center gap-2.5 ml-auto">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-bold text-[#334155] dark:text-slate-300 hover:text-[#0f172a] dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer transition-all active:scale-95"
            >
              Cancel
            </button>

            <button
              type="button"
              onClick={handleConfirmSelect}
              disabled={!highlightedId}
              className={clsx(
                "inline-flex items-center gap-1.5 px-6 py-2.5 rounded-xl text-xs font-bold transition-all",
                highlightedId
                  ? "bg-blue-600 hover:bg-blue-700 active:scale-95 text-white cursor-pointer shadow-md hover:shadow-lg"
                  : "bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-400 dark:text-slate-500 cursor-not-allowed"
              )}
            >
              <Check className="w-4 h-4" />
              <span>
                {selectedTable
                  ? `Select ${selectedTable.table_name} (${pax} Pax)`
                  : "Select Table"}
              </span>
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
