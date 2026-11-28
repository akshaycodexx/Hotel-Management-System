// src/utils/dataCache.ts
/**
 * High-Performance In-Memory SWR (Stale-While-Revalidate) Cache
 * Designed for 0ms instantaneous route transitions without blocking spinners.
 * Eliminates repetitive ChefLoader flickering when switching between tabs.
 */

interface CacheItem<T> {
  data: T;
  timestamp: number;
  ttl: number;
}

class MemoryDataCache {
  private store = new Map<string, CacheItem<any>>();

  /**
   * Retrieves cached data if available.
   * By default, returns stale data even if TTL passed so UI can render immediately (SWR).
   */
  get<T>(key: string, allowStale = true): T | undefined {
    const item = this.store.get(key);
    if (!item) return undefined;
    if (!allowStale && Date.now() - item.timestamp > item.ttl) {
      return undefined;
    }
    return item.data as T;
  }

  /**
   * Stores data in memory with a default TTL of 5 minutes.
   */
  set<T>(key: string, data: T, ttlMs = 5 * 60 * 1000): void {
    if (data === undefined || data === null) return;
    this.store.set(key, {
      data,
      timestamp: Date.now(),
      ttl: ttlMs,
    });
  }

  /**
   * Checks if key exists in cache.
   */
  has(key: string): boolean {
    return this.store.has(key);
  }

  /**
   * Invalidates a specific key or all keys matching a prefix/substring.
   */
  invalidate(pattern?: string): void {
    if (!pattern) {
      this.store.clear();
      return;
    }
    for (const k of this.store.keys()) {
      if (k.includes(pattern)) {
        this.store.delete(k);
      }
    }
  }
}

export const dataCache = new MemoryDataCache();

/**
 * Preloads all primary admin route bundles in the background when the browser is idle.
 * This ensures that clicking any sidebar tab has ZERO network delay for the JS chunk.
 */
export function preloadAdminRoutes(): void {
  if (typeof window === "undefined") return;

  const runPreload = () => {
    // Eagerly resolve and cache dynamic import chunks
    const chunks = [
      () => import("../pages/admin/DashboardPage"),
      () => import("../pages/admin/TablesPage"),
      () => import("../pages/pos/PosTerminalPage"),
      () => import("../pages/admin/SessionsPage"),
      () => import("../pages/admin/MenuManagementPage"),
      () => import("../pages/accountant/ReviewPage"),
      () => import("../pages/accountant/PaymentPage"),
      () => import("../pages/admin/UsersPage"),
      () => import("../pages/admin/ReportsPage"),
      () => import("../pages/admin/AuditPage"),
      () => import("../pages/kitchen/KitchenDisplayPage"),
    ];

    chunks.forEach((load) => {
      try {
        load().catch(() => {});
      } catch {}
    });
  };

  if ("requestIdleCallback" in window) {
    (window as any).requestIdleCallback(runPreload, { timeout: 2500 });
  } else {
    setTimeout(runPreload, 1200);
  }
}
