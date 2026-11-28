// src/layouts/SuperAdminLayout.tsx
import React, { useState, useEffect } from "react";
import { Link, useLocation, useNavigate, Outlet } from "react-router-dom";
import {
  Building2,
  LayoutDashboard,
  Store,
  PlusCircle,
  CreditCard,
  LogOut,
  ShieldCheck,
  Menu,
  X,
  ExternalLink,
  ChevronsLeft,
  ChevronsRight,
} from "lucide-react";
import toast, { Toaster } from "react-hot-toast";
import { ROUTES } from "../utils/constants";
import { useCurrentUser, useAppDispatch } from "../store/hooks";
import { logoutUser } from "../store/slices/authSlice";
import { fetchTenants } from "../api/superAdminApi";
import { startRestaurantImpersonation } from "../utils/impersonation";
import ThemeToggle from "../components/common/ThemeToggle";
import FullscreenToggle from "../components/common/FullscreenToggle";
import HeaderClock from "../components/common/HeaderClock";

interface NavItem {
  label: string;
  path: string;
  icon: React.ElementType;
}

const NAV_ITEMS: NavItem[] = [
  {
    label: "Platform Overview",
    path: ROUTES.SUPERADMIN_DASHBOARD,
    icon: LayoutDashboard,
  },
  {
    label: "Restaurants",
    path: ROUTES.SUPERADMIN_TENANTS,
    icon: Store,
  },
  {
    label: "Add Restaurant",
    path: ROUTES.SUPERADMIN_NEW_TENANT,
    icon: PlusCircle,
  },
  {
    label: "Billing & Renewals",
    path: ROUTES.SUPERADMIN_SUBSCRIPTIONS,
    icon: CreditCard,
  },
];

