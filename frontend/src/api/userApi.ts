// src/api/userApi.ts (UPDATED)
import { apiGet, apiPost } from "./axios";
import type { UserRole } from "../types/auth";

export interface UserListItem {
  name: string;
  is_super_user: boolean;
  role: UserRole | "Pending";
  is_role_assigned: boolean;
  is_active: boolean;
  busy_waiter_name?: string | null;
  busy_waiter_code: string | null;
  assigned_by?: string | null;
  assigned_at?: string | null;
  last_login_at?: string | null;
}

export async function getUsers(): Promise<UserListItem[]> {
  const response = await apiGet<UserListItem[]>("/users");
  return Array.isArray(response.data) ? response.data : [];
}

export async function assignUserRole(
  username: string,
  role: UserRole,
  password: string,
  busyWaiterName?: string,
  busyWaiterCode?: string 
): Promise<void> {
  await apiPost(`/users/${encodeURIComponent(username)}/assign-role`, {
    role,
    password,
    busy_waiter_name: busyWaiterName,
    busy_waiter_code: busyWaiterCode,
  });
}

/** Revoke role — user goes back to Pending. */
export async function revokeUserRole(username: string): Promise<void> {
  const encoded = encodeURIComponent(username);
  await apiPost(`/users/${encoded}/revoke-role`, {});
}

/** Deactivate a user. */
export async function deactivateUser(username: string): Promise<void> {
  const encoded = encodeURIComponent(username);
  await apiPost(`/users/${encoded}/deactivate`, {});
}

export async function reactivateUser(username: string): Promise<void> {
  const encoded = encodeURIComponent(username);
  await apiPost(`/users/${encoded}/reactivate`, {});
}

export interface BusyWaiter {
  Code: string;
  WaiterName: string;
  is_assigned: boolean;
}

/** Get list of waiters from Busy software. */
export async function getBusyWaiters(): Promise<BusyWaiter[]> {
  const response = await apiGet<BusyWaiter[]>("/users/waiters");
  return Array.isArray(response.data) ? response.data : [];
}