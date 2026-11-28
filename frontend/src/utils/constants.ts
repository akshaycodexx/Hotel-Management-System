// Application Constants
export const APP_NAME = "Restaurant Management System";
export const APP_VERSION = "1.0.0";
export const APP_SHORT_NAME = "RMS";

// API Configuration
export const API_BASE_URL = import.meta.env.VITE_API_URL || "/api";
export const API_TIMEOUT = 30000;
export const POLLING_INTERVAL = 10000; // 10 seconds
export const MENU_POLL_INTERVAL = 60000; // 1 minute
export const KITCHEN_POLL_INTERVAL = 5000; // 5 seconds

// Business Configuration
export const DEFAULT_TAX_RATE = 0.05; // 5% GST
export const BUSINESS_DATE_FORMAT = "yyyy-MM-dd";
export const DISPLAY_DATE_FORMAT = "dd MMM yyyy";
export const DISPLAY_TIME_FORMAT = "hh:mm a";
export const DISPLAY_DATETIME_FORMAT = "dd MMM yyyy, hh:mm a";

// Session Configuration
export const SESSION_IDLE_WARNING_MINUTES = 30;
export const APPROVAL_PENDING_ALERT_MINUTES = 5;
export const KITCHEN_PRIORITY_THRESHOLD_MINUTES = 15;
export const KITCHEN_DANGER_THRESHOLD_MINUTES = 25;

// Pagination
export const DEFAULT_PAGE_SIZE = 20;
export const KITCHEN_DISPLAY_PAGE_SIZE = 50;

// Local Storage Keys
export const STORAGE_KEYS = {
  AUTH_TOKEN: "rms_auth_token",
  USER_DATA: "rms_user_data",
  IMPERSONATION_TOKEN: "rms_imp_token",
  IMPERSONATION_USER: "rms_imp_user",
  CUSTOMER_SESSION_TOKEN: "rms_session_token",
  CART_DATA: "rms_cart_data",
  SESSION_DATA: "rms_session_data",
  TABLE_ID: "rms_table_id",
  THEME: "rms_theme",
  SIDEBAR_STATE: "rms_sidebar_state",
} as const;

// Route Paths
export const ROUTES = {
  // Auth
  LOGIN: "/admin/login",

  // Customer
  CUSTOMER_LANDING: "/table/:tableId",
  CUSTOMER_MENU: "/table/:tableId/menu",
  CUSTOMER_CART: "/table/:tableId/cart",
  CUSTOMER_TRACKING: "/table/:tableId/tracking",
  CUSTOMER_BILL: "/table/:tableId/bill",
  CUSTOMER_PAYMENT: "/table/:tableId/payment",

  // Admin
  ADMIN_DASHBOARD: "/admin/dashboard",
  ADMIN_POS: "/admin/pos",
  ADMIN_TABLES: "/admin/tables",
  ADMIN_MENU: "/admin/menu",
  ADMIN_SESSIONS: "/admin/sessions",
  ADMIN_REPORTS: "/admin/reports",
  ADMIN_USERS: "/admin/users",
  ADMIN_SETTINGS: "/admin/settings",
  ADMIN_AUDIT: "/admin/audit",
  ADMIN_BUSY: "/admin/busy-config",

  // Accountant
  ACCOUNTANT_POS: "/accountant/pos",
  ACCOUNTANT_REVIEW: "/accountant/review",
  ACCOUNTANT_PAYMENT: "/accountant/payment",

  // Kitchen
  KITCHEN_DISPLAY: "/kitchen/display",

  WAITER_DASHBOARD: "/waiter/dashboard",

  // Super Admin SaaS Platform
  SUPERADMIN_DASHBOARD: "/superadmin/dashboard",
  SUPERADMIN_TENANTS: "/superadmin/tenants",
  SUPERADMIN_NEW_TENANT: "/superadmin/tenants/new",
  SUPERADMIN_SUBSCRIPTIONS: "/superadmin/subscriptions",
  SUPERADMIN_LAUNCH_TENANT: "/superadmin/launch-tenant/:tenantId",

  // Not Found
  NOT_FOUND: "*",
} as const;

// Notification Events
export const NOTIFICATION_EVENTS = {
  ROUND_LOCKED: "round_locked",
  ROUND_APPROVED: "round_approved",
  ROUND_REJECTED: "round_rejected",
  FOOD_READY: "food_ready",
  PAYMENT_PENDING: "payment_pending",
  BUSY_SYNC_FAILURE: "busy_sync_failure",
  SESSION_IDLE: "session_idle",
} as const;

// Colors for Charts
export const CHART_COLORS = {
  primary: "#ea580c",
  secondary: "#3b82f6",
  success: "#10b981",
  warning: "#f59e0b",
  danger: "#ef4444",
  purple: "#8b5cf6",
  cyan: "#06b6d4",
  pink: "#ec4899",
  teal: "#14b8a6",
  indigo: "#6366f1",
} as const;

// Table Status Colors
export const TABLE_STATUS_COLORS = {
  Available: "bg-emerald-500/20 text-emerald-400 border-emerald-500/30",
  Occupied: "bg-red-500/20 text-red-400 border-red-500/30",
  Reserved: "bg-amber-500/20 text-amber-400 border-amber-500/30",
  Inactive: "bg-slate-500/20 text-slate-400 border-slate-500/30",
} as const;

// Session Status Colors
export const SESSION_STATUS_COLORS = {
  Created: "bg-blue-500/20 text-blue-400 border-blue-500/30",
  Active: "bg-emerald-500/20 text-emerald-400 border-emerald-500/30",
  Billed: "bg-amber-500/20 text-amber-400 border-amber-500/30",
  Closed: "bg-slate-500/20 text-slate-400 border-slate-500/30",
  Archived: "bg-purple-500/20 text-purple-400 border-purple-500/30",
  Cancelled: "bg-red-500/20 text-red-400 border-red-500/30",
} as const;

// Spice Level Config
export const SPICE_LEVEL_CONFIG = {
  mild: { label: "Mild", color: "text-emerald-400" },
  medium: { label: "Medium", color: "text-amber-400" },
  hot: { label: "Hot", color: "text-orange-400" },
  extra_hot: { label: "Extra Hot", color: "text-red-400" },
} as const;

// Currency
export const CURRENCY_SYMBOL = "₹";
export const CURRENCY_CODE = "INR";