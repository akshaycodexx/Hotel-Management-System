import React, { useState } from "react";
import { Outlet, useNavigate, useLocation } from "react-router-dom";
import { Toaster } from "react-hot-toast";
import {
  ClipboardCheck,
  CreditCard,
  ChefHat,
  LogOut,
  Menu as MenuIcon,
  X,
  Home,
  LayoutDashboard,
  Search,
  ChevronsLeft,
  ChevronsRight,
  MonitorSmartphone,
} from "lucide-react";
import { clsx } from "clsx";
import { useAppDispatch, useCurrentUser } from "../store/hooks";
import { logoutUser } from "../store/slices/authSlice";
import { getInitials } from "../utils/helpers";
import { ROUTES } from "../utils/constants";
import HeaderClock from "../components/common/HeaderClock";
import ThemeToggle from "../components/common/ThemeToggle";
import FullscreenToggle from "../components/common/FullscreenToggle";
import NotificationBell from "../components/common/NotificationBell";
import { useRestaurantSettings } from "../hooks/useRestaurantSettings";

export interface AccountantLayoutOutletContext {
  searchQuery: string;
  setSearchQuery: (q: string) => void;
}

interface NavItem {
  path: string;
  label: string;
  icon: React.ReactNode;
  roles: string[];
}

const NAV_ITEMS: NavItem[] = [
  {
    path: ROUTES.ACCOUNTANT_POS,
    label: "POS Terminal",
    icon: <MonitorSmartphone className="w-4 h-4 shrink-0" />,
    roles: ["Admin", "Accountant"],
  },
  {
    path: ROUTES.ACCOUNTANT_PAYMENT,
    label: "Billing & Payments",
    icon: <CreditCard className="w-4 h-4 shrink-0" />,
    roles: ["Admin", "Accountant"],
  },
  {
    path: ROUTES.ACCOUNTANT_REVIEW,
    label: "Order Approvals",
    icon: <ClipboardCheck className="w-4 h-4 shrink-0" />,
    roles: ["Admin", "Accountant"],
  },
];

const WAITER_NAV_ITEMS: NavItem[] = [
  {
    path: ROUTES.WAITER_DASHBOARD,
    label: "Dashboard",
    icon: <Home className="w-4 h-4 shrink-0" />,
    roles: ["Waiter"],
  },
  {
    path: ROUTES.KITCHEN_DISPLAY,
    label: "Kitchen Display",
    icon: <ChefHat className="w-4 h-4 shrink-0" />,
    roles: ["Waiter"],
  },
];

