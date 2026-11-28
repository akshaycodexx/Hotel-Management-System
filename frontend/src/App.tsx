// src/App.tsx
import React, { Suspense, lazy, useEffect, useRef, useState } from "react";
import {
  Routes,
  Route,
  Navigate,
  useLocation,
  useNavigate,
  useParams,
} from "react-router-dom";
import toast from "react-hot-toast";
import {
  useIsAuthenticated,
  useCurrentUser,
  useAppDispatch,
  useIsImpersonating,
} from "./store/hooks";
import {
  fetchCurrentUser,
  clearAuth,
  exitImpersonation,
} from "./store/slices/authSlice";
import { recomputeAll } from "./store/slices/cartSlice";
import ChefLoader from "./components/ChefLoader";
import ImpersonationBanner from "./components/common/ImpersonationBanner";
import { ROUTES } from "./utils/constants";
import { clearAppStorage } from "./utils/helpers";
import {
  clearAllAuth,
  clearImpersonationAuth,
  hasBaseSuperAdminSession,
  isImpersonatingInTab,
} from "./utils/authStorage";
import { startRestaurantImpersonation } from "./utils/impersonation";
import { onLiveEvent } from "./utils/liveSync";
import type { UserRole } from "./types/auth";
import { getSetupStatus, type SetupStatus } from "./api/setupApi";
import BusySetupWizard from "./pages/setup/BusySetupWizard";
import CustomerPaymentPage from "./pages/customer/CustomerPaymentPage";
import WaiterDashboard from "./pages/waiter/WaiterDashboard";

// ─── Lazy-loaded Layouts ─────────────────────────────────────────────────────
const CustomerLayout = lazy(() => import("./layouts/CustomerLayout"));
const AdminLayout = lazy(() => import("./layouts/AdminLayout"));
const KitchenLayout = lazy(() => import("./layouts/KitchenLayout"));
const AccountantLayout = lazy(() => import("./layouts/AccountantLayout"));
const SuperAdminLayout = lazy(() => import("./layouts/SuperAdminLayout"));
const SuperAdminDashboardPage = lazy(() => import("./pages/superadmin/SuperAdminDashboardPage"));
const TenantsListPage = lazy(() => import("./pages/superadmin/TenantsListPage"));
const NewTenantPage = lazy(() => import("./pages/superadmin/NewTenantPage"));
const SubscriptionsPage = lazy(() => import("./pages/superadmin/SubscriptionsPage"));

// ─── Lazy-loaded Pages — Customer ────────────────────────────────────────────
const LandingPage = lazy(() => import("./pages/customer/LandingPage"));
const MenuPage = lazy(() => import("./pages/customer/MenuPage"));
const CartPage = lazy(() => import("./pages/customer/CartPage"));
const TrackingPage = lazy(() => import("./pages/customer/TrackingPage"));
const BillPage = lazy(() => import("./pages/customer/BillPage"));

// ─── Lazy-loaded Pages — Auth ────────────────────────────────────────────────
const LoginPage = lazy(() => import("./pages/auth/LoginPage"));

// ─── Lazy-loaded Pages — Admin ───────────────────────────────────────────────
const DashboardPage = lazy(() => import("./pages/admin/DashboardPage"));
const TablesPage = lazy(() => import("./pages/admin/TablesPage"));
const MenuManagementPage = lazy(() => import("./pages/admin/MenuManagementPage"));
const SessionsPage = lazy(() => import("./pages/admin/SessionsPage"));
const ReportsPage = lazy(() => import("./pages/admin/ReportsPage"));
const UsersPage = lazy(() => import("./pages/admin/UsersPage"));
const SettingsPage = lazy(() => import("./pages/admin/SettingsPage"));
const AuditPage = lazy(() => import("./pages/admin/AuditPage"));
const BusyConfigPage = lazy(() => import("./pages/admin/BusyConfigPage"));
const PosTerminalPage = lazy(() => import("./pages/pos/PosTerminalPage"));

// ─── Lazy-loaded Pages — Accountant ──────────────────────────────────────────
const ReviewPage = lazy(() => import("./pages/accountant/ReviewPage"));
const PaymentPage = lazy(() => import("./pages/accountant/PaymentPage"));

// ─── Lazy-loaded Pages — Kitchen ─────────────────────────────────────────────
const KitchenDisplayPage = lazy(() => import("./pages/kitchen/KitchenDisplayPage"));

// ─── Not Found ───────────────────────────────────────────────────────────────
const NotFoundPage = lazy(() => import("./pages/NotFoundPage"));

// ═══════════════════════════════════════════════════════════════════════════
// IMPERSONATION BRIDGES (Browser Back Auto-Exit & Secure New-Tab Launcher)
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Automatically exits impersonation when a SuperAdmin presses Browser Back (or navigates
 * directly) to any `/superadmin/*` route while inspecting a restaurant.
 */
