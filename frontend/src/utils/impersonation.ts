// src/utils/impersonation.ts
// Race-free impersonation transition helper:
// Calls the backend while SuperAdmin context is still active, writes ONLY to tab-scoped
// sessionStorage, and batches Redux commit + React Router navigation in the SAME synchronous tick
// so SuperAdmin ProtectedRoute NEVER sees isImpersonating=true on a /superadmin/* URL!

import type { NavigateFunction } from "react-router-dom";
import type { AppDispatch } from "../store";
import { impersonateTenant } from "../api/superAdminApi";
import { commitImpersonation } from "../store/slices/authSlice";
import { setImpersonationAuth } from "./authStorage";
import { clearRestaurantSettingsCache } from "../hooks/useRestaurantSettings";
import { ROUTES } from "./constants";

export async function startRestaurantImpersonation(
  tenantId: string,
  dispatch: AppDispatch,
  navigate: NavigateFunction,
  options?: { replace?: boolean }
): Promise<void> {
  const response = await impersonateTenant(tenantId);

  if (!response?.token || !response?.user) {
    throw new Error("Invalid impersonation response from server.");
  }

  // 1. Persist strictly in THIS tab's sessionStorage (base SuperAdmin in localStorage untouched!)
  setImpersonationAuth(response.token, response.user);
  clearRestaurantSettingsCache();

  // 2. Batch Redux state switch + navigation to /admin/dashboard in the same synchronous tick
  //    so ProtectedRoute on /superadmin/* never re-renders with impersonation active!
  dispatch(commitImpersonation({ token: response.token, user: response.user }));
  navigate(response.redirect_url || ROUTES.ADMIN_DASHBOARD, {
    replace: options?.replace ?? false,
  });
}