export default function AccountantLayout() {
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const location = useLocation();
  const user = useCurrentUser();
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const { restaurantName } = useRestaurantSettings();

  const isWaiter = user?.role === "Waiter";
  const isAdmin = user?.role === "Admin";

  const visibleNavItems = NAV_ITEMS.filter((item) =>
    item.roles.includes(user?.role ?? "")
  );
  const navItemsToShow = isWaiter ? WAITER_NAV_ITEMS : visibleNavItems;

  const handleLogout = async () => {
    await dispatch(logoutUser());
    navigate(ROUTES.LOGIN);
  };

  const isActive = (path: string) => location.pathname === path;

  const goToAdminDashboard = () => {
    navigate(ROUTES.ADMIN_DASHBOARD ?? "/admin/dashboard");
    setMobileOpen(false);
  };

  const renderSidebarContent = (collapsed: boolean, onNavigate?: () => void) => (
    <div className="flex flex-col h-full select-none">
      {/* Brand */}
      <div
        className={clsx(
          "pt-5 pb-4 flex items-center",
          collapsed ? "justify-center px-2" : "justify-between px-4"
        )}
      >
        <div className={clsx("flex items-center min-w-0", !collapsed && "gap-3")}>
          <div
            className="w-9 h-9 rounded-xl bg-[#2563eb] flex items-center justify-center shadow-lg shadow-blue-600/30 shrink-0"
            title={collapsed ? `${isWaiter ? "Order Approvals" : "Billing Desk"} — ${restaurantName || "Restaurant MS"}` : undefined}
          >
            <ChefHat className="w-4 h-4 text-white" />
          </div>
          {!collapsed && (
            <div className="min-w-0">
              <p className="text-[14px] font-bold text-white leading-tight truncate">
                {isWaiter ? "Order Approvals" : "Billing Desk"}
              </p>
              <p className="text-[11px] text-[#8b98b1] leading-tight truncate mt-0.5">
                {restaurantName || "Restaurant MS"}
              </p>
            </div>
          )}
        </div>
        {onNavigate && !collapsed && (
          <button
            type="button"
            onClick={onNavigate}
            className="md:hidden p-1.5 rounded-lg text-[#8b98b1] hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            aria-label="Close navigation"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Workspace Navigation */}
      <div className={clsx("pt-2 flex-1 overflow-y-auto", collapsed ? "px-2" : "px-3")}>
        {!collapsed && (
          <p className="px-3 mb-2 text-[10px] font-semibold uppercase tracking-[0.08em] text-[#64748b]">
            WORKSPACE
          </p>
        )}
        <nav className="space-y-1">
          {navItemsToShow.map((item) => {
            const active = isActive(item.path);
            return (
              <button
                key={item.path}
                type="button"
                title={collapsed ? item.label : undefined}
                onClick={() => {
                  navigate(item.path);
                  onNavigate?.();
                }}
                className={clsx(
                  "w-full flex items-center rounded-xl text-[13px] font-medium transition-all duration-150 cursor-pointer",
                  collapsed ? "justify-center p-2.5" : "gap-2.5 px-3 py-2.5 text-left",
                  active
                    ? "bg-[#2563eb] text-white shadow-md shadow-blue-600/25"
                    : "text-[#94a3b8] hover:text-white hover:bg-white/[0.07]"
                )}
              >
                {item.icon}
                {!collapsed && <span className="truncate">{item.label}</span>}
              </button>
            );
          })}

          {isAdmin && (
            <button
              type="button"
              title={collapsed ? "Admin Dashboard" : undefined}
              onClick={goToAdminDashboard}
              className={clsx(
                "w-full flex items-center rounded-xl text-[13px] font-medium text-[#94a3b8] hover:text-white hover:bg-white/[0.07] transition-all duration-150 cursor-pointer",
                collapsed ? "justify-center p-2.5" : "gap-2.5 px-3 py-2.5 text-left"
              )}
            >
              <LayoutDashboard className="w-4 h-4 shrink-0" />
              {!collapsed && <span className="truncate">Admin Dashboard</span>}
            </button>
          )}
        </nav>
      </div>

      {/* Sidebar Bottom: Shift Status + User Card */}
      <div className={clsx("border-t border-white/[0.07] space-y-2.5", collapsed ? "p-2" : "p-3")}>
        {/* Shift Status */}
        {collapsed ? (
          <div
            title="Shift status: Counter open"
            className="rounded-xl bg-white/[0.04] border border-white/[0.07] py-2.5 flex items-center justify-center"
          >
            <span className="relative flex h-2.5 w-2.5">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
              <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-400" />
            </span>
          </div>
        ) : (
          <div className="rounded-xl bg-white/[0.04] border border-white/[0.07] px-3.5 py-2.5">
            <p className="text-[10px] font-medium text-[#8b98b1]">Shift status</p>
            <div className="flex items-center gap-2 mt-1">
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-400" />
              </span>
              <span className="text-xs font-semibold text-white">Counter open</span>
            </div>
          </div>
        )}

        {/* User Profile & Logout */}
        {collapsed ? (
          <div className="flex flex-col items-center gap-2">
            <div
              title={`${user?.name || "Accountant"} (${user?.role === "Accountant" ? "Billing Desk" : user?.role})`}
              className="w-8 h-8 rounded-full bg-white/[0.12] border border-white/[0.14] flex items-center justify-center text-xs font-bold text-white"
            >
              {user ? getInitials(user.name) : "?"}
            </div>
            <button
              type="button"
              onClick={handleLogout}
              title="Logout"
              className="w-full p-2 rounded-lg text-[#8b98b1] hover:text-red-400 hover:bg-red-500/10 transition-colors cursor-pointer flex justify-center"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        ) : (
          <div className="flex items-center justify-between gap-2 px-1.5 py-1">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-full bg-white/[0.12] border border-white/[0.14] flex items-center justify-center text-xs font-bold text-white shrink-0">
                {user ? getInitials(user.name) : "?"}
              </div>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-white leading-tight truncate">
                  {user?.name || "Accountant"}
                </p>
                <p className="text-[10px] text-[#8b98b1] leading-tight truncate mt-0.5">
                  {user?.role === "Accountant" ? "Billing Desk" : user?.role}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleLogout}
              title="Logout"
              className="p-2 rounded-lg text-[#8b98b1] hover:text-red-400 hover:bg-red-500/10 transition-colors cursor-pointer shrink-0"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className="min-h-[calc(100vh-var(--imp-banner-height,0px))] bg-slate-950 text-slate-100 flex">
      {/* ─── Persistent Collapsible Desktop Sidebar ─── */}
      <aside
        className={clsx(
          "relative hidden md:flex md:flex-col shrink-0 bg-[#0d1321] border-r border-[#1e293b] sticky top-[var(--imp-banner-height,0px)] h-[calc(100vh-var(--imp-banner-height,0px))] transition-all duration-200 ease-in-out z-20",
          sidebarOpen ? "w-60" : "w-[68px]"
        )}
      >
        {renderSidebarContent(!sidebarOpen)}

        {/* Sidebar Collapse / Expand Edge Button */}
        <button
          type="button"
          onClick={() => setSidebarOpen((v) => !v)}
          title={sidebarOpen ? "Collapse sidebar" : "Expand sidebar"}
          aria-label={sidebarOpen ? "Collapse sidebar" : "Expand sidebar"}
          className="absolute left-full -ml-px top-20 w-5 h-10 bg-[#0d1321] border border-l-0 border-[#1e293b] rounded-r-lg flex items-center justify-center text-[#94a3b8] hover:text-white hover:bg-[#1e293b] transition-colors z-30 shadow-sm cursor-pointer"
        >
          {sidebarOpen ? (
            <ChevronsLeft className="w-3.5 h-3.5" />
          ) : (
            <ChevronsRight className="w-3.5 h-3.5" />
          )}
        </button>
      </aside>

      {/* ─── Mobile Slide-over Drawer ─── */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 md:hidden">
          <div
            className="absolute inset-0 bg-black/60 backdrop-blur-xs"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="absolute left-0 top-0 bottom-0 w-64 bg-[#0d1321] border-r border-[#1e293b] shadow-2xl">
            {renderSidebarContent(false, () => setMobileOpen(false))}
          </aside>
        </div>
      )}

      {/* ─── Right Workspace Column ─── */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Header Bar */}
        <header className="sticky top-[var(--imp-banner-height,0px)] z-30 h-16 bg-slate-900 border-b border-slate-800/70 px-4 sm:px-6 flex items-center justify-between gap-3">
          {/* Left: Mobile Menu + Global Search */}
          <div className="flex items-center gap-3 flex-1 max-w-md min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="md:hidden p-2 rounded-xl hover:bg-slate-800 text-slate-400 transition-colors cursor-pointer shrink-0"
              aria-label="Open menu"
            >
              <MenuIcon className="w-5 h-5" />
            </button>

            <div className="relative flex-1 min-w-0">
              <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search session, customer or table"
                className="w-full h-10 pl-10 pr-8 rounded-xl bg-slate-950/70 border border-slate-700/60 text-xs sm:text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-blue-500/70 focus:ring-2 focus:ring-blue-500/15 transition-all"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 rounded-full text-slate-500 hover:text-slate-200 cursor-pointer"
                  aria-label="Clear search"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Right: Clock, Fullscreen, Theme, Notifications */}
          <div className="flex items-center gap-2 shrink-0">
            <HeaderClock className="hidden lg:inline-flex" />
            <FullscreenToggle />
            <ThemeToggle />
            <NotificationBell />
          </div>
        </header>

        {/* Main Content Canvas */}
        <main className="flex-1 w-full max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 py-6">
          <Outlet
            context={
              {
                searchQuery,
                setSearchQuery,
              } satisfies AccountantLayoutOutletContext
            }
          />
        </main>
      </div>

      <Toaster
        position="top-right"
        toastOptions={{
          style: {
            background: "#1e293b",
            color: "#f8fafc",
            border: "1px solid #334155",
            borderRadius: "12px",
            fontSize: "13px",
          },
        }}
      />
    </div>
  );
}
