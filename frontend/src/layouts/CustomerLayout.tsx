import React, { useRef, useEffect, useState } from "react";
import { Outlet, useLocation, useNavigate, useParams } from "react-router-dom";
import toast, { Toaster } from "react-hot-toast";
import { ShoppingCart, ChefHat, Wifi, WifiOff, Clock, Bell, X, BookOpen, Receipt, LogOut } from "lucide-react";
import { useCartItemCount, useCartTotal } from "../store/hooks";
import { formatCurrency } from "../utils/formatters";
import { useSessionPolling } from "../hooks/usePolling";
import { useDiningSession } from "../hooks/useDiningSession";
import { useLiveSync } from "../utils/liveSync";
import ThemeToggle from "../components/common/ThemeToggle";
import { clsx } from "clsx";
import { useCustomerNotifications } from "../hooks/useCustomerNotifications";
import { useRestaurantSettings } from "../hooks/useRestaurantSettings";
import CustomerOrderHistoryModal from "../components/customer/CustomerOrderHistoryModal";

interface CustomerLayoutProps {
  children?: React.ReactNode;
}

export default function CustomerLayout({ children }: CustomerLayoutProps) {
  const { tableId } = useParams<{ tableId: string }>();
  const navigate = useNavigate();
  const cartCount = useCartItemCount();
  const cartTotal = useCartTotal();
  const { session, refreshSession, endSession } = useDiningSession();
  const { restaurantName } = useRestaurantSettings();
  const displayName = session?.restaurant_name || restaurantName || "Restaurant";
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const { notifications, unreadCount, markAllRead } = useCustomerNotifications(session?.id);
  const [notifOpen, setNotifOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const notifRef = useRef<HTMLDivElement>(null);

  const handleCustomerLogout = () => {
    endSession();
    toast.success("Logged out from table");
    navigate(tableId ? `/table/${tableId}` : "/", { replace: true });
  };

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
    };
    if (notifOpen) document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [notifOpen]);

  // Track network status
  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  // Poll session status only while session is active and unpaid
  const isPollingActive =
    !!session &&
    session.status !== "Closed" &&
    session.status !== "Archived" &&
    session.payment_status !== "Completed";
  useSessionPolling(refreshSession, isPollingActive);

  // Broadcast sync when payment is confirmed by accountant
  useLiveSync(["PAYMENT_COMPLETED"], (_event, payload) => {
    if (!session?.id) return;
    if (!payload?.sessionId || payload.sessionId === session.id) {
      refreshSession();
      toast.success("Payment Received & Confirmed. Your bill receipt is ready.", {
        duration: 5000,
      });
      if (tableId && !window.location.pathname.includes("/bill")) {
        navigate(`/table/${tableId}/bill`);
      }
    }
  });

  return (
    <div className="min-h-screen bg-slate-950 flex flex-col">
      {/* ─── Unified Mobile & Desktop Header ───────────────────── */}
      <header className="sticky top-0 z-30 bg-slate-900/95 backdrop-blur-md border-b border-slate-700/60 shadow-xs">
        <div className="max-w-2xl mx-auto px-4 py-2.5 flex items-center justify-between gap-2">
          {/* Left: Brand + Table Info */}
          <div className="flex items-center gap-2.5 min-w-0">
            <ThemeToggle />
            <button
              type="button"
              onClick={() =>
                tableId &&
                navigate(session ? `/table/${tableId}/menu` : `/table/${tableId}`)
              }
              className="flex items-center gap-2.5 text-left group cursor-pointer min-w-0"
            >
              <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-orange-500 to-amber-500 flex items-center justify-center shrink-0 shadow-md shadow-orange-500/20">
                <ChefHat className="w-4.5 h-4.5 text-white" />
              </div>
              <div className="min-w-0">
                <h1 className="text-sm font-extrabold text-slate-100 group-hover:text-orange-500 transition-colors truncate leading-tight">
                  {displayName}
                </h1>
                <p className="text-[11px] font-medium text-slate-400 truncate leading-tight mt-0.5">
                  {session?.table_name || (tableId ? `Table ${tableId.length > 12 ? tableId.slice(0, 8) + '...' : tableId}` : "Self Order")}
                  {session?.customer_name ? ` · ${session.customer_name}` : " · Self Order"}
                </p>
              </div>
            </button>
          </div>

          {/* Right: Network, Notifications, Cart & Logout */}
          <div className="flex items-center gap-2 shrink-0">
            {/* Network indicator */}
            <div
              className={clsx(
                "hidden xs:flex items-center gap-1 text-[10px] font-medium",
                isOnline ? "text-emerald-500" : "text-rose-500"
              )}
              title={isOnline ? "Connected" : "Offline"}
            >
              {isOnline ? (
                <Wifi className="w-3.5 h-3.5" />
              ) : (
                <WifiOff className="w-3.5 h-3.5" />
              )}
            </div>

            {/* Order History */}
            {(session || localStorage.getItem("rms_last_customer_phone")) && (
              <button
                type="button"
                onClick={() => setHistoryOpen(true)}
                className="p-1.5 rounded-lg bg-slate-800/60 border border-slate-700/50 hover:bg-slate-800 text-slate-300 hover:text-slate-100 transition-colors cursor-pointer"
                title="My Order History"
              >
                <Clock className="w-4 h-4 text-orange-400" />
              </button>
            )}

            {/* Notifications */}
            {session && (
              <div className="relative" ref={notifRef}>
                <button
                  type="button"
                  onClick={() => setNotifOpen(!notifOpen)}
                  className="relative p-1.5 rounded-lg bg-slate-800/60 border border-slate-700/50 hover:bg-slate-800 text-slate-300 hover:text-slate-100 transition-colors cursor-pointer"
                  title="Notifications"
                >
                  <Bell className="w-4 h-4" />
                  {unreadCount > 0 && (
                    <span className="absolute -top-1 -right-1 min-w-[15px] h-4 px-1 rounded-full bg-orange-500 text-white text-[9px] font-bold flex items-center justify-center animate-pulse">
                      {unreadCount > 9 ? "9+" : unreadCount}
                    </span>
                  )}
                </button>

                {notifOpen && (
                  <>
                    {/* Mobile Backdrop */}
                    <div
                      className="fixed inset-0 bg-black/60 backdrop-blur-xs z-40 sm:hidden"
                      onClick={() => setNotifOpen(false)}
                    />

                    <div
                      className={clsx(
                        // Mobile: constrained to viewport width with 12px safe margins
                        "fixed inset-x-3 top-14 z-50 flex flex-col",
                        // Desktop: anchored dropdown
                        "sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 sm:w-96",
                        "bg-slate-900 border border-slate-700/80 rounded-2xl shadow-2xl overflow-hidden"
                      )}
                      style={{
                        height: notifications.length > 3 ? "min(75vh, 460px)" : "auto",
                        maxHeight: "calc(100vh - 80px)",
                      }}
                    >
                      <div className="flex items-center justify-between px-4 py-3 border-b border-slate-800 bg-slate-900/90 shrink-0">
                        <div className="flex items-center gap-2">
                          <h3 className="text-xs font-bold text-slate-100 flex items-center gap-1.5">
                            <Bell className="w-3.5 h-3.5 text-orange-400" />
                            Notifications
                          </h3>
                          {unreadCount > 0 && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-orange-500/20 text-orange-400 font-semibold">
                              {unreadCount} new
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2">
                          {unreadCount > 0 && (
                            <button
                              onClick={markAllRead}
                              className="text-[10px] text-slate-400 hover:text-orange-400 cursor-pointer"
                            >
                              Mark all read
                            </button>
                          )}
                          <button
                            onClick={() => setNotifOpen(false)}
                            className="p-1 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-slate-200 cursor-pointer"
                            aria-label="Close"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                      <div
                        className="flex-1 min-h-0 overflow-y-auto overscroll-contain divide-y divide-slate-800/40"
                        style={{
                          overflowY: "auto",
                          WebkitOverflowScrolling: "touch",
                          touchAction: "pan-y",
                        }}
                      >
                        {notifications.length === 0 ? (
                          <div className="py-8 px-4 text-center">
                            <Bell className="w-6 h-6 text-slate-600 mx-auto mb-2" />
                            <p className="text-xs text-slate-400">No notifications yet</p>
                          </div>
                        ) : (
                          notifications.map((n) => (
                            <div
                              key={n.id}
                              className={clsx(
                                "px-4 py-3 transition-colors",
                                !n.is_read
                                  ? "bg-orange-500/5 border-l-2 border-l-orange-500"
                                  : "hover:bg-slate-800/30"
                              )}
                            >
                              <div className="flex items-start justify-between gap-2">
                                <p
                                  className={clsx(
                                    "text-xs font-semibold",
                                    n.is_read ? "text-slate-300" : "text-slate-100"
                                  )}
                                >
                                  {n.title}
                                </p>
                                {!n.is_read && (
                                  <span className="w-1.5 h-1.5 rounded-full bg-orange-500 mt-1 shrink-0" />
                                )}
                              </div>
                              <p className="text-[11px] text-slate-400 mt-0.5 leading-relaxed">
                                {n.message}
                              </p>
                              <p className="text-[9px] text-slate-500 mt-1">
                                {new Date(
                                  n.created_at + (n.created_at.endsWith("Z") ? "" : "Z")
                                ).toLocaleTimeString([], {
                                  hour: "2-digit",
                                  minute: "2-digit",
                                })}
                              </p>
                            </div>
                          ))
                        )}
                      </div>

                      {notifications.length > 0 && (
                        <div className="px-4 py-2.5 bg-slate-950 border-t border-slate-800 flex items-center justify-between text-[10px] text-slate-400 shrink-0 select-none">
                          <span>Showing {notifications.length} notifications</span>
                          {unreadCount > 0 && (
                            <span className="text-orange-400 font-semibold">
                              {unreadCount} unread
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  </>
                )}
              </div>
            )}

            {/* Cart Button */}
            {cartCount > 0 && (
              <button
                type="button"
                onClick={() => tableId && navigate(`/table/${tableId}/cart`)}
                className="relative flex items-center gap-1.5 px-3 py-1.5 rounded-xl
                           bg-orange-500/15 border border-orange-500/40 hover:bg-orange-500/25
                           text-orange-500 transition-all duration-200 active:scale-95 cursor-pointer"
              >
                <ShoppingCart className="w-4 h-4" />
                <span className="text-xs font-bold hidden sm:inline">
                  {formatCurrency(cartTotal)}
                </span>
                <span className="w-5 h-5 rounded-full bg-orange-500 text-white text-[10px] font-bold flex items-center justify-center">
                  {cartCount}
                </span>
              </button>
            )}

            {/* Customer Logout / Leave Table */}
            {session && (
              <button
                type="button"
                onClick={handleCustomerLogout}
                title="Logout from this table"
                className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-semibold
                           bg-red-500/10 border border-red-500/25 text-red-400
                           hover:bg-red-500/20 hover:text-red-300 transition-colors cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span className="hidden xs:inline">Logout</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* ─── Offline Banner ─────────────────────────────────────── */}
      {!isOnline && (
        <div className="bg-red-500/10 border-b border-red-500/30 px-4 py-2">
          <p className="text-xs text-red-400 text-center font-medium">
            ⚠️ You are offline. Some features may not be available.
          </p>
        </div>
      )}

      {/* ─── Main Content ───────────────────────────────────────── */}
      <main className="flex-1 max-w-2xl w-full mx-auto px-4 py-6">
        {children || <Outlet />}
      </main>

      {/* ─── Bottom Navigation ──────────────────────────────────── */}
      {session && tableId && (
        <nav className="sticky bottom-0 bg-slate-900/95 backdrop-blur-md border-t border-slate-700/60 safe-bottom">
          <div className="max-w-2xl mx-auto px-4">
            <div className="flex items-center justify-around py-2">
              <NavTab
                label="Menu"
                icon={<BookOpen className="w-5 h-5" />}
                path={`/table/${tableId}/menu`}
              />
              <NavTab
                label="Cart"
                icon={<ShoppingCart className="w-5 h-5" />}
                path={`/table/${tableId}/cart`}
                badge={cartCount > 0 ? cartCount : undefined}
              />
              <NavTab
                label="Track"
                icon={<Clock className="w-5 h-5" />}
                path={`/table/${tableId}/tracking`}
              />
              <NavTab
                label="Bill"
                icon={<Receipt className="w-5 h-5" />}
                path={`/table/${tableId}/bill`}
              />
            </div>
          </div>
        </nav>
      )}

      {/* ─── Customer Order History Modal ────────────────────── */}
      <CustomerOrderHistoryModal
        isOpen={historyOpen}
        onClose={() => setHistoryOpen(false)}
        phone={session?.customer_phone || localStorage.getItem("rms_last_customer_phone") || undefined}
        tableId={tableId}
      />

      {/* ─── Toast Container ────────────────────────────────────── */}
      <Toaster
        position="top-center"
        toastOptions={{
          style: {
            background: "#1e293b",
            color: "#f8fafc",
            border: "1px solid #334155",
            borderRadius: "12px",
            fontSize: "13px",
          },
          duration: 3500,
        }}
      />
    </div>
  );
}

interface NavTabProps {
  label: string;
  icon: React.ReactNode;
  path: string;
  badge?: number;
}

function NavTab({ label, icon, path, badge }: NavTabProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const isActive = location.pathname === path;

  return (
    <button
      onClick={() => navigate(path)}
      className={clsx(
        "relative flex flex-col items-center gap-1 px-4 py-1.5 rounded-xl transition-all duration-200 cursor-pointer",
        isActive
          ? "text-orange-500 font-bold"
          : "text-slate-400 hover:text-slate-200"
      )}
    >
      <span className="flex items-center justify-center">{icon}</span>
      <span className="text-[10px] tracking-wide">{label}</span>
      {badge !== undefined && (
        <span className="absolute -top-0.5 -right-0.5 w-4 h-4 rounded-full bg-orange-500 text-white text-[9px] font-bold flex items-center justify-center shadow-xs">
          {badge > 9 ? "9+" : badge}
        </span>
      )}
      {isActive && (
        <div className="absolute bottom-0 left-1/2 -translate-x-1/2 w-1 h-1 rounded-full bg-orange-500" />
      )}
    </button>
  );
}