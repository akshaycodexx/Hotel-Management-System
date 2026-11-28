// src/hooks/useGlobalTimezone.ts
import { useTimezone } from "../context/TimezoneContext";

/**
 * Returns the current timezone. Triggers re-render on TZ change AND every 1s.
 * (Now backed by TimezoneProvider — no manual intervals needed.)
 */
export function useGlobalTimezone(): string {
  return useTimezone();
}