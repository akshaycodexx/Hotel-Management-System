// src/types/tenant.ts
import type { User } from "./auth";

export type TenantStatus = "active" | "suspended" | "trial" | "expired";
export type SubscriptionPlan = "Full Suite" | string;

export interface Tenant {
  id: string;
  name: string;
  slug: string;
  tagline?: string | null;
  owner_name: string;
  owner_phone: string;
  owner_email?: string | null;
  address?: string | null;
  city?: string | null;
  state?: string | null;
  gst_number?: string | null;
  fssai_license?: string | null;
  currency: string;
  currency_symbol: string;
  status: TenantStatus;
  subscription_plan: SubscriptionPlan;
  subscription_price: number;
  subscription_start_date: string;
  subscription_end_date: string;
  max_tables: number;
  is_active: boolean;
  notes?: string | null;
  created_at: string;
  updated_at?: string;
  days_remaining?: number;
  table_count?: number;
  user_count?: number;
  total_user_count?: number;
  admin_username?: string | null;
  admin_user_id?: string | null;
  total_orders?: number;
  total_revenue?: number;
}

export interface TenantStaffUser {
  id: string;
  username: string;
  name: string;
  email?: string;
  role: string;
  is_active: boolean;
  last_login_at?: string;
}

export interface CreateTenantUserPayload {
  username: string;
  password: string;
  name?: string;
  email?: string;
  role?: "Admin" | "Accountant" | "Kitchen Staff" | "Waiter";
}

export interface UpdateTenantUserPayload {
  username?: string;
  password?: string;
  name?: string;
  email?: string;
  role?: "Admin" | "Accountant" | "Kitchen Staff" | "Waiter";
  is_active?: boolean;
}

export interface TenantTable {
  id: string;
  table_code: string;
  table_name: string;
  capacity: number;
  status: string;
  location?: string;
  is_active: boolean;
}

export interface TenantDetailResponse {
  tenant: Tenant;
  users: TenantStaffUser[];
  tables: TenantTable[];
}

export interface RevenueSeriesPoint {
  label: string;
  month?: number;
  year: number;
  subscription_revenue: number;
  order_revenue: number;
  total_revenue: number;
  new_tenants: number;
}

export type PaymentDueStatus = "overdue" | "due_soon" | "paid";

export interface PaymentSummary {
  paid_count: number;
  paid_amount: number;
  due_soon_count: number;
  due_soon_amount: number;
  overdue_count: number;
  overdue_amount: number;
  total_due_count: number;
  total_due_amount: number;
}

export interface DueTenantItem {
  id: string;
  name: string;
  slug: string;
  owner_name: string;
  owner_phone: string;
  city: string | null;
  admin_username?: string | null;
  status: TenantStatus;
  is_active: boolean;
  subscription_price: number;
  subscription_start_date: string;
  subscription_end_date: string;
  days_remaining: number;
  payment_status: PaymentDueStatus;
}

export interface UserRoleBreakdown {
  role: string;
  active_count: number;
  disabled_count: number;
  total_count: number;
}

export interface SuperAdminUserStats {
  total_staff_users: number;
  active_staff_users: number;
  disabled_staff_users: number;
  total_tenants: number;
  active_tenants: number;
  disabled_tenants: number;
  role_breakdown: UserRoleBreakdown[];
}

export interface SuperAdminDashboardStats {
  total_tenants: number;
  active_tenants: number;
  suspended_tenants: number;
  expiring_soon: number;
  total_tables: number;
  total_sessions: number;
  platform_total_revenue: number;
  mrr: number;
  recent_tenants: Array<{
    id: string;
    name: string;
    slug: string;
    owner_name: string;
    owner_phone: string;
    city: string | null;
    status: TenantStatus;
    subscription_plan: SubscriptionPlan;
    subscription_price?: number;
    subscription_end_date: string;
    created_at: string;
  }>;
  plan_distribution: Array<{
    subscription_plan: SubscriptionPlan;
    count: number;
  }>;
  revenue_period?: "monthly" | "yearly";
  revenue_year?: number | "all";
  available_years?: number[];
  revenue_series?: RevenueSeriesPoint[];
  payment_summary?: PaymentSummary;
  due_tenants?: DueTenantItem[];
  user_stats?: SuperAdminUserStats;
}

export interface CreateTenantPayload {
  name: string;
  slug?: string;
  tagline?: string;
  owner_name: string;
  owner_phone: string;
  owner_email?: string;
  address?: string;
  city?: string;
  state?: string;
  gst_number?: string;
  fssai_license?: string;
  subscription_plan: SubscriptionPlan;
  subscription_price?: number;
  duration_months?: number;
  max_tables?: number;
  admin_username?: string;
  admin_password?: string;
  admin_name?: string;
  notes?: string;
}

export interface CreateTenantResponse {
  tenant_id: string;
  name: string;
  slug: string;
  admin_username: string;
  admin_password?: string;
  table_count: number;
  message: string;
}

export interface ImpersonateResponse {
  token: string;
  expires_at: string;
  expires_in?: number;
  user: User;
  tenant: Tenant;
  redirect_url: string;
}

