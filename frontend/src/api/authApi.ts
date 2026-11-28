import { apiGet, apiPost } from "./axios";
// import type { LoginCredentials, User } from "../types/auth";
import type { LoginResponse, LoginCredentials, User } from "../types/auth";


// interface LoginResponse {
//   user: User;
//   token: string;
//   expires_at?: string;
// }

const AUTH_ENDPOINTS = {
  LOGIN: "/auth/login",
  LOGOUT: "/auth/logout",
  ME: "/auth/me",
  REFRESH: "/auth/refresh",
  CHANGE_PASSWORD: "/auth/change-password",
  EXIT_IMPERSONATION: "/auth/impersonation/exit",
} as const;

/**
 * Login with email and password
 */
export async function login(
  credentials: LoginCredentials
): Promise<LoginResponse> {
  const response = await apiPost<LoginResponse>(
    AUTH_ENDPOINTS.LOGIN,{
    username: credentials.username,
    password: credentials.password,
  });
  return response.data;
}

/**
 * Logout and invalidate the token
 */
export async function logout(): Promise<void> {
  await apiPost(AUTH_ENDPOINTS.LOGOUT);
}

/**
 * Get the currently authenticated user
 */
export async function getMe(): Promise<User> {
  const response = await apiGet<User>(AUTH_ENDPOINTS.ME);
  return response.data;
}

/**
 * Refresh the authentication token
 */
export async function refreshToken(): Promise<{ token: string }> {
  const response = await apiPost<{ token: string }>(AUTH_ENDPOINTS.REFRESH);
  return response.data;
}

/**
 * Change the user's password
 */
export async function changePassword(payload: {
  current_password: string;
  new_password: string;
  confirm_password: string;
}): Promise<void> {
  await apiPost(AUTH_ENDPOINTS.CHANGE_PASSWORD, payload);
}

/**
 * Exit active SuperAdmin impersonation session cleanly, revoking impersonation JTI
 * and restoring a verified SuperAdmin token.
 */
export async function exitImpersonationApi(): Promise<LoginResponse & { redirect_url?: string }> {
  const response = await apiPost<LoginResponse & { redirect_url?: string }>(
    AUTH_ENDPOINTS.EXIT_IMPERSONATION
  );
  return response.data;
}