// src/api/superAdminApi.ts
import { apiGet, apiPost, apiPut, apiPatch, apiDelete } from "./axios";
import type {
  Tenant,
  TenantDetailResponse,
  TenantStaffUser,
  CreateTenantUserPayload,
  UpdateTenantUserPayload,
  SuperAdminDashboardStats,
  CreateTenantPayload,
  CreateTenantResponse,
  ImpersonateResponse,
} from "../types/tenant";

/**
 * Fetch platform-wide statistics for SuperAdmin Dashboard
 */
export async function fetchSuperAdminStats(params?: {
  period?: "monthly" | "yearly";
  year?: number | "all";
}): Promise<SuperAdminDashboardStats> {
  const res = await apiGet<SuperAdminDashboardStats>(
    "/superadmin/dashboard-stats",
    params as Record<string, unknown>
  );
  return res.data;
}

/**
 * List all restaurants / tenants
 */
export async function fetchTenants(params?: {
  search?: string;
  status?: string;
  plan?: string;
}): Promise<{ data: Tenant[]; count: number }> {
  const res = await apiGet<{ data: Tenant[]; count: number }>(
    "/superadmin/tenants",
    params as Record<string, unknown>
  );
  return res.data;
}

/**
 * Get full detail for a single restaurant
 */
export async function fetchTenantDetail(id: string): Promise<TenantDetailResponse> {
  const res = await apiGet<TenantDetailResponse>(`/superadmin/tenants/${id}`);
  return res.data;
}

/**
 * Onboard a new restaurant
 */
export async function createTenant(
  payload: CreateTenantPayload
): Promise<CreateTenantResponse> {
  const res = await apiPost<CreateTenantResponse>("/superadmin/tenants", payload);
  return res.data;
}

/**
 * Update restaurant details / subscription
 */
export async function updateTenant(
  id: string,
  payload: Partial<Tenant>
): Promise<{ data: Tenant; message: string }> {
  const res = await apiPut<{ data: Tenant; message: string }>(
    `/superadmin/tenants/${id}`,
    payload
  );
  return res.data;
}

/**
 * Kill Switch: Toggle restaurant active / suspended
 */
export async function toggleTenantStatus(
  id: string,
  targetStatus?: string
): Promise<{ id: string; name: string; status: string; is_active: boolean; message: string }> {
  const res = await apiPatch<{
    id: string;
    name: string;
    status: string;
    is_active: boolean;
    message: string;
  }>(`/superadmin/tenants/${id}/toggle-status`, { status: targetStatus });
  return res.data;
}

/**
 * Impersonate restaurant admin with 1 click
 */
export async function impersonateTenant(id: string): Promise<ImpersonateResponse> {
  const res = await apiPost<ImpersonateResponse>(
    `/superadmin/tenants/${id}/impersonate`
  );
  return res.data;
}

/**
 * Permanently delete a restaurant and all its data
 */
export async function deleteTenant(
  id: string
): Promise<{ id: string; name: string; slug: string; message: string }> {
  const res = await apiDelete<{
    id: string;
    name: string;
    slug: string;
    message: string;
  }>(`/superadmin/tenants/${id}`);
  return res.data;
}

/**
 * Create a new staff/admin user under a restaurant
 */
export async function createTenantUser(
  tenantId: string,
  payload: CreateTenantUserPayload
): Promise<{ user: TenantStaffUser; message: string }> {
  const res = await apiPost<{ user: TenantStaffUser; message: string }>(
    `/superadmin/tenants/${tenantId}/users`,
    payload
  );
  return res.data;
}

/**
 * Update a tenant user's username, password, name, email, role, or status
 */
export async function updateTenantUser(
  tenantId: string,
  userId: string,
  payload: UpdateTenantUserPayload
): Promise<{ user: TenantStaffUser; message: string }> {
  const res = await apiPut<{ user: TenantStaffUser; message: string }>(
    `/superadmin/tenants/${tenantId}/users/${userId}`,
    payload
  );
  return res.data;
}

/**
 * Activate or deactivate a specific tenant user
 */
export async function toggleTenantUserStatus(
  tenantId: string,
  userId: string,
  isActive?: boolean
): Promise<{ id: string; username: string; is_active: boolean; message: string }> {
  const res = await apiPatch<{
    id: string;
    username: string;
    is_active: boolean;
    message: string;
  }>(
    `/superadmin/tenants/${tenantId}/users/${userId}/toggle-status`,
    isActive !== undefined ? { is_active: isActive } : {}
  );
  return res.data;
}

/**
 * Permanently delete a specific tenant user
 */
export async function deleteTenantUser(
  tenantId: string,
  userId: string
): Promise<{ id: string; username: string; message: string }> {
  const res = await apiDelete<{ id: string; username: string; message: string }>(
    `/superadmin/tenants/${tenantId}/users/${userId}`
  );
  return res.data;
}

/**
 * Public Slug Resolver (No auth required)
 */
export async function resolveTenantSlug(slug: string): Promise<{
  id: string;
  name: string;
  slug: string;
  tagline?: string;
  currency: string;
  currency_symbol: string;
  status: string;
  is_operational: boolean;
}> {
  const res = await apiGet<{
    id: string;
    name: string;
    slug: string;
    tagline?: string;
    currency: string;
    currency_symbol: string;
    status: string;
    is_operational: boolean;
  }>(`/tenants/resolve/${slug}`);
  return res.data;
}