function ImpersonationExitBridge() {
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const startedRef = useRef(false);

  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;

    dispatch(exitImpersonation())
      .unwrap()
      .then(() => {
        toast.success("Returned to SuperAdmin Dashboard");
      })
      .catch(() => {
        navigate(ROUTES.LOGIN, { replace: true });
      });
  }, [dispatch, navigate]);

  return <ChefLoader />;
}

/**
 * Secure New-Tab Restaurant Inspector Launcher:
 * Reads base SuperAdmin token from localStorage, calls POST /superadmin/tenants/:id/impersonate,
 * stores the impersonation token strictly in THIS tab's sessionStorage, and opens `/admin/dashboard`.
 * Zero JWTs ever appear in URLs!
 */
function LaunchTenantImpersonation() {
  const { tenantId } = useParams<{ tenantId: string }>();
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const startedRef = useRef(false);

  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;

    // Ensure this new tab uses the base SuperAdmin session (never a stale tab token)
    clearImpersonationAuth();

    if (!hasBaseSuperAdminSession()) {
      navigate(ROUTES.LOGIN, { replace: true });
      return;
    }

    if (!tenantId) {
      navigate(ROUTES.SUPERADMIN_TENANTS, { replace: true });
      return;
    }

    startRestaurantImpersonation(tenantId, dispatch, navigate, { replace: true }).catch(
      (err: unknown) => {
        const msg =
          typeof err === "string"
            ? err
            : (err as { message?: string })?.message || "Failed to open restaurant";
        toast.error(msg);
        navigate(ROUTES.SUPERADMIN_DASHBOARD, { replace: true });
      }
    );
  }, [tenantId, dispatch, navigate]);

  return <ChefLoader />;
}

// ═══════════════════════════════════════════════════════════════════════════
// AUTH GUARD
// ═══════════════════════════════════════════════════════════════════════════

interface ProtectedRouteProps {
  children: React.ReactNode;
  allowedRoles?: UserRole[];
}

const ROLE_DEFAULT_ROUTE: Partial<Record<UserRole, string>> = {
  SuperAdmin: ROUTES.SUPERADMIN_DASHBOARD,
  Admin: ROUTES.ADMIN_DASHBOARD,
  Accountant: ROUTES.ACCOUNTANT_PAYMENT,
  "Kitchen Staff": ROUTES.KITCHEN_DISPLAY,
  Waiter: ROUTES.WAITER_DASHBOARD,
};

function ProtectedRoute({ children, allowedRoles }: ProtectedRouteProps) {
  const dispatch = useAppDispatch();
  const isAuthenticated = useIsAuthenticated();
  const user = useCurrentUser();
  const isImpersonating = useIsImpersonating();
  const location = useLocation();

  // Not logged in → login page
  if (!isAuthenticated) {
    return <Navigate to={ROUTES.LOGIN} state={{ from: location }} replace />;
  }

  // Pending users → clear session + redirect with message
  if (user && (user.role === "Pending" || user.is_role_assigned === false)) {
    dispatch(clearAuth());
    clearAllAuth();
    clearAppStorage();
    return (
      <Navigate
        to={ROUTES.LOGIN}
        state={{
          message:
            "Your account is awaiting role assignment from an administrator. Please try again once your role is assigned.",
          messageType: "warning",
        }}
        replace
      />
    );
  }

  // Seamless Browser Back support: if SuperAdmin is inspecting a restaurant and navigates
  // back to any SuperAdmin route, automatically exit impersonation instead of trapping them!
  if (
    allowedRoles?.includes("SuperAdmin") &&
    (isImpersonating || isImpersonatingInTab())
  ) {
    return <ImpersonationExitBridge />;
  }

  // Role gate
  if (allowedRoles && user && !allowedRoles.includes(user.role)) {
    const destination = ROLE_DEFAULT_ROUTE[user.role] ?? ROUTES.LOGIN;
    return <Navigate to={destination} replace />;
  }

  return <>{children}</>;
}

// ═══════════════════════════════════════════════════════════════════════════
// INITIALIZERS
// ═══════════════════════════════════════════════════════════════════════════

