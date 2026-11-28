import React, { useState, useEffect, useCallback } from "react";
import {
  Clock,
  History,
  Trash2,
  Calendar,
  Utensils,
  ChevronDown,
  ChevronUp,
  Receipt,
  CheckCircle2,
  ArrowRight,
  AlertCircle,
  Phone,
  RefreshCw,
} from "lucide-react";
import Modal from "../common/Modal";
import Button from "../common/Button";
import toast from "react-hot-toast";
import {
  getCustomerOrderHistory,
  deleteCustomerOrderHistory,
  clearCustomerOrderHistory,
} from "../../api/sessionApi";
import type {
  CustomerOrderHistoryResponse,
  CustomerOrderHistoryRecord,
} from "../../types/session";
import { formatCurrency, formatDateTime } from "../../utils/formatters";
import { clsx } from "clsx";
import { useNavigate } from "react-router-dom";

interface CustomerOrderHistoryModalProps {
  isOpen: boolean;
  onClose: () => void;
  phone?: string;
  tableId?: string;
  onSelectActiveSession?: (sessionId: string, tableId: string) => void;
}

export default function CustomerOrderHistoryModal({
  isOpen,
  onClose,
  phone: initialPhone,
  tableId,
  onSelectActiveSession,
}: CustomerOrderHistoryModalProps) {
  const navigate = useNavigate();
  const [phone, setPhone] = useState(initialPhone || "");
  const [data, setData] = useState<CustomerOrderHistoryResponse | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [expandedOrders, setExpandedOrders] = useState<Record<string, boolean>>({});
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [isClearingAll, setIsClearingAll] = useState(false);

  // Sync initialPhone when opened
  useEffect(() => {
    if (initialPhone) {
      setPhone(initialPhone);
    } else {
      const saved = localStorage.getItem("rms_last_customer_phone");
      if (saved) setPhone(saved);
    }
  }, [initialPhone, isOpen]);

  const fetchHistory = useCallback(async (targetPhone: string) => {
    if (!targetPhone || targetPhone.length !== 10) return;
    setIsLoading(true);
    try {
      const res = await getCustomerOrderHistory(targetPhone);
      setData(res);
      // Auto-expand the active session or the first past order
      if (res.active_session?.id) {
        setExpandedOrders((prev) => ({ ...prev, [res.active_session!.id]: true }));
      } else if (res.history?.length > 0) {
        setExpandedOrders((prev) => ({ ...prev, [res.history[0].id]: true }));
      }
    } catch (err: any) {
      toast.error(err?.message || "Failed to load order history");
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isOpen && phone.length === 10) {
      fetchHistory(phone);
    }
  }, [isOpen, phone, fetchHistory]);

  const toggleExpand = (orderId: string) => {
    setExpandedOrders((prev) => ({ ...prev, [orderId]: !prev[orderId] }));
  };

  const handleDeleteOrder = async (orderId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!phone) return;
    if (!window.confirm("Do you want to delete this order from your history?")) return;

    setDeletingId(orderId);
    try {
      const success = await deleteCustomerOrderHistory(orderId, phone);
      if (success) {
        toast.success("Order removed from your history");
        setData((prev) => {
          if (!prev) return null;
          return {
            ...prev,
            history: prev.history.filter((h) => h.id !== orderId && h.session_code !== orderId),
          };
        });
      } else {
        toast.error("Could not remove order from history");
      }
    } catch (err: any) {
      toast.error(err?.message || "Failed to delete order history");
    } finally {
      setDeletingId(null);
    }
  };

  const handleClearAll = async () => {
    if (!phone) return;
    if (
      !window.confirm(
        "Are you sure you want to clear all your past completed orders from your history?"
      )
    ) {
      return;
    }

    setIsClearingAll(true);
    try {
      const cleared = await clearCustomerOrderHistory(phone);
      if (cleared) {
        toast.success("All past orders cleared");
        setData((prev) => (prev ? { ...prev, history: [] } : null));
      }
    } catch (err: any) {
      toast.error(err?.message || "Failed to clear order history");
    } finally {
      setIsClearingAll(false);
    }
  };

  const handleResumeActive = (targetTableId: string) => {
    onClose();
    if (onSelectActiveSession && data?.active_session?.id) {
      onSelectActiveSession(data.active_session.id, targetTableId);
    } else {
      navigate(`/table/${targetTableId}/menu`);
    }
  };

  const pastOrders = data?.history.filter((h) => !h.is_active) || [];

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      size="lg"
      title="My Order History"
      showCloseButton
      contentClassName="p-0 bg-slate-900 border border-slate-700/80 rounded-2xl shadow-2xl overflow-hidden"
    >
      <div className="flex flex-col max-h-[80vh]">
        {/* Top Info Banner */}
        <div className="px-5 py-3.5 bg-slate-800/80 border-b border-slate-700/60 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-orange-500/20 border border-orange-500/30 flex items-center justify-center text-orange-400">
              <Phone className="w-4 h-4" />
            </div>
            <div>
              <p className="text-xs font-semibold text-slate-200">
                Customer Mobile: <span className="text-orange-400 font-mono font-bold">+91 {phone || "N/A"}</span>
              </p>
              <p className="text-[11px] text-slate-400">
                {pastOrders.length} past visit{pastOrders.length !== 1 ? "s" : ""} recorded
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => fetchHistory(phone)}
            disabled={isLoading || phone.length !== 10}
            className="p-1.5 rounded-lg bg-slate-700/40 hover:bg-slate-700 text-slate-300 hover:text-white transition-colors cursor-pointer"
            title="Refresh history"
          >
            <RefreshCw className={clsx("w-3.5 h-3.5", isLoading && "animate-spin text-orange-400")} />
          </button>
        </div>

        {/* Scrollable Orders List */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {isLoading && !data && (
            <div className="py-12 text-center text-slate-400 text-xs flex flex-col items-center gap-2">
              <RefreshCw className="w-6 h-6 animate-spin text-orange-500" />
              <span>Loading your order history...</span>
            </div>
          )}

          {/* Active Dining Session (if present) */}
          {data?.active_session && (
            <div className="rounded-2xl border-2 border-emerald-500/40 bg-emerald-950/20 p-4 shadow-lg shadow-emerald-950/30">
              <div className="flex items-start justify-between gap-2 mb-2">
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
                  <span className="text-xs font-bold uppercase tracking-wider text-emerald-400">
                    Ongoing Dining Order
                  </span>
                </div>
                <span className="text-xs font-bold text-emerald-300 bg-emerald-500/15 px-2 py-0.5 rounded-md border border-emerald-500/30">
                  {data.active_session.table_name || `Table ${data.active_session.table_id}`}
                </span>
              </div>

              <div className="text-slate-300 text-xs mb-3 space-y-1">
                <p className="font-semibold text-slate-100">
                  Session: <span className="font-mono text-emerald-400">{data.active_session.session_code}</span>
                </p>
                <p className="text-[11px] text-slate-400">
                  Opened at: {formatDateTime(data.active_session.opened_at)}
                </p>
              </div>

              {/* Items summary */}
              {data.active_session.items && data.active_session.items.length > 0 && (
                <div className="bg-slate-900/60 rounded-xl p-2.5 mb-3 border border-slate-700/50 space-y-1.5">
                  <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                    Items in Kitchen / Table
                  </p>
                  {data.active_session.items.map((item, idx) => (
                    <div key={idx} className="flex justify-between items-center text-xs">
                      <span className="text-slate-200">
                        {item.menu_item_name} <span className="text-slate-400 font-mono">x{item.quantity}</span>
                      </span>
                      <span className="font-mono text-slate-300 font-semibold">
                        {formatCurrency(item.subtotal)}
                      </span>
                    </div>
                  ))}
                  <div className="border-t border-slate-800 pt-1.5 mt-1 flex justify-between items-center text-xs font-bold">
                    <span className="text-slate-300">Total Bill</span>
                    <span className="text-emerald-400 font-mono text-sm">
                      {formatCurrency(data.active_session.grand_total)}
                    </span>
                  </div>
                </div>
              )}

              <Button
                variant="primary"
                size="sm"
                fullWidth
                rightIcon={<ArrowRight className="w-3.5 h-3.5" />}
                onClick={() => handleResumeActive(data.active_session!.table_id)}
              >
                Resume Active Table Order
              </Button>
            </div>
          )}

          {/* Past Orders Header & List */}
          <div>
            <div className="flex items-center justify-between mb-2 px-1">
              <h3 className="text-xs font-bold text-slate-300 uppercase tracking-wider flex items-center gap-1.5">
                <History className="w-3.5 h-3.5 text-orange-400" />
                <span>Past Dining Visits</span>
              </h3>

              {pastOrders.length > 0 && (
                <button
                  type="button"
                  onClick={handleClearAll}
                  disabled={isClearingAll}
                  className="text-[11px] text-rose-400 hover:text-rose-300 font-semibold flex items-center gap-1 hover:underline cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>{isClearingAll ? "Clearing..." : "Clear All History"}</span>
                </button>
              )}
            </div>

            {pastOrders.length === 0 && !isLoading ? (
              <div className="text-center py-10 px-4 rounded-2xl bg-slate-800/30 border border-dashed border-slate-700/60">
                <Utensils className="w-8 h-8 text-slate-600 mx-auto mb-2" />
                <p className="text-xs font-semibold text-slate-300">No Past Orders Found</p>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Completed orders and bills for this phone number will appear here.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {pastOrders.map((order) => {
                  const isExpanded = !!expandedOrders[order.id];
                  const isDeleting = deletingId === order.id;

                  return (
                    <div
                      key={order.id}
                      className="rounded-2xl border border-slate-700/70 bg-slate-800/40 hover:bg-slate-800/60 transition-all overflow-hidden"
                    >
                      {/* Order Summary Row */}
                      <div
                        onClick={() => toggleExpand(order.id)}
                        className="p-3.5 flex items-center justify-between gap-3 cursor-pointer select-none"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 flex-wrap mb-1">
                            <span className="text-xs font-bold text-slate-200">
                              {order.table_name}
                            </span>
                            <span
                              className={clsx(
                                "text-[10px] font-bold px-1.5 py-0.5 rounded",
                                order.payment_status === "Completed"
                                  ? "bg-emerald-500/15 text-emerald-400 border border-emerald-500/30"
                                  : "bg-amber-500/15 text-amber-400 border border-amber-500/30"
                              )}
                            >
                              {order.payment_status === "Completed"
                                ? `Paid ${order.payment_method ? `(${order.payment_method})` : ""}`
                                : order.status}
                            </span>
                            <span className="text-[10px] text-slate-400 font-mono">
                              {order.session_code}
                            </span>
                          </div>

                          <div className="flex items-center gap-3 text-[11px] text-slate-400">
                            <span className="flex items-center gap-1">
                              <Calendar className="w-3 h-3 text-slate-500" />
                              {formatDateTime(order.opened_at)}
                            </span>
                            <span>{order.items_count} item{order.items_count !== 1 ? "s" : ""}</span>
                          </div>
                        </div>

                        {/* Amount & Actions */}
                        <div className="flex items-center gap-2 shrink-0">
                          <div className="text-right">
                            <p className="text-sm font-mono font-bold text-slate-100">
                              {formatCurrency(order.grand_total)}
                            </p>
                          </div>

                          <button
                            type="button"
                            onClick={(e) => handleDeleteOrder(order.id, e)}
                            disabled={isDeleting}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer"
                            title="Delete this order from history"
                          >
                            <Trash2 className={clsx("w-4 h-4", isDeleting && "animate-spin text-rose-400")} />
                          </button>

                          <div className="text-slate-400">
                            {isExpanded ? (
                              <ChevronUp className="w-4 h-4" />
                            ) : (
                              <ChevronDown className="w-4 h-4" />
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Expanded Item Breakdown */}
                      {isExpanded && (
                        <div className="px-4 pb-3.5 pt-1 border-t border-slate-700/50 bg-slate-900/50">
                          <div className="space-y-1.5 py-2">
                            {order.items && order.items.length > 0 ? (
                              order.items.map((it, idx) => (
                                <div
                                  key={idx}
                                  className="flex items-center justify-between text-xs text-slate-300"
                                >
                                  <span>
                                    {it.menu_item_name}{" "}
                                    <span className="text-slate-500 font-mono">x{it.quantity}</span>
                                  </span>
                                  <span className="font-mono text-slate-300">
                                    {formatCurrency(it.subtotal)}
                                  </span>
                                </div>
                              ))
                            ) : (
                              <p className="text-[11px] text-slate-500 italic">
                                Itemized round details consolidated.
                              </p>
                            )}
                          </div>

                          <div className="border-t border-slate-800 pt-2 flex justify-between text-xs font-semibold">
                            <span className="text-slate-400">Total Paid</span>
                            <span className="font-mono text-emerald-400 font-bold">
                              {formatCurrency(order.grand_total)}
                            </span>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Modal Footer */}
        <div className="px-5 py-3 bg-slate-800/80 border-t border-slate-700/60 flex items-center justify-end shrink-0">
          <Button variant="ghost" size="sm" onClick={onClose}>
            Close
          </Button>
        </div>
      </div>
    </Modal>
  );
}
