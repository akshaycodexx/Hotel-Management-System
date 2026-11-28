import { STORAGE_KEYS } from "./constants";
import type { CartItem } from "../types/round";

/**
 * Generate a unique ID (client-side, for temp use)
 */
export function generateTempId(): string {
  return `temp_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

/**
 * Deep clone an object
 */
export function deepClone<T>(obj: T): T {
  return JSON.parse(JSON.stringify(obj));
}

/**
 * Debounce a function
 */
export function debounce<T extends (...args: unknown[]) => unknown>(
  fn: T,
  delay: number
): (...args: Parameters<T>) => void {
  let timeoutId: ReturnType<typeof setTimeout>;
  return (...args: Parameters<T>) => {
    clearTimeout(timeoutId);
    timeoutId = setTimeout(() => fn(...args), delay);
  };
}

/**
 * Throttle a function
 */
export function throttle<T extends (...args: unknown[]) => unknown>(
  fn: T,
  limit: number
): (...args: Parameters<T>) => void {
  let inThrottle = false;
  return (...args: Parameters<T>) => {
    if (!inThrottle) {
      fn(...args);
      inThrottle = true;
      setTimeout(() => {
        inThrottle = false;
      }, limit);
    }
  };
}

/**
 * Safely get item from localStorage
 */
export function getLocalStorage<T>(key: string, fallback: T): T {
  try {
    const item = localStorage.getItem(key);
    if (!item) return fallback;
    return JSON.parse(item) as T;
  } catch {
    return fallback;
  }
}

/**
 * Safely set item in localStorage
 */
export function setLocalStorage<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    console.warn(`Failed to save to localStorage: ${key}`);
  }
}

/**
 * Remove item from localStorage
 */
export function removeLocalStorage(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    console.warn(`Failed to remove from localStorage: ${key}`);
  }
}

/**
 * Clear all app-specific auth & operational storage entries (both localStorage & sessionStorage)
 */
export function clearAppStorage(): void {
  const preserve = new Set<string>([STORAGE_KEYS.THEME, STORAGE_KEYS.SIDEBAR_STATE]);
  Object.values(STORAGE_KEYS).forEach((key) => {
    if (!preserve.has(key)) {
      removeLocalStorage(key);
      try {
        sessionStorage.removeItem(key);
      } catch {
        // ignore
      }
    }
  });
}

/**
 * Extract table ID from URL params or path
 */
export function extractTableIdFromUrl(): string | null {
  const urlParams = new URLSearchParams(window.location.search);
  const tableFromQuery = urlParams.get("table");
  if (tableFromQuery) return tableFromQuery;

  const pathMatch = window.location.pathname.match(/\/table\/([^\/]+)/);
  if (pathMatch) return pathMatch[1];

  return null;
}

/**
 * Calculate cart total from items
 */
export function calculateCartTotal(items: CartItem[]): number {
  return items.reduce((sum, item) => sum + item.line_total, 0);
}

/**
 * Calculate tax amount
 */
export function calculateTax(subtotal: number, taxRate: number): number {
  return parseFloat((subtotal * taxRate).toFixed(2));
}

/**
 * Calculate grand total
 */
export function calculateGrandTotal(
  subtotal: number,
  taxAmount: number,
  discountAmount: number
): number {
  return parseFloat((subtotal + taxAmount - discountAmount).toFixed(2));
}

/**
 * Group items by category
 */
export function groupByCategory<T extends { item_category: string }>(
  items: T[]
): Record<string, T[]> {
  return items.reduce(
    (groups, item) => {
      const key = item.item_category;
      if (!groups[key]) groups[key] = [];
      groups[key].push(item);
      return groups;
    },
    {} as Record<string, T[]>
  );
}

/**
 * Sort items by a key
 */
export function sortBy<T>(
  items: T[],
  key: keyof T,
  order: "asc" | "desc" = "asc"
): T[] {
  return [...items].sort((a, b) => {
    const aVal = a[key];
    const bVal = b[key];
    if (aVal < bVal) return order === "asc" ? -1 : 1;
    if (aVal > bVal) return order === "asc" ? 1 : -1;
    return 0;
  });
}

/**
 * Filter items by search query across multiple fields
 */
export function filterBySearch<T extends object>(
  items: T[],
  query: string,
  fields: (keyof T)[]
): T[] {
  if (!query.trim()) return items;
  const lowerQuery = query.toLowerCase().trim();
  return items.filter((item) =>
    fields.some((field) => {
      const value = item[field];
      if (typeof value === "string") {
        return value.toLowerCase().includes(lowerQuery);
      }
      return false;
    })
  );
}

/**
 * Check if value exists and is not empty
 */
export function isNonEmpty(value: unknown): boolean {
  if (value === null || value === undefined) return false;
  if (typeof value === "string") return value.trim().length > 0;
  if (Array.isArray(value)) return value.length > 0;
  if (typeof value === "object") return Object.keys(value).length > 0;
  return true;
}

/**
 * Safely parse JSON
 */
export function safeJsonParse<T>(json: string, fallback: T): T {
  try {
    return JSON.parse(json) as T;
  } catch {
    return fallback;
  }
}

/**
 * Convert an object to URL query string
 */
export function toQueryString(params: Record<string, unknown>): string {
  const query = Object.entries(params)
    .filter(([, v]) => v !== undefined && v !== null && v !== "")
    .map(
      ([k, v]) =>
        `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`
    )
    .join("&");
  return query ? `?${query}` : "";
}

/**
 * Get initials from a name
 */
export function getInitials(name: string): string {
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((n) => n[0].toUpperCase())
    .join("");
}

/**
 * Generate a color from a string (for avatars)
 */
export function stringToColor(str: string): string {
  const colors = [
    "#ea580c", "#3b82f6", "#10b981", "#8b5cf6",
    "#f59e0b", "#ec4899", "#06b6d4", "#6366f1",
  ];
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = str.charCodeAt(i) + ((hash << 5) - hash);
  }
  return colors[Math.abs(hash) % colors.length];
}

/**
 * Wait for a given number of milliseconds
 */
export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Check if the app is running inside Electron
 */
export function isElectron(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof (window as unknown as { electronAPI?: unknown }).electronAPI !==
      "undefined"
  );
}

/**
 * Clamp a number between min and max
 */
export function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/**
 * Chunk an array into pages
 */
export function chunkArray<T>(array: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < array.length; i += size) {
    chunks.push(array.slice(i, i + size));
  }
  return chunks;
}

/**
 * Create a CSS class string conditionally (lightweight cx)
 */
export function cx(...classes: (string | false | null | undefined)[]): string {
  return classes.filter(Boolean).join(" ");
}