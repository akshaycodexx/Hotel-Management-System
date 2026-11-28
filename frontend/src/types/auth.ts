export type UserRole = "SuperAdmin" | "Admin" | "Accountant" | "Kitchen Staff" | "Waiter" | "Pending";

export interface ImpersonationMeta {
  active: boolean;
  actor_id: string;
  actor_name: string;
  actor_role: "SuperAdmin";
  started_at?: string | null;
  expires_at?: string | null;
  tenant_status?: string | null;
  jti?: string | null;
  parent_jti?: string | null;
}

export interface User {
  id: string;
  name: string;
  email?: string;
  role: UserRole;
  is_active: boolean;
  is_role_assigned?: boolean;
  tenant_id?: string | null;
  tenant_slug?: string | null;
  tenant_name?: string | null;
  tenant_status?: string | null;
  is_virtual_impersonation?: boolean;
  impersonation?: ImpersonationMeta | null;
  busy_source_name?: string;
  busy_super_user?: boolean;
  busy_last_synced_at?: string;
  last_login_at?: string;
  created_at?: string;
  updated_at?: string;
  busy_waiter_name?: string;
}

export interface LoginCredentials {
  username: string;
  password: string;
}

export interface LoginResponse {
  user: User;
  token: string;
  expires_at: string;
}

export interface AuthState {
  user: User | null;
  token: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  error: string | null;
}

export interface Permission {
  action: string;
  roles: UserRole[];
}

export const ROLE_PERMISSIONS: Record<string, UserRole[]> = {
  browse_menu: ["Admin", "Accountant", "Kitchen Staff", "Waiter"],
  approve_round: ["Admin", "Accountant"],
  reject_round: ["Admin", "Accountant"],
  view_kitchen_queue: ["Admin", "Kitchen Staff"],
  update_preparing_status: ["Admin", "Kitchen Staff"],
  mark_food_ready: ["Admin", "Kitchen Staff"],
  mark_food_served: ["Admin", "Waiter"],
  view_dining_sessions: ["Admin", "Accountant", "Waiter"],
  update_payment_status: ["Admin", "Accountant"],
  close_dining_session: ["Admin", "Accountant"],
  cancel_dining_session: ["Admin"],
  generate_reports: ["Admin", "Accountant"],
  manage_tables: ["Admin"],
  manage_users: ["Admin"],
  busy_sync_controls: ["Admin", "Accountant"],
  view_audit_logs: ["Admin", "Accountant"],
};

export function hasPermission(role: UserRole, action: string): boolean {
  const allowedRoles = ROLE_PERMISSIONS[action];
  if (!allowedRoles) return false;
  return allowedRoles.includes(role);
}