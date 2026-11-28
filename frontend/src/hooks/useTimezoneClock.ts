// src/hooks/useTimezoneClock.ts
import { useNow } from "../context/TimezoneContext";
import { formatTime, formatDateTime } from "../utils/formatters";

/**
 * Returns the current time as a formatted string.
 * Auto-updates every second and on timezone change.
 */
export function useTimezoneClock(format: "time" | "datetime" = "time"): string {
  const now = useNow();
  return format === "datetime" ? formatDateTime(now) : formatTime(now);
}