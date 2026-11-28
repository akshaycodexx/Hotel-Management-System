import React, { useState, useEffect } from "react";
import { Outlet, useNavigate, useLocation } from "react-router-dom";
import { Toaster } from "react-hot-toast";
import {
  ChefHat, Clock, Wifi, WifiOff, RefreshCw,
  Maximize, Minimize, Home, ClipboardCheck,
  Menu as MenuIcon, X, LogOut, LayoutDashboard,
} from "lucide-react";
import { clsx } from "clsx";
import { useAppSelector, useAppDispatch } from "../store/hooks";
import { useCurrentUser } from "../store/hooks";
import { logoutUser } from "../store/slices/authSlice";
import { formatTime } from "../utils/formatters";
import { ROUTES } from "../utils/constants";
import ThemeToggle from "../components/common/ThemeToggle";
import FullscreenToggle from "../components/common/FullscreenToggle";
import NotificationBell from "../components/common/NotificationBell";

const WAITER_NAV_ITEMS = [
  {
    path: ROUTES.WAITER_DASHBOARD,
    label: "Waiter Floor",
    icon: <Home className="w-4 h-4" />,
  },
  {
    path: ROUTES.KITCHEN_DISPLAY,
    label: "Kitchen Display",
    icon: <ChefHat className="w-4 h-4" />,
  },
];

