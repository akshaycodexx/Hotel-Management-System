// src/utils/authStorage.ts
// Single source of truth for Dual-Layer Auth Persistence:
//   - Base login session (Normal Staff / SuperAdmin) → localStorage
//   - Tab-scoped SuperAdmin Impersonation override  → sessionStorage
//
// Why this matters:
//   1. SuperAdmin's base token is NEVER destroyed when inspecting a restaurant.
//   2. Multiple tabs (SuperAdmin + Restro A + Restro B) NEVER clobber each other.
//   3. Closing an impersonation tab automatically cleans up sessionStorage.

import { STORAGE_KEYS } from "./constants";
import { getLocalStorage, setLocalStorage, removeLocalStorage } from "./helpers";
import type { User } from "../types/auth";

function getSessionItem<T>(key: string, fallback: T): T {
  try {
    const raw = sessionStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function setSessionItem<T>(key: string, value: T): void {
  try {
    sessionStorage.setItem(key, JSON.stringify(value));
  } catch {
    console.warn(`Failed to save to sessionStorage: ${key}`);
  }
}

function removeSessionItem(key: string): void {
  try {
    sessionStorage.removeItem(key);
  } catch {
    // ignore
  }
}

/**
 * Returns the active Bearer token for the current browser tab.
 * Impersonation token in sessionStorage takes precedence over base localStorage token.
 */
export function getActiveToken(): string | null {
  const impToken = getSessionItem<string | null>(STORAGE_KEYS.IMPERSONATION_TOKEN, null);
  if (impToken) return impToken;
  return getLocalStorage<string | null>(STORAGE_KEYS.AUTH_TOKEN, null);
}

/**
 * Returns the active User object for the current browser tab.
 */
export function getActiveUser(): User | null {
  const impToken = getSessionItem<string | null>(STORAGE_KEYS.IMPERSONATION_TOKEN, null);
  const impUser = getSessionItem<User | null>(STORAGE_KEYS.IMPERSONATION_USER, null);
  if (impToken && impUser) return impUser;
  return getLocalStorage<User | null>(STORAGE_KEYS.USER_DATA, null);
}

/**
 * Returns true if the current browser tab is operating under a SuperAdmin impersonation session.
 */
export function isImpersonatingInTab(): boolean {
  const impToken = getSessionItem<string | null>(STORAGE_KEYS.IMPERSONATION_TOKEN, null);
  const impUser = getSessionItem<User | null>(STORAGE_KEYS.IMPERSONATION_USER, null);
  return Boolean(impToken && (impUser?.impersonation?.active ?? true));
}

/**
 * Returns the base (non-impersonated) token & user stored in localStorage.
 */
export function getBaseAuth(): { token: string | null; user: User | null } {
  return {
    token: getLocalStorage<string | null>(STORAGE_KEYS.AUTH_TOKEN, null),
    user: getLocalStorage<User | null>(STORAGE_KEYS.USER_DATA, null),
  };
}

/**
 * Checks whether localStorage holds an underlying SuperAdmin session.
 */
export function hasBaseSuperAdminSession(): boolean {
  const { token, user } = getBaseAuth();
  return Boolean(token && user && user.role === "SuperAdmin");
}

/**
 * Persist standard login session in localStorage.
 */
export function setBaseAuth(token: string | null, user: User | null): void {
  if (token) {
    setLocalStorage(STORAGE_KEYS.AUTH_TOKEN, token);
  } else {
    removeLocalStorage(STORAGE_KEYS.AUTH_TOKEN);
  }
  if (user) {
    setLocalStorage(STORAGE_KEYS.USER_DATA, user);
  } else {
    removeLocalStorage(STORAGE_KEYS.USER_DATA);
  }
}

/**
 * Persist tab-scoped impersonation session ONLY in sessionStorage.
 * Leaves localStorage SuperAdmin session completely untouched!
 */
export function setImpersonationAuth(token: string, user: User): void {
  setSessionItem(STORAGE_KEYS.IMPERSONATION_TOKEN, token);
  setSessionItem(STORAGE_KEYS.IMPERSONATION_USER, user);
}

/**
 * Clear ONLY the current tab's impersonation session (base SuperAdmin session remains intact).
 */
export function clearImpersonationAuth(): void {
  removeSessionItem(STORAGE_KEYS.IMPERSONATION_TOKEN);
  removeSessionItem(STORAGE_KEYS.IMPERSONATION_USER);
}

/**
 * Clear base login auth from localStorage.
 */
export function clearBaseAuth(): void {
  removeLocalStorage(STORAGE_KEYS.AUTH_TOKEN);
  removeLocalStorage(STORAGE_KEYS.USER_DATA);
}

/**
 * Full sign-out: clears BOTH tab-scoped impersonation AND shared base auth.
 */
export function clearAllAuth(): void {
  clearImpersonationAuth();
  clearBaseAuth();
}
