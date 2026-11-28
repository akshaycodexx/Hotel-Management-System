// src/utils/formatters.ts
import { formatDistanceToNow, parseISO } from "date-fns";
import { format as formatTz, toZonedTime } from "date-fns-tz";
import {
  CURRENCY_SYMBOL,
  DISPLAY_DATE_FORMAT,
  DISPLAY_TIME_FORMAT,
  DISPLAY_DATETIME_FORMAT,
} from "./constants";
import { getTimezone } from "./timezone";

// ─── Numbers ────────────────────────────────────────────────────────────────

/** Safely coerce any value into a finite number. */
export function toNumber(value: unknown): number {
  if (value === null || value === undefined || value === "") return 0;
  if (typeof value === "number") return Number.isFinite(value) ? value : 0;
  const parsed = parseFloat(String(value));
  return Number.isFinite(parsed) ? parsed : 0;
}

// ─── Currency ───────────────────────────────────────────────────────────────

export function formatCurrency(amount: unknown, showSymbol = true): string {
  const num = toNumber(amount);
  const formatted = new Intl.NumberFormat("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(num);
  return showSymbol ? `${CURRENCY_SYMBOL}${formatted}` : formatted;
}

export function formatCurrencyCompact(amount: unknown): string {
  const num = toNumber(amount);
  if (num >= 100000) return `${CURRENCY_SYMBOL}${(num / 100000).toFixed(1)}L`;
  if (num >= 1000) return `${CURRENCY_SYMBOL}${(num / 1000).toFixed(1)}K`;
  return formatCurrency(num);
}

// ─── Date helpers (timezone-aware) ─────────────────────────────────────────

/** Safely parse any input to Date; returns null on failure. */
function safeParseDate(input: string | Date | number | null | undefined): Date | null {
  if (input == null || input === "") return null;
  try {
    if (input instanceof Date) return isNaN(input.getTime()) ? null : input;
    if (typeof input === "number") {
      const d = new Date(input);
      return isNaN(d.getTime()) ? null : d;
    }

    // ✅ Normalize backend datetime strings to explicit UTC
    let normalized = String(input).trim();

    const hasTimezone =
      normalized.endsWith("Z") ||
      /[+-]\d{2}:?\d{2}$/.test(normalized);

    if (!hasTimezone) {
      // SQL Server format "2025-01-20 07:15:00" → convert space to T
      if (normalized.includes(" ") && !normalized.includes("T")) {
        normalized = normalized.replace(" ", "T");
      }
      // Force UTC interpretation (backend stores UTC)
      normalized = normalized + "Z";
    }

    try {
      return parseISO(normalized);
    } catch {
      const d = new Date(normalized);
      return isNaN(d.getTime()) ? null : d;
    }
  } catch {
    return null;
  }
}

export function formatDate(input: string | Date | null | undefined): string {
  const d = safeParseDate(input);
  if (!d) return "—";
  try {
    return formatTz(toZonedTime(d, getTimezone()), DISPLAY_DATE_FORMAT, {
      timeZone: getTimezone(),
    });
  } catch {
    return String(input);
  }
}

export function formatTime(input: string | Date | null | undefined): string {
  const d = safeParseDate(input);
  if (!d) return "—";
  try {
    return formatTz(toZonedTime(d, getTimezone()), DISPLAY_TIME_FORMAT, {
      timeZone: getTimezone(),
    });
  } catch {
    return String(input);
  }
}

export function formatDateTime(input: string | Date | null | undefined): string {
  const d = safeParseDate(input);
  if (!d) return "—";
  try {
    return formatTz(toZonedTime(d, getTimezone()), DISPLAY_DATETIME_FORMAT, {
      timeZone: getTimezone(),
    });
  } catch {
    return String(input);
  }
}

export function formatRelativeTime(input: string | Date | null | undefined): string {
  const d = safeParseDate(input);
  if (!d) return "—";
  try {
    return formatDistanceToNow(d, { addSuffix: true });
  } catch {
    return String(input);
  }
}

/**
 * Minutes elapsed from a past date until `now`.
 * @param input Past date
 * @param now Optional current time (from useNow() for live updates). Defaults to Date.now()
 */
export function getMinutesElapsed(
  input: string | Date | null | undefined,
  now?: Date
): number {
  const d = safeParseDate(input);
  if (!d) return 0;
  try {
    const nowMs = (now ?? new Date()).getTime();
    const diffMs = nowMs - d.getTime();
    return Math.max(0, Math.floor(diffMs / (1000 * 60)));
  } catch {
    return 0;
  }
}

export function formatElapsedTime(minutes: number): string {
  const m = toNumber(minutes);
  if (m < 1) return "< 1m";
  if (m < 60) return `${Math.floor(m)}m`;
  const hours = Math.floor(m / 60);
  const mins = Math.floor(m % 60);
  return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;
}

/** Current business date as "yyyy-MM-dd" in the active timezone. */
export function getCurrentBusinessDate(): string {
  try {
    return formatTz(toZonedTime(new Date(), getTimezone()), "yyyy-MM-dd", {
      timeZone: getTimezone(),
    });
  } catch {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }
}

/** Return HH:MM AM/PM in the active timezone (used by live clocks). */
export function getCurrentTimeString(): string {
  return formatTime(new Date());
}

// ─── Text / formatting helpers (unchanged) ─────────────────────────────────

export function formatPhone(phone: string): string {
  const cleaned = String(phone || "").replace(/\D/g, "");
  if (cleaned.length === 10) {
    return `+91 ${cleaned.slice(0, 5)} ${cleaned.slice(5)}`;
  }
  if (cleaned.length === 12 && cleaned.startsWith("91")) {
    return `+${cleaned.slice(0, 2)} ${cleaned.slice(2, 7)} ${cleaned.slice(7)}`;
  }
  return phone;
}

export function formatPercentage(value: unknown, decimals = 1): string {
  return `${toNumber(value).toFixed(decimals)}%`;
}

export function truncateText(text: string, maxLength: number): string {
  if (!text) return "";
  if (text.length <= maxLength) return text;
  return `${text.slice(0, maxLength - 3)}...`;
}

export function formatSessionCode(code: string): string {
  if (!code) return "";
  const parts = code.split("-");
  return `#${parts[parts.length - 1]}`;
}

export function formatRoundCode(roundNumber: number, showWord = true): string {
  return showWord ? `Round ${roundNumber}` : `#${roundNumber}`;
}

export function formatNumber(value: unknown): string {
  return new Intl.NumberFormat("en-IN").format(toNumber(value));
}

export function maskPhone(phone: string): string {
  const cleaned = String(phone || "").replace(/\D/g, "");
  if (cleaned.length < 7) return phone;
  const start = cleaned.slice(0, 3);
  const end = cleaned.slice(-3);
  return `${start}****${end}`;
}

export function formatBytes(bytes: number): string {
  const b = toNumber(bytes);
  if (b === 0) return "0 B";
  const k = 1024;
  const sizes = ["B", "KB", "MB", "GB"];
  const i = Math.floor(Math.log(b) / Math.log(k));
  return `${parseFloat((b / Math.pow(k, i)).toFixed(2))} ${sizes[i]}`;
}

export function getReservationOverdueMinutes(timeStr?: string | null): number {
  if (!timeStr) return 0;
  try {
    const now = new Date();
    const match = timeStr.match(/(\d{1,2}):(\d{2})(?:\s*(AM|PM))?/i);
    if (!match) return 0;
    let hours = parseInt(match[1], 10);
    const minutes = parseInt(match[2], 10);
    const meridiem = match[3]?.toUpperCase();
    if (meridiem === "PM" && hours < 12) hours += 12;
    if (meridiem === "AM" && hours === 12) hours = 0;

    const resDate = new Date();
    resDate.setHours(hours, minutes, 0, 0);

    const diffMs = now.getTime() - resDate.getTime();
    return Math.floor(diffMs / 60000);
  } catch {
    return 0;
  }
}