export default function SuperAdminLayout() {
  const location = useLocation();
  const navigate = useNavigate();
  const dispatch = useAppDispatch();
  const currentUser = useCurrentUser();
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [openingMain, setOpeningMain] = useState(false);

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [location.pathname]);

  const handleOpenMainRestaurant = async () => {
    if (openingMain) return;
    setOpeningMain(true);
    try {
      const res = await fetchTenants();
      const list = res.data || [];
      const primary =
        list.find((t) => t.id === "11111111-1111-1111-1111-111111111111") ||
        list.find((t) => t.status === "active") ||
        list[0];
      if (!primary) {
        toast.error("No restaurant found yet. Add a restaurant first.");
        return;
      }
      await startRestaurantImpersonation(primary.id, dispatch, navigate);
    } catch (err: unknown) {
      const msg =
        typeof err === "string"
          ? err
          : (err as { message?: string })?.message || "Could not open restaurant panel";
      toast.error(msg);
    } finally {
      setOpeningMain(false);
    }
  };

  const handleLogout = async () => {
    try {
      await dispatch(logoutUser()).unwrap();
    } catch {
      // ignore
    } finally {
      navigate(ROUTES.LOGIN, { replace: true });
    }
  };

  const activeNav = NAV_ITEMS.find((item) => location.pathname === item.path);

  const renderSidebarContent = (collapsed: boolean) => (
    <div className="flex flex-col h-full">
      {/* Brand Header */}
      <div className="h-16 px-4 border-b border-slate-700/60 flex items-center gap-3 shrink-0">
        <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-500 to-indigo-700 text-white flex items-center justify-center font-bold shadow-md shadow-indigo-600/30 shrink-0">
          <Building2 className="w-5 h-5" />
        </div>
        {!collapsed && (
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="font-bold text-sm tracking-tight text-slate-100 truncate">
                RMS SaaS
              </span>
              <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-md bg-indigo-500/15 text-indigo-400 border border-indigo-500/30 shrink-0">
                Admin
              </span>
            </div>
            <p className="text-[11px] text-slate-400 truncate">
              Control Center
            </p>
          </div>
        )}
      </div>

      {/* Main Navigation */}
      <nav className="flex-1 overflow-y-auto py-4 px-3 space-y-1">
        {!collapsed && (
          <div className="text-[10px] font-semibold uppercase tracking-widest text-slate-500 px-3 pb-2">
            Management
          </div>
        )}
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = location.pathname === item.path;
          return (
            <Link
              key={item.path}
              to={item.path}
              title={collapsed ? item.label : undefined}
              className={`group flex items-center ${
                collapsed ? "justify-center px-2" : "gap-3 px-3"
              } py-2.5 rounded-xl text-xs font-semibold transition-all duration-150 ${
                isActive
                  ? "bg-indigo-600 text-white shadow-md shadow-indigo-600/25 hover:bg-indigo-500"
                  : "text-slate-400 hover:bg-indigo-500/10 hover:text-indigo-500 dark:hover:bg-slate-800/80 dark:hover:text-slate-100 hover:translate-x-0.5"
              }`}
            >
              <Icon
                className={`w-4 h-4 shrink-0 transition-colors ${
                  isActive
                    ? "text-white"
                    : "text-slate-400 group-hover:text-indigo-500 dark:group-hover:text-slate-100"
                }`}
              />
              {!collapsed && <span className="truncate">{item.label}</span>}
            </Link>
          );
        })}

        {/* Quick Switcher */}
        <div className="pt-5 mt-5 border-t border-slate-700/60">
          {!collapsed && (
            <div className="text-[10px] font-semibold uppercase tracking-widest text-slate-500 px-3 pb-2">
              Workspace
            </div>
          )}
          <button
            type="button"
            onClick={handleOpenMainRestaurant}
            disabled={openingMain}
            title={collapsed ? "Open Primary Restaurant" : undefined}
            className={`group w-full flex items-center ${
              collapsed ? "justify-center px-2" : "justify-between px-3"
            } py-2.5 rounded-xl text-xs font-medium text-slate-400 hover:bg-indigo-500/10 hover:text-indigo-500 dark:hover:bg-slate-800/80 dark:hover:text-slate-100 hover:translate-x-0.5 transition-all duration-150 disabled:opacity-50 cursor-pointer`}
          >
            <span className="flex items-center gap-3 min-w-0">
              <Store className="w-4 h-4 shrink-0 text-slate-400 group-hover:text-indigo-500 dark:group-hover:text-slate-100 transition-colors" />
              {!collapsed && <span className="truncate">Main Restaurant</span>}
            </span>
            {!collapsed && <ExternalLink className="w-3.5 h-3.5 shrink-0 group-hover:text-indigo-500 dark:group-hover:text-slate-100 transition-colors" />}
          </button>
        </div>
      </nav>

      {/* Bottom Profile & Logout Footer */}
      <div className="p-3 border-t border-slate-700/60 shrink-0">
        <div
          className={`flex items-center ${
            collapsed ? "justify-center" : "gap-2.5 px-2"
          } py-2 rounded-xl bg-slate-800/50 border border-slate-700/50`}
        >
          <div className="w-8 h-8 rounded-lg bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
          </div>
          {!collapsed && (
            <div className="flex-1 min-w-0">
              <p className="font-semibold text-xs text-slate-100 truncate">
                {currentUser?.name || "superadmin"}
              </p>
              <p className="text-[10px] text-emerald-400 font-medium truncate">
                Super Admin
              </p>
            </div>
          )}
          {!collapsed && (
            <button
              type="button"
              onClick={handleLogout}
              title="Sign Out"
              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition-colors shrink-0"
            >
              <LogOut className="w-4 h-4" />
            </button>
          )}
        </div>
        {collapsed && (
          <button
            type="button"
            onClick={handleLogout}
            title="Sign Out"
            className="w-full mt-2 p-2 rounded-xl text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition-colors flex justify-center"
          >
            <LogOut className="w-4 h-4" />
          </button>
        )}
      </div>
    </div>
  );

  return (
    <div className="flex h-screen bg-slate-950 text-slate-100 overflow-hidden transition-colors duration-200">
      {/* Desktop Full-Height Docked Sidebar */}
      <aside
        className={`relative hidden lg:flex flex-col bg-slate-900 border-r border-slate-700/60 transition-all duration-300 ease-in-out shrink-0 ${
          sidebarOpen ? "w-60" : "w-16"
        }`}
      >
        {renderSidebarContent(!sidebarOpen)}

        {/* Collapse / Expand Toggle */}
        <button
          type="button"
          onClick={() => setSidebarOpen((v) => !v)}
          className="absolute left-full -ml-px top-20 w-5 h-10 bg-slate-900 border border-l-0 border-slate-700/60 rounded-r-lg flex items-center justify-center text-slate-400 hover:text-slate-100 hover:bg-slate-800 transition-colors z-20 shadow-sm cursor-pointer"
          title={sidebarOpen ? "Collapse sidebar" : "Expand sidebar"}
        >
          {sidebarOpen ? (
            <ChevronsLeft className="w-3.5 h-3.5" />
          ) : (
            <ChevronsRight className="w-3.5 h-3.5" />
          )}
        </button>
      </aside>

      {/* Mobile Drawer Sidebar */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            className="absolute inset-0 bg-black/60 backdrop-blur-sm"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="absolute left-0 top-0 bottom-0 w-64 bg-slate-900 border-r border-slate-700/60 z-10 shadow-2xl">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              className="absolute top-4 right-3 p-1.5 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-slate-200 z-20"
            >
              <X className="w-4 h-4" />
            </button>
            {renderSidebarContent(false)}
          </aside>
        </div>
      )}

      {/* Right App Area (Header + Scrollable Main Content) */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {/* Top Bar */}
        <header className="h-16 bg-slate-900 border-b border-slate-700/60 px-4 sm:px-6 flex items-center justify-between gap-4 shrink-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800 transition-colors"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-100 truncate">
              <span>{activeNav?.label || "Super Admin"}</span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
            <div className="hidden md:block">
              <HeaderClock />
            </div>
            <FullscreenToggle />
            <ThemeToggle />
            <div className="h-5 w-px bg-slate-700/60 hidden sm:block" />
            <div className="hidden sm:flex items-center gap-2 px-2.5 py-1 rounded-xl bg-slate-800/60 border border-slate-700/60">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
              <span className="text-xs font-semibold text-slate-200">
                {currentUser?.name || "superadmin"}
              </span>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-rose-400 hover:bg-rose-500/10 border border-rose-500/25 hover:border-rose-500/40 transition-colors"
              title="Sign Out"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Logout</span>
            </button>
          </div>
        </header>

        {/* Scrollable Content Workspace */}
        <main className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-7">
          <Outlet />
        </main>
      </div>

      {/* Global SuperAdmin Toast Notifications */}
      <Toaster
        position="top-right"
        containerStyle={{ zIndex: 9999 }}
        toastOptions={{
          duration: 4000,
          style: {
            background: "#0f172a",
            color: "#f8fafc",
            border: "1px solid #334155",
            borderRadius: "12px",
            fontSize: "13px",
          },
          success: {
            iconTheme: { primary: "#10b981", secondary: "#ffffff" },
          },
          error: {
            iconTheme: { primary: "#ef4444", secondary: "#ffffff" },
          },
        }}
      />
    </div>
  );
}