export default function KitchenLayout() {
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const [currentTime, setCurrentTime] = useState(new Date().toISOString());
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  const navigate = useNavigate();
  const location = useLocation();
  const dispatch = useAppDispatch();
  const user = useCurrentUser();
  const isWaiter = user?.role === "Waiter";
  const isAdmin = user?.role === "Admin";
  const isActive = (path: string) => location.pathname === path;

  const stats = useAppSelector((state) => state.kitchen.stats);
  const lastRefreshed = useAppSelector(
    (state) => state.kitchen.lastRefreshed
  );

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentTime(new Date().toISOString());
    }, 30000);
    return () => clearInterval(timer);
  }, []);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen();
      setIsFullscreen(true);
    } else {
      document.exitFullscreen();
      setIsFullscreen(false);
    }
  };

  useEffect(() => {
    const onChange = () => {
      setIsFullscreen(!!document.fullscreenElement);
    };
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  const handleLogout = async () => {
    await dispatch(logoutUser());
    navigate(ROUTES.LOGIN);
  };

  const goToAdminDashboard = () => {
    navigate(ROUTES.ADMIN_DASHBOARD ?? "/admin/dashboard");
    setMobileOpen(false);
  };

  // Show hamburger if either Waiter (nav tabs) or Admin (dashboard link) needs mobile menu
  const showMobileMenu = isWaiter || isAdmin;

  return (
    <div className="h-[calc(100dvh-var(--imp-banner-height,0px))] bg-slate-950 flex flex-col overflow-hidden">
      {/* ─── Kitchen Header ─────────────────────────────────────── */}
      <header className="relative z-40 bg-slate-900 border-b border-slate-800/60 shrink-0">
        {/* ── ROW 1: Brand + Center + Controls ── */}
        <div className="px-3 sm:px-6 py-3 flex items-center gap-3">
          {/* LEFT: Brand */}
          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            {/* Mobile hamburger — shown for Waiter (nav) or Admin (dashboard link) */}
            {showMobileMenu && (
              <button
                onClick={() => setMobileOpen(true)}
                className="lg:hidden p-2 rounded-lg hover:bg-slate-800 text-slate-400"
                aria-label="Open menu"
              >
                <MenuIcon className="w-4 h-4" />
              </button>
            )}

            <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-gradient-to-br from-orange-500 to-amber-500 flex items-center justify-center shadow-lg shadow-orange-500/25 shrink-0">
              <ChefHat className="w-4 h-4 sm:w-5 sm:h-5 text-white" />
            </div>
            <div className="hidden xl:block">
              <p className="text-base font-bold text-slate-100 leading-tight">
                Kitchen Display
              </p>
              <p className="text-xs text-slate-500 leading-tight">
                Real-time Order Queue
              </p>
            </div>
          </div>

          {/* CENTER: Waiter Nav OR Kitchen Stats */}
          <div className="flex-1 flex items-center justify-center min-w-0">
            {isWaiter ? (
              <nav className="hidden lg:flex items-center gap-2">
                {WAITER_NAV_ITEMS.map((item) => (
                  <button
                    key={item.path}
                    onClick={() => navigate(item.path)}
                    className={clsx(
                      "flex items-center gap-2 px-3 xl:px-4 py-2 rounded-xl text-sm font-medium transition-all duration-150 whitespace-nowrap",
                      isActive(item.path)
                        ? "bg-orange-500/15 text-orange-400 border border-orange-500/25"
                        : "text-slate-400 hover:text-slate-200 hover:bg-slate-800/60"
                    )}
                  >
                    {item.icon}
                    {item.label}
                  </button>
                ))}
              </nav>
            ) : (
              <div className="hidden lg:flex items-center gap-2 xl:gap-3">
                <StatChip
                  label="In Queue"
                  value={stats?.total_in_queue ?? 0}
                  color="purple"
                />
                <StatChip
                  label="Preparing"
                  value={stats?.total_preparing ?? 0}
                  color="orange"
                />
                <StatChip
                  label="Ready"
                  value={stats?.total_ready ?? 0}
                  color="lime"
                />
                <StatChip
                  label="Served Today"
                  value={stats?.total_served_today ?? 0}
                  color="teal"
                />
              </div>
            )}
          </div>

          {/* RIGHT: Controls */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {/* ✅ NEW — Admin "Back to Admin Dashboard" quick link */}
            {isAdmin && (
              <button
                onClick={goToAdminDashboard}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-orange-500/10 border border-orange-500/30 text-xs font-semibold text-orange-400 hover:bg-orange-500/20 hover:border-orange-500/50 transition-all cursor-pointer shadow-sm"
                title="Back to Admin Dashboard"
              >
                <LayoutDashboard className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Back to Admin Dashboard</span>
              </button>
            )}

            {/* Avg Prep Time — Kitchen only, 2xl+ */}
            {!isWaiter && !isAdmin && stats && (
              <div className="hidden 2xl:flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800/60 border border-slate-700/40">
                <Clock className="w-3.5 h-3.5 text-slate-400" />
                <span className="text-xs text-slate-300">
                  Avg:{" "}
                  <span className="font-bold text-amber-400">
                    {stats.avg_preparation_time_minutes}m
                  </span>
                </span>
              </div>
            )}

            <NotificationBell />

            {/* Network status */}
            <div
              className={clsx(
                "flex items-center gap-1.5 px-2 sm:px-2.5 py-1.5 rounded-xl text-xs font-medium",
                isOnline
                  ? "bg-emerald-500/10 border border-emerald-500/20 text-emerald-400"
                  : "bg-red-500/10 border border-red-500/20 text-red-400 animate-pulse"
              )}
            >
              {isOnline ? (
                <Wifi className="w-3 h-3" />
              ) : (
                <WifiOff className="w-3 h-3" />
              )}
              <span className="hidden md:inline">
                {isOnline ? "Live" : "Offline"}
              </span>
            </div>

            {/* Clock */}
            <div className="hidden md:flex items-center gap-1.5 text-slate-400">
              <Clock className="w-3.5 h-3.5" />
              <span className="text-sm font-mono font-semibold text-slate-200">
                {formatTime(currentTime)}
              </span>
            </div>

            <FullscreenToggle />
            <ThemeToggle />

            <button
              onClick={toggleFullscreen}
              className="hidden sm:block p-2 rounded-xl hover:bg-slate-800 text-slate-500 hover:text-slate-300 transition-colors"
              title="Toggle Fullscreen"
            >
              {isFullscreen ? (
                <Minimize className="w-4 h-4" />
              ) : (
                <Maximize className="w-4 h-4" />
              )}
            </button>

            {/* Logout — Waiter and Admin (not Kitchen Staff — kiosk mode) */}
            {(isWaiter || isAdmin) && (
              <button
                onClick={handleLogout}
                className="p-2 rounded-xl hover:bg-red-500/10 text-slate-500 hover:text-red-400 transition-colors"
                title="Logout"
              >
                <LogOut className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* ── ROW 2: Mobile Stats (Kitchen only, small screens) ── */}
        {!isWaiter && stats && (
          <div className="lg:hidden px-3 sm:px-6 pb-3 grid grid-cols-2 sm:grid-cols-4 gap-2">
            <StatChip
              label="In Queue"
              value={stats?.total_in_queue ?? 0}
              color="purple"
              fullWidth
            />
            <StatChip
              label="Preparing"
              value={stats?.total_preparing ?? 0}
              color="orange"
              fullWidth
            />
            <StatChip
              label="Ready"
              value={stats?.total_ready ?? 0}
              color="lime"
              fullWidth
            />
            <StatChip
              label="Served Today"
              value={stats?.total_served_today ?? 0}
              color="teal"
              fullWidth
            />
          </div>
        )}
      </header>

      {/* ─── Mobile Drawer — for Waiter (nav) or Admin (dashboard link) ─── */}
      {showMobileMenu && mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            className="absolute inset-0 bg-black/60"
            onClick={() => setMobileOpen(false)}
          />
          <div className="absolute left-0 top-0 bottom-0 w-64 bg-slate-900 border-r border-slate-800/60 p-4">
            <div className="flex items-center justify-between mb-6">
              <p className="text-sm font-bold text-slate-200">Navigation</p>
              <button
                onClick={() => setMobileOpen(false)}
                className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-400"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <nav className="space-y-2">
              {/* ✅ NEW — Admin gets Dashboard link at top */}
              {isAdmin && (
                <>
                  <button
                    onClick={goToAdminDashboard}
                    className="w-full flex items-center gap-2 px-4 py-3 rounded-xl text-left text-sm font-medium text-slate-400 hover:text-orange-400 hover:bg-orange-500/10 border border-transparent hover:border-orange-500/25 transition-all"
                  >
                    <LayoutDashboard className="w-4 h-4" />
                    Admin Dashboard
                  </button>
                  <div className="border-t border-slate-800 my-2" />
                </>
              )}

              {/* Waiter nav items */}
              {isWaiter &&
                WAITER_NAV_ITEMS.map((item) => (
                  <button
                    key={item.path}
                    onClick={() => {
                      navigate(item.path);
                      setMobileOpen(false);
                    }}
                    className={clsx(
                      "w-full flex items-center gap-2 px-4 py-3 rounded-xl text-left text-sm font-medium transition-all",
                      isActive(item.path)
                        ? "bg-orange-500/15 text-orange-400 border border-orange-500/25"
                        : "text-slate-400 hover:text-slate-200 hover:bg-slate-800/60"
                    )}
                  >
                    {item.icon}
                    {item.label}
                  </button>
                ))}
            </nav>
          </div>
        </div>
      )}

      {/* ─── Main Content ─── */}
      <main className="flex-1 min-h-0 overflow-hidden flex flex-col">
        <Outlet />
      </main>

      <Toaster
        position="top-center"
        toastOptions={{
          style: {
            background: "#1e293b",
            color: "#f8fafc",
            border: "1px solid #334155",
            borderRadius: "12px",
            fontSize: "14px",
            fontWeight: "600",
          },
          duration: 3000,
        }}
      />
    </div>
  );
}

interface StatChipProps {
  label: string;
  value: number;
  color: "purple" | "orange" | "lime" | "teal";
  fullWidth?: boolean;
}

function StatChip({ label, value, color, fullWidth = false }: StatChipProps) {
  const colorMap = {
    purple: "bg-purple-500/15 border-purple-500/25 text-purple-400",
    orange: "bg-orange-500/15 border-orange-500/25 text-orange-400",
    lime: "bg-lime-500/15 border-lime-500/25 text-lime-400",
    teal: "bg-teal-500/15 border-teal-500/25 text-teal-400",
  };

  return (
    <div
      className={clsx(
        "flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-medium",
        colorMap[color],
        fullWidth && "justify-center"
      )}
    >
      <span className="text-lg font-bold">{value}</span>
      <span className="text-slate-400">{label}</span>
    </div>
  );
}