function AuthInitializer({ children }: { children: React.ReactNode }) {
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const location = useLocation();
  const isAuthenticated = useIsAuthenticated();
  const user = useCurrentUser();

  // Hydrate fresh user (and server-verified impersonation metadata) on mount/refresh
  // Skip on the new-tab impersonation launcher and public customer QR routes
  useEffect(() => {
    if (
      isAuthenticated &&
      !location.pathname.startsWith("/superadmin/launch-tenant/") &&
      !location.pathname.startsWith("/table/")
    ) {
      dispatch(fetchCurrentUser());
    }
  }, [isAuthenticated, dispatch]);

  // Cross-tab full logout synchronization
  useEffect(() => {
    return onLiveEvent("AUTH_LOGOUT", () => {
      clearAllAuth();
      dispatch(clearAuth());
      if (!location.pathname.startsWith("/table")) {
        navigate(ROUTES.LOGIN, { replace: true });
      }
    });
  }, [dispatch, navigate, location.pathname]);

  // Show helpful notice if redirected back after impersonation TTL expiry
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    if (params.get("imp_expired") === "1") {
      toast("Restaurant inspection session expired — returned to SuperAdmin", {
        icon: "⏱️",
      });
      params.delete("imp_expired");
      const nextSearch = params.toString();
      navigate(
        { pathname: location.pathname, search: nextSearch ? `?${nextSearch}` : "" },
        { replace: true }
      );
    }
  }, [location.pathname, location.search, navigate]);

  // Keep unused variable satisfied in strict checks
  void user;

  return <>{children}</>;
}

function CartInitializer({ children }: { children: React.ReactNode }) {
  const dispatch = useAppDispatch();

  useEffect(() => {
    dispatch(recomputeAll());
  }, [dispatch]);

  return <>{children}</>;
}

// ═══════════════════════════════════════════════════════════════════════════
// HELPERS
// ═══════════════════════════════════════════════════════════════════════════

function SuspenseFallback() {
  return (
    <div className="flex-1 flex items-center justify-center min-h-[40vh] p-6 animate-in fade-in duration-200">
      <div className="flex items-center gap-2.5 px-4 py-2 rounded-full bg-slate-900/90 dark:bg-slate-900/90 border border-slate-700/60 shadow-xl text-slate-300 text-xs font-semibold">
        <span className="w-3.5 h-3.5 border-2 border-orange-500 border-t-transparent rounded-full animate-spin" />
        <span>Loading module...</span>
      </div>
    </div>
  );
}

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}

// ═══════════════════════════════════════════════════════════════════════════
// APP (routes only — providers live in main.tsx)
// ═══════════════════════════════════════════════════════════════════════════

export default function App() {
  const location = useLocation();
  const isImpersonating = useIsImpersonating();
  const [setupStatus, setSetupStatus] = useState<SetupStatus | null>(null);
  const [isCheckingSetup, setIsCheckingSetup] = useState(true);

  const isSuperAdminRoute = location.pathname.startsWith("/superadmin");
  const isLoginRoute = location.pathname === ROUTES.LOGIN;
  const isCustomerRoute =
    location.pathname.startsWith("/table") ||
    location.pathname.startsWith("/menu") ||
    location.pathname.startsWith("/cart") ||
    location.pathname.startsWith("/tracking") ||
    location.pathname.startsWith("/bill") ||
    location.pathname.startsWith("/payment");

  const skipSetupCheck =
    isCustomerRoute ||
    isSuperAdminRoute ||
    isLoginRoute ||
    isImpersonating ||
    isImpersonatingInTab();

  // Check setup status only for operational restaurant admin/staff routes
  useEffect(() => {
    if (!skipSetupCheck) {
      checkSetup();
    } else {
      setIsCheckingSetup(false);
    }
  }, [skipSetupCheck]);

  const checkSetup = async () => {
    setIsCheckingSetup(true);
    try {
      const status = await getSetupStatus();
      setSetupStatus(status);
    } catch {
      setSetupStatus({
        is_configured: false,
        is_connected: false,
        config_type: null,
        error: "Cannot reach server.",
      });
    } finally {
      setIsCheckingSetup(false);
    }
  };

  if (isCheckingSetup && !skipSetupCheck) {
    return <ChefLoader />;
  }

  // Setup required — show wizard ONLY for unconfigured local restaurant desktop routes
  if (
    !skipSetupCheck &&
    setupStatus &&
    (!setupStatus.is_configured || !setupStatus.is_connected)
  ) {
    return (
      <BusySetupWizard
        onConfigured={checkSetup}
        error={setupStatus.error}
      />
    );
  }

  return (
    <AuthInitializer>
      <CartInitializer>
        <ScrollToTop />
        <ImpersonationBanner />
        <Suspense fallback={<SuspenseFallback />}>
          <Routes>
            {/* ═══ CUSTOMER ROUTES ═══ */}
            <Route element={<CustomerLayout />}>
              <Route path={ROUTES.CUSTOMER_LANDING} element={<LandingPage />} />
              <Route path={ROUTES.CUSTOMER_MENU} element={<MenuPage />} />
              <Route path={ROUTES.CUSTOMER_CART} element={<CartPage />} />
              <Route path={ROUTES.CUSTOMER_TRACKING} element={<TrackingPage />} />
              <Route path={ROUTES.CUSTOMER_BILL} element={<BillPage />} />
              <Route path={ROUTES.CUSTOMER_PAYMENT} element={<CustomerPaymentPage />} />
            </Route>

            {/* ═══ SUPER ADMIN NEW-TAB TENANT LAUNCHER (standalone, never wrapped in exit bridge) ═══ */}
            <Route
              path={ROUTES.SUPERADMIN_LAUNCH_TENANT}
              element={<LaunchTenantImpersonation />}
            />

            {/* ═══ SUPER ADMIN SAAS PLATFORM ROUTES ═══ */}
            <Route
              element={
                <ProtectedRoute allowedRoles={["SuperAdmin"]}>
                  <SuperAdminLayout />
                </ProtectedRoute>
              }
            >
              <Route path={ROUTES.SUPERADMIN_DASHBOARD} element={<SuperAdminDashboardPage />} />
              <Route path={ROUTES.SUPERADMIN_TENANTS} element={<TenantsListPage />} />
              <Route path={ROUTES.SUPERADMIN_NEW_TENANT} element={<NewTenantPage />} />
              <Route path={ROUTES.SUPERADMIN_SUBSCRIPTIONS} element={<SubscriptionsPage />} />
            </Route>

            {/* ═══ AUTH ROUTES ═══ */}
            <Route path={ROUTES.LOGIN} element={<LoginPage />} />

            {/* ═══ ADMIN ROUTES ═══ */}
            <Route
              element={
                <ProtectedRoute allowedRoles={["Admin"]}>
                  <AdminLayout />
                </ProtectedRoute>
              }
            >
              <Route path={ROUTES.ADMIN_DASHBOARD} element={<DashboardPage />} />
              <Route path={ROUTES.ADMIN_POS} element={<PosTerminalPage />} />
              <Route path={ROUTES.ADMIN_TABLES} element={<TablesPage />} />
              <Route path={ROUTES.ADMIN_MENU} element={<MenuManagementPage />} />
              <Route path={ROUTES.ADMIN_SESSIONS} element={<SessionsPage />} />
              <Route path={ROUTES.ADMIN_REPORTS} element={<ReportsPage />} />
              <Route path={ROUTES.ADMIN_USERS} element={<UsersPage />} />
              <Route path={ROUTES.ADMIN_SETTINGS} element={<SettingsPage />} />
              <Route path={ROUTES.ADMIN_AUDIT} element={<AuditPage />} />
              <Route path={ROUTES.ADMIN_BUSY} element={<BusyConfigPage />} />
            </Route>

            {/* ═══ REVIEW — Admin, Accountant, Waiter ═══ */}
            <Route
              element={
                <ProtectedRoute allowedRoles={["Admin", "Accountant", "Waiter"]}>
                  <AccountantLayout />
                </ProtectedRoute>
              }
            >
              <Route path={ROUTES.ACCOUNTANT_REVIEW} element={<ReviewPage />} />
            </Route>

            {/* ═══ PAYMENTS — Admin, Accountant only ═══ */}
            <Route
              element={
                <ProtectedRoute allowedRoles={["Admin", "Accountant"]}>
                  <AccountantLayout />
                </ProtectedRoute>
              }
            >
              <Route path={ROUTES.ACCOUNTANT_PAYMENT} element={<PaymentPage />} />
              <Route path={ROUTES.ACCOUNTANT_POS} element={<PosTerminalPage />} />
            </Route>

            <Route
              element={
                <ProtectedRoute allowedRoles={["Admin", "Waiter"]}>
                  <WaiterDashboard />
                </ProtectedRoute>
              }
            >
              <Route path={ROUTES.WAITER_DASHBOARD} element={<WaiterDashboard />} />
            </Route>

            {/* ═══ KITCHEN ROUTES — Kitchen Staff + Waiter + Admin ═══ */}
            <Route
              element={
                <ProtectedRoute allowedRoles={["Admin", "Kitchen Staff", "Waiter"]}>
                  <KitchenLayout />
                </ProtectedRoute>
              }
            >
              <Route path={ROUTES.KITCHEN_DISPLAY} element={<KitchenDisplayPage />} />
            </Route>

            {/* ═══ ROOT REDIRECT ═══ */}
            <Route path="/" element={<Navigate to={ROUTES.LOGIN} replace />} />

            {/* ═══ 404 ═══ */}
            <Route path={ROUTES.NOT_FOUND} element={<NotFoundPage />} />
            <Route path="*" element={<NotFoundPage />} />
          </Routes>
        </Suspense>
      </CartInitializer>
    </AuthInitializer>
  );
}
