import axios, {
  type AxiosInstance,
  type AxiosRequestConfig,
  type AxiosResponse,
  type InternalAxiosRequestConfig,
} from "axios";
import { API_BASE_URL, API_TIMEOUT, STORAGE_KEYS } from "../utils/constants";
import { getLocalStorage, removeLocalStorage } from "../utils/helpers";
import {
  getActiveToken,
  getActiveUser,
  setBaseAuth,
  isImpersonatingInTab,
  hasBaseSuperAdminSession,
  clearImpersonationAuth,
  clearAllAuth,
} from "../utils/authStorage";
import type { ApiResponse, ApiError } from "../types";

// ─── Numeric Field Normalizer ────────────────────────────────────────────────
// API (PHP/MySQL) returns decimals as strings. Convert them to real numbers.

const NUMERIC_FIELDS = new Set<string>([
  // Prices
  "price", "unit_price", "mrp", "sale_price", "cost_price",
  // Totals
  "line_total", "subtotal", "tax_amount", "discount_amount",
  "grand_total", "round_subtotal", "amount", "amount_received",
  "amount_paid", "balance",
  // Quantities
  "quantity", "qty", "stock_qty", "available_qty", "capacity",
  // Rates / Percentages
  "tax_rate", "gst_rate", "discount_percent", "discount",
  // Numbers
  "round_number", "table_number", "session_number",
]);

function normalizeNumbers(data: unknown): unknown {
  if (data === null || data === undefined) return data;
  if (Array.isArray(data)) return data.map(normalizeNumbers);
  if (typeof data === "object") {
    const src = data as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(src)) {
      const val = src[key];
      if (
        NUMERIC_FIELDS.has(key) &&
        (typeof val === "string" || typeof val === "number") &&
        val !== ""
      ) {
        const num = typeof val === "number" ? val : parseFloat(val);
        out[key] = Number.isFinite(num) ? num : 0;
      } else {
        out[key] = normalizeNumbers(val);
      }
    }
    return out;
  }
  return data;
}

// ─── Axios Instance ──────────────────────────────────────────────────────────

const apiClient: AxiosInstance = axios.create({
  baseURL: API_BASE_URL,
  timeout: API_TIMEOUT,
  headers: {
    "Content-Type": "application/json",
    Accept: "application/json",
    "X-Requested-With": "XMLHttpRequest",
  },
});

// ─── Request Interceptor ─────────────────────────────────────────────────────

apiClient.interceptors.request.use(
  (config: InternalAxiosRequestConfig) => {
    const isCustomerPage =
      typeof window !== "undefined" &&
      window.location.pathname.startsWith("/table/");

    const customerSessionToken = getLocalStorage<string | null>(
      STORAGE_KEYS.CUSTOMER_SESSION_TOKEN,
      null
    );
    if (customerSessionToken && config.headers) {
      config.headers["X-Session-Token"] = customerSessionToken;
    }

    // On customer QR pages, do not leak staff Bearer JWT if a customer session token is active
    // (still allow explicit /auth/* calls to carry staff Bearer JWT if ever triggered)
    const isAuthEndpoint = String(config.url || "").startsWith("/auth/");
    const token = getActiveToken();
    if (token && config.headers && !(isCustomerPage && customerSessionToken && !isAuthEndpoint)) {
      config.headers.Authorization = `Bearer ${token}`;
    }

    if (config.headers) {
      config.headers["X-App-Client"] = "RMS-Frontend";
      config.headers["X-App-Version"] = "1.0.0";
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// ─── Response Interceptor ────────────────────────────────────────────────────

apiClient.interceptors.response.use(
  (response: AxiosResponse) => {
    // Normalize numeric strings across the entire response body
    if (response.data) {
      response.data = normalizeNumbers(response.data);
    }
    return response;
  },
  async (error) => {
    const originalRequest = error.config as AxiosRequestConfig & {
      _retry?: boolean;
    };

    if (error.response?.status === 401 && !originalRequest._retry) {
      originalRequest._retry = true;
      const isCustomerRoute = window.location.pathname.includes("/table/");
      const reqUrl = String(originalRequest?.url || "");

      if (isCustomerRoute) {
        // Customer session token invalid/expired — clear ONLY customer session token
        // (ignore /auth/* calls), NEVER destroy a staff/SuperAdmin session in the same browser!
        if (!reqUrl.startsWith("/auth/")) {
          removeLocalStorage(STORAGE_KEYS.CUSTOMER_SESSION_TOKEN);
        }
      } else if (isImpersonatingInTab() && hasBaseSuperAdminSession()) {
        // Short-lived impersonation token expired — return gracefully to SuperAdmin
        clearImpersonationAuth();
        if (!window.location.pathname.startsWith("/superadmin")) {
          window.location.href = "/superadmin/dashboard?imp_expired=1";
        }
      } else {
        // Attempt silent token refresh first before blowing away the user's session!
        const currentToken = getActiveToken();
        const isAuthEndpoint = reqUrl.startsWith("/auth/");
        const isBackgroundOrPolling =
          reqUrl.includes("/reports/") ||
          reqUrl.includes("/notifications/") ||
          reqUrl.includes("/system/");

        if (currentToken && !isAuthEndpoint) {
          try {
            const refreshRes = await axios.post(
              `${API_BASE_URL}/auth/refresh`,
              {},
              {
                headers: {
                  Authorization: `Bearer ${currentToken}`,
                  "X-App-Client": "RMS-Frontend",
                },
              }
            );
            const newToken = refreshRes.data?.data?.token;
            if (newToken) {
              setBaseAuth(newToken, getActiveUser());
              if (originalRequest.headers) {
                originalRequest.headers.Authorization = `Bearer ${newToken}`;
              }
              return apiClient(originalRequest);
            }
          } catch {
            // Refresh failed
          }
        }

        // If it was just a background polling or stats/report fetch, do NOT kick user out!
        if (isBackgroundOrPolling) {
          console.warn("Background request returned 401, preserving user session:", reqUrl);
          return Promise.reject(error);
        }

        clearAllAuth();
        if (window.location.pathname !== "/admin/login") {
          window.location.href = "/admin/login";
        }
      }
    }

    if (error.response?.status === 403) {
      console.warn("Access denied:", error.response.data?.message);
    }
    if (error.response?.status === 503) {
      console.warn("Service unavailable.");
    }

    const responseData = error.response?.data || {};
    const apiError: ApiError = {
      message:
        responseData.message || error.message || "An unexpected error occurred",
      code: responseData.code,
      status: error.response?.status,
      errors: responseData.errors,
    };
    return Promise.reject(apiError);
  }
);

// ─── Typed Request Helpers ───────────────────────────────────────────────────

export async function apiGet<T>(
  url: string,
  params?: Record<string, unknown>,
  config?: AxiosRequestConfig
): Promise<ApiResponse<T>> {
  const response = await apiClient.get<ApiResponse<T>>(url, { params, ...config });
  return response.data;
}

export async function apiPost<T>(
  url: string,
  data?: unknown,
  config?: AxiosRequestConfig
): Promise<ApiResponse<T>> {
  const response = await apiClient.post<ApiResponse<T>>(url, data, config);
  return response.data;
}

export async function apiPut<T>(
  url: string,
  data?: unknown,
  config?: AxiosRequestConfig
): Promise<ApiResponse<T>> {
  const response = await apiClient.put<ApiResponse<T>>(url, data, config);
  return response.data;
}

export async function apiPatch<T>(
  url: string,
  data?: unknown,
  config?: AxiosRequestConfig
): Promise<ApiResponse<T>> {
  const response = await apiClient.patch<ApiResponse<T>>(url, data, config);
  return response.data;
}

export async function apiDelete<T>(
  url: string,
  config?: AxiosRequestConfig
): Promise<ApiResponse<T>> {
  const response = await apiClient.delete<ApiResponse<T>>(url, config);
  return response.data;
}

export async function apiUpload<T>(
  url: string,
  formData: FormData,
  onProgress?: (percent: number) => void
): Promise<ApiResponse<T>> {
  const response = await apiClient.post<ApiResponse<T>>(url, formData, {
    headers: { "Content-Type": "multipart/form-data" },
    onUploadProgress: (progressEvent) => {
      if (onProgress && progressEvent.total) {
        const percent = Math.round(
          (progressEvent.loaded * 100) / progressEvent.total
        );
        onProgress(percent);
      }
    },
  });
  return response.data;
}

export async function checkApiHealth(): Promise<boolean> {
  try {
    await apiClient.get("/health", { timeout: 5000 });
    return true;
  } catch {
    return false;
  }
}

export default apiClient;