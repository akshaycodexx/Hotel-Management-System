import { useEffect, useRef, useCallback, useState } from "react";

export interface UsePollingOptions {
  /** Polling interval in milliseconds */
  interval: number;
  /** Whether polling is currently enabled */
  enabled?: boolean;
  /** Whether to run immediately on mount */
  immediate?: boolean;
  /** Maximum consecutive error count before stopping */
  maxErrors?: number;
  /** Callback when error threshold is exceeded */
  onMaxErrors?: () => void;
}

export interface UsePollingReturn {
  isPolling: boolean;
  errorCount: number;
  lastPolledAt: Date | null;
  pause: () => void;
  resume: () => void;
  pollNow: () => void;
}

/**
 * A robust polling hook that calls an async function
 * at a specified interval. Handles cleanup, pause/resume,
 * and error tracking.
 *
 * @param callback - The async function to poll
 * @param options - Polling configuration
 */
export function usePolling(
  callback: () => Promise<void> | void,
  options: UsePollingOptions
): UsePollingReturn {
  const {
    interval,
    enabled = true,
    immediate = true,
    maxErrors = 5,
    onMaxErrors,
  } = options;

  const callbackRef = useRef(callback);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [errorCount, setErrorCount] = useState(0);
  const [lastPolledAt, setLastPolledAt] = useState<Date | null>(null);
  const errorCountRef = useRef(0);

  // Keep callback ref fresh
  useEffect(() => {
    callbackRef.current = callback;
  }, [callback]);

  const executeCallback = useCallback(async () => {
    try {
      await callbackRef.current();
      errorCountRef.current = 0;
      setErrorCount(0);
      setLastPolledAt(new Date());
    } catch (error) {
      errorCountRef.current += 1;
      setErrorCount(errorCountRef.current);

      console.warn(
        `Polling error (${errorCountRef.current}/${maxErrors}):`,
        error
      );

      if (errorCountRef.current >= maxErrors) {
        onMaxErrors?.();
      }
    }
  }, [maxErrors, onMaxErrors]);

  const startPolling = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
    }

    timerRef.current = setInterval(() => {
      if (!isPaused) {
        if (errorCountRef.current < maxErrors) {
          executeCallback();
        } else {
          // Reset error count after backoff so polling doesn't die permanently
          errorCountRef.current = 0;
          executeCallback();
        }
      }
    }, interval);
  }, [interval, isPaused, maxErrors, executeCallback]);

  // Run on mount and when dependencies change
  useEffect(() => {
    if (!enabled) return;

    if (immediate) {
      executeCallback();
    }

    startPolling();

    return () => {
      if (timerRef.current) {
        clearInterval(timerRef.current);
      }
    };
  }, [enabled, immediate, startPolling, executeCallback]);

  // Listen to visibility & focus to immediately re-poll when user returns to tab
  useEffect(() => {
    if (!enabled) return;

    const handleFocusOrVisible = () => {
      if (document.visibilityState === "visible") {
        errorCountRef.current = 0;
        setErrorCount(0);
        executeCallback();
      }
    };

    window.addEventListener("focus", handleFocusOrVisible);
    document.addEventListener("visibilitychange", handleFocusOrVisible);

    return () => {
      window.removeEventListener("focus", handleFocusOrVisible);
      document.removeEventListener("visibilitychange", handleFocusOrVisible);
    };
  }, [enabled, executeCallback]);

  // Pause / resume polling
  useEffect(() => {
    if (!enabled) return;

    if (isPaused) {
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
    } else {
      startPolling();
    }
  }, [isPaused, enabled, startPolling]);

  const pause = useCallback(() => {
    setIsPaused(true);
  }, []);

  const resume = useCallback(() => {
    setIsPaused(false);
    errorCountRef.current = 0;
    setErrorCount(0);
  }, []);

  const pollNow = useCallback(() => {
    executeCallback();
  }, [executeCallback]);

  return {
    isPolling: enabled && !isPaused,
    errorCount,
    lastPolledAt,
    pause,
    resume,
    pollNow,
  };
}

// ─── Specialized Polling Hooks ───────────────────────────────────────────────

/**
 * Poll for kitchen orders (fast — every 2.5 seconds)
 */
export function useKitchenPolling(
  callback: () => Promise<void> | void,
  enabled: boolean = true
) {
  return usePolling(callback, {
    interval: 2500,
    enabled,
    immediate: true,
    maxErrors: 10,
  });
}

/**
 * Poll for session/round status updates (real-time — every 3 seconds)
 */
export function useSessionPolling(
  callback: () => Promise<void> | void,
  enabled: boolean = true
) {
  return usePolling(callback, {
    interval: 3000,
    enabled,
    immediate: true,
    maxErrors: 5,
  });
}

/**
 * Fast polling for customer order status tracking (default: every 2.5 seconds)
 */
export function useOrderPolling(
  callback: () => Promise<void> | void,
  enabled: boolean = true,
  interval: number = 2500
) {
  return usePolling(callback, {
    interval,
    enabled,
    immediate: true,
    maxErrors: 10,
  });
}

/**
 * Poll for menu updates (every 45 seconds)
 */
export function useMenuPolling(
  callback: () => Promise<void> | void,
  enabled: boolean = true
) {
  return usePolling(callback, {
    interval: 45000,
    enabled,
    immediate: false,
    maxErrors: 3,
  });
}

/**
 * Poll for notifications (real-time — every 3 seconds)
 */
export function useNotificationPolling(
  callback: () => Promise<void> | void,
  enabled: boolean = true
) {
  return usePolling(callback, {
    interval: 3000,
    enabled,
    immediate: true,
    maxErrors: 5,
  });
}