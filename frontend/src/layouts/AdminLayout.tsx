import React, { useState, useEffect } from "react";
import { Outlet, useNavigate, useLocation } from "react-router-dom";
import { Toaster } from "react-hot-toast";
import {
  LayoutDashboard, Users, UtensilsCrossed, ClipboardList,
  BarChart3, Settings, LogOut, ChefHat, Bell, Menu as MenuIcon,
  X, Table2, FileText, Shield, ChevronsLeft, ChevronsRight,
  Utensils, CreditCard, ClipboardCheck, ArrowLeft, MonitorSmartphone,
} from "lucide-react";
import { clsx } from "clsx";
import toast from "react-hot-toast";
import { useAppDispatch } from "../store/hooks";
import { useCurrentUser, useIsImpersonating } from "../store/hooks";
import { logoutUser, exitImpersonation } from "../store/slices/authSlice";
import { toggleSidebar, setSidebarOpen } from "../store/slices/uiSlice";
import { useSidebarOpen, useUnreadNotificationCount } from "../store/hooks";
import { getInitials, stringToColor } from "../utils/helpers";
import { ROUTES } from "../utils/constants";
import { Database } from "lucide-react";
import HeaderClock from "../components/common/HeaderClock";
import TimezoneSelector from "../components/common/TimezoneSelector";
import ThemeToggle from "../components/common/ThemeToggle";
import FullscreenToggle from "../components/common/FullscreenToggle";
import NotificationBell from "../components/common/NotificationBell";
import { useRestaurantSettings } from "../hooks/useRestaurantSettings";
import { preloadAdminRoutes } from "../utils/dataCache";

interface NavItem {
  path: string;
  label: string;
  icon: React.ReactNode;
  badge?: number;
  section?: string;
}

const NAV_ITEMS: NavItem[] = [
  {
    path: ROUTES.ADMIN_DASHBOARD,
    label: "Dashboard",
    icon: <LayoutDashboard className="w-4 h-4" />,
    section: "main",
  },
  {
    path: ROUTES.ADMIN_POS,
    label: "POS Terminal",
    icon: <MonitorSmartphone className="w-4 h-4" />,
    section: "main",
  },
  {
    path: ROUTES.ADMIN_SESSIONS,
    label: "Sessions",
    icon: <ClipboardList className="w-4 h-4" />,
    section: "main",
  },
  {
    path: ROUTES.ADMIN_TABLES,
    label: "Tables",
    icon: <Table2 className="w-4 h-4" />,
    section: "main",
  },
  {
    path: ROUTES.ADMIN_MENU,
    label: "Menu",
    icon: <UtensilsCrossed className="w-4 h-4" />,
    section: "main",
  },
  {
    path: ROUTES.ACCOUNTANT_PAYMENT,
    label: "Accountant Desk",
    icon: <CreditCard className="w-4 h-4" />,
    section: "operations",
  },
  {
    path: ROUTES.ACCOUNTANT_REVIEW,
    label: "Order Approvals",
    icon: <ClipboardCheck className="w-4 h-4" />,
    section: "operations",
  },
  {
    path: ROUTES.WAITER_DASHBOARD,
    label: "Waiter Panel",
    icon: <Utensils className="w-4 h-4" />,
    section: "operations",
  },
  {
    path: ROUTES.KITCHEN_DISPLAY,
    label: "Kitchen Display",
    icon: <ChefHat className="w-4 h-4" />,
    section: "operations",
  },
  {
    path: ROUTES.ADMIN_REPORTS,
    label: "Reports",
    icon: <BarChart3 className="w-4 h-4" />,
    section: "analytics",
  },
  {
    path: ROUTES.ADMIN_AUDIT,
    label: "Audit Logs",
    icon: <FileText className="w-4 h-4" />,
    section: "analytics",
  },
  {
    path: ROUTES.ADMIN_USERS,
    label: "Users",
    icon: <Users className="w-4 h-4" />,
    section: "settings",
  },
  {
    path: ROUTES.ADMIN_SETTINGS,
    label: "Settings",
    icon: <Settings className="w-4 h-4" />,
    section: "settings",
  },
  {
    path: ROUTES.ADMIN_BUSY,
    label: "BUSY Integration",
    icon: <Database className="w-4 h-4" />,
    section: "settings",
  },
];

export default function AdminLayout() {
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const location = useLocation();
  const user = useCurrentUser();
  const isImpersonating = useIsImpersonating();
  const sidebarOpen = useSidebarOpen();
  const unreadCount = useUnreadNotificationCount();
  const { restaurantName } = useRestaurantSettings();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Close mobile menu on route change
  useEffect(() => {
    setMobileMenuOpen(false);
  }, [location.pathname]);

  // Eagerly preload admin route bundles during browser idle time for 0ms tab switching
  useEffect(() => {
    preloadAdminRoutes();
  }, []);

  const handleLogout = async () => {
    await dispatch(logoutUser());
    navigate(ROUTES.LOGIN);
  };

  const handleBackToSuperAdmin = async () => {
    try {
      await dispatch(exitImpersonation()).unwrap();
      toast.success("Returned to SuperAdmin Dashboard");
      navigate(ROUTES.SUPERADMIN_DASHBOARD, { replace: true });
    } catch {
      navigate(ROUTES.LOGIN, { replace: true });
    }
  };

  const isActive = (path: string) =>
    location.pathname === path ||
    (path !== "/admin/dashboard" && location.pathname.startsWith(path));

  const SidebarContent = () => (
    <div className="flex flex-col h-full">
      {/* Brand */}
      <div className="p-4 border-b border-slate-700/50">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-orange-500 to-amber-500 flex items-center justify-center shadow-lg shadow-orange-500/20 shrink-0">
            <ChefHat className="w-5 h-5 text-white" />
          </div>
          {sidebarOpen && (
            <div className="overflow-hidden">
              <p className="text-sm font-bold text-slate-100 truncate">
                {user?.tenant_name || restaurantName || "RMS Admin"}
              </p>
              <p className="text-[10px] text-slate-500">
                Management Console
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Navigation */}
      <nav className="flex-1 overflow-y-auto py-4 px-2 space-y-0.5 scrollbar-hide">
        {/* Main Section */}
        {sidebarOpen && (
          <p className="text-[10px] font-semibold text-slate-600 uppercase tracking-widest px-3 pb-2">
            Main
          </p>
        )}
        {NAV_ITEMS.filter((i) => i.section === "main").map((item) => (
          <NavButton
            key={item.path}
            item={item}
            isActive={isActive(item.path)}
            collapsed={!sidebarOpen}
            onClick={() => navigate(item.path)}
          />
        ))}

        {/* Operations Section */}
        <div className="pt-3">
          {sidebarOpen && (
            <p className="text-[10px] font-semibold text-slate-600 uppercase tracking-widest px-3 pb-2">
              Operations
            </p>
          )}
          {NAV_ITEMS.filter((i) => i.section === "operations").map((item) => (
            <NavButton
              key={item.path}
              item={item}
              isActive={isActive(item.path)}
              collapsed={!sidebarOpen}
              onClick={() => navigate(item.path)}
            />
          ))}
        </div>

        {/* Analytics Section */}
        <div className="pt-3">
          {sidebarOpen && (
            <p className="text-[10px] font-semibold text-slate-600 uppercase tracking-widest px-3 pb-2">
              Analytics
            </p>
          )}
          {NAV_ITEMS.filter((i) => i.section === "analytics").map((item) => (
            <NavButton
              key={item.path}
              item={item}
              isActive={isActive(item.path)}
              collapsed={!sidebarOpen}
              onClick={() => navigate(item.path)}
            />
          ))}
        </div>

        {/* Settings Section */}
        <div className="pt-3">
          {sidebarOpen && (
            <p className="text-[10px] font-semibold text-slate-600 uppercase tracking-widest px-3 pb-2">
              Settings
            </p>
          )}
          {NAV_ITEMS.filter((i) => i.section === "settings").map((item) => (
            <NavButton
              key={item.path}
              item={item}
              isActive={isActive(item.path)}
              collapsed={!sidebarOpen}
              onClick={() => navigate(item.path)}
            />
          ))}
        </div>
      </nav>

      {/* User Footer */}
      <div className="p-3 border-t border-slate-700/50 space-y-2">
        {isImpersonating && (
          <button
            type="button"
            onClick={handleBackToSuperAdmin}
            title="Back to SuperAdmin Dashboard"
            className={clsx(
              "w-full flex items-center gap-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold transition-colors shadow-sm shadow-indigo-600/20 cursor-pointer",
              sidebarOpen ? "px-3 py-2 justify-center" : "p-2 justify-center"
            )}
          >
            <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
            {sidebarOpen && <span className="truncate">Back to SuperAdmin</span>}
          </button>
        )}
        <div
          className={clsx(
            "flex items-center gap-3 p-2 rounded-xl",
            sidebarOpen ? "" : "justify-center"
          )}
        >
          {/* Avatar */}
          <div
            className="w-8 h-8 rounded-lg flex items-center justify-center text-xs font-bold text-white shrink-0"
            style={{
              backgroundColor: user
                ? stringToColor(user.name)
                : "#ea580c",
            }}
          >
            {user ? getInitials(user.name) : "?"}
          </div>

          {sidebarOpen && (
            <div className="flex-1 overflow-hidden">
              <p className="text-xs font-semibold text-slate-200 truncate">
                {user?.name}
              </p>
              <p className="text-[10px] text-slate-500 truncate">
                {user?.role === "Accountant" ? "Billing Desk" : user?.role}
              </p>
            </div>
          )}

          {sidebarOpen && (
            <button
              onClick={handleLogout}
              className="p-1.5 rounded-lg hover:bg-red-500/10 text-slate-500 hover:text-red-400 transition-colors"
              title="Logout"
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {!sidebarOpen && (
          <button
            onClick={handleLogout}
            className="w-full mt-1 p-2 rounded-xl hover:bg-red-500/10 text-slate-500 hover:text-red-400 transition-colors flex justify-center"
            title="Logout"
          >
            <LogOut className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    </div>
  );

  return (
    <div className="flex h-[calc(100dvh-var(--imp-banner-height,0px))] bg-slate-950 overflow-hidden">
      {/* ─── Desktop Sidebar ──────────────────────────────────── */}
      <aside
        className={clsx(
          "relative hidden lg:flex flex-col bg-slate-900 border-r border-slate-800/60 transition-all duration-300 ease-in-out shrink-0",
          sidebarOpen ? "w-56" : "w-16"
        )}
      >
        <SidebarContent />

        {/* Toggle Button */}
        <button
          onClick={() => dispatch(toggleSidebar())}
          className="absolute left-full -ml-px top-20 w-5 h-10 bg-slate-800 border border-l-0 border-slate-700/50 rounded-r-lg flex items-center justify-center text-slate-500 hover:text-slate-300 hover:bg-slate-700 transition-colors z-20 shadow-sm cursor-pointer"
          title={sidebarOpen ? "Collapse sidebar" : "Expand sidebar"}
        >
          {sidebarOpen ? (
            <ChevronsLeft className="w-3 h-3" />
          ) : (
            <ChevronsRight className="w-3 h-3" />
          )}
        </button>
      </aside>

      {/* ─── Mobile Sidebar Overlay ───────────────────────────── */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            className="absolute inset-0 bg-black/60 backdrop-blur-sm"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="absolute left-0 top-0 bottom-0 w-64 bg-slate-900 border-r border-slate-800/60 z-10">
            <button
              onClick={() => setMobileMenuOpen(false)}
              className="absolute top-3 right-3 p-1.5 rounded-lg hover:bg-slate-800 text-slate-400"
            >
              <X className="w-4 h-4" />
            </button>
            <SidebarContent />
          </aside>
        </div>
      )}

      {/* ─── Main Content ─────────────────────────────────────── */}
      <div className="flex-1 flex flex-col overflow-hidden">
        {/* Top Bar */}
        <header className="relative z-40 h-14 bg-slate-900 border-b border-slate-800/60 flex items-center justify-between px-4 shrink-0">
          <div className="flex items-center gap-3">
            {/* Mobile menu toggle */}
            <button
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 rounded-lg hover:bg-slate-700/50 hover:text-slate-100 text-slate-400 transition-colors"
            >
              <MenuIcon className="w-4 h-4" />
            </button>

            {/* Page title from breadcrumb */}
            <h1 className="text-sm font-semibold text-slate-200">
              {NAV_ITEMS.find((i) => isActive(i.path))?.label ||
                "Dashboard"}
            </h1>
          </div>

          {/* Right side actions */}
          <div className="flex items-center gap-2">
            <HeaderClock />
            <TimezoneSelector />
            <FullscreenToggle />
            <ThemeToggle />
            <NotificationBell />

            {/* Role Badge */}
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-800/60 border border-slate-700/40">
              <Shield className="w-3 h-3 text-orange-400" />
              <span className="text-xs font-medium text-slate-300">
                {user?.role === "Accountant" ? "Billing Desk" : user?.role}
              </span>
            </div>
          </div>
        </header>

        {/* Scrollable Content */}
        <main className="flex-1 overflow-y-auto p-6">
          <Outlet />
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

interface NavButtonProps {
  item: NavItem;
  isActive: boolean;
  collapsed: boolean;
  onClick: () => void;
}

function NavButton({ item, isActive, collapsed, onClick }: NavButtonProps) {
  return (
    <button
      onClick={onClick}
      title={collapsed ? item.label : undefined}
      className={clsx(
        "w-full flex items-center gap-3 px-3 py-2 rounded-xl text-sm font-medium transition-all duration-150 group cursor-pointer",
        collapsed ? "justify-center" : "",
        isActive
          ? "bg-orange-500/15 text-orange-400 border border-orange-500/30 shadow-xs font-semibold"
          : "border border-transparent text-slate-400 hover:text-slate-100 hover:bg-slate-700/50 hover:border-slate-700/60"
      )}
    >
      <span className={clsx("shrink-0 transition-colors duration-150", isActive ? "text-orange-400" : "text-slate-400 group-hover:text-orange-400")}>
        {item.icon}
      </span>
      {!collapsed && <span className="truncate">{item.label}</span>}
      {!collapsed && item.badge !== undefined && (
        <span className="ml-auto px-1.5 py-0.5 rounded-full bg-orange-500 text-white text-[10px] font-bold">
          {item.badge}
        </span>
      )}
    </button>
  );
}