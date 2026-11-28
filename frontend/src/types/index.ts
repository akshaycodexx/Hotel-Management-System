// Re-export all types for convenient imports
export * from "./auth";
export * from "./menu";
export * from "./session";
export * from "./round";
export * from "./kitchen";
export * from "./payment";

// Shared utility types
export interface ApiResponse<T> {
  success: boolean;
  data: T;
  message?: string;
  errors?: Record<string, string[]>;
  meta?: PaginationMeta;
}

export interface PaginationMeta {
  total: number;
  per_page: number;
  current_page: number;
  last_page: number;
  from: number;
  to: number;
}

export interface PaginatedRequest {
  page?: number;
  per_page?: number;
  sort_by?: string;
  sort_order?: "asc" | "desc";
}

export interface ApiError {
  message: string;
  code?: string;
  status?: number;
  errors?: Record<string, string[]>;
}

export interface SelectOption<T = string> {
  value: T;
  label: string;
  disabled?: boolean;
  icon?: string;
  description?: string;
}

export interface NotificationItem {
  id: string;
  type: "success" | "error" | "warning" | "info";
  title: string;
  message: string;
  timestamp: string;
  is_read: boolean;
  action_url?: string;
  action_label?: string;
  related_entity?: string;
  related_id?: string;
}

export interface NotificationState {
  notifications: NotificationItem[];
  unread_count: number;
  isLoading: boolean;
}

export interface AuditLogEntry {
  id: string;
  log_code: string;
  timestamp: string;
  event_type: string;
  session_id?: string;
  round_id?: string;
  performed_by?: string;
  performed_by_name?: string;
  details: string;
  ip_address?: string;
  device?: string;
  metadata?: Record<string, unknown>;
}

export interface DateRange {
  [key: string]: unknown;
  start_date: string;
  end_date: string;
}

export interface ReportFilter extends DateRange {
  table_id?: string;
  status?: string;
  payment_method?: string;
}

export interface DashboardStats {
  active_sessions: number;
  tables_occupied: number;
  total_tables: number;
  pending_approvals: number;
  todays_revenue: number;
  todays_orders: number;
  avg_session_duration_minutes: number;
  kitchen_queue_count: number;
}

export type Theme = "dark" | "light";

export interface UIState {
  sidebarOpen: boolean;
  theme: Theme;
  isFullscreen: boolean;
  activeModal: string | null;
  breadcrumbs: BreadcrumbItem[];
}

export interface BreadcrumbItem {
  label: string;
  path?: string;
}