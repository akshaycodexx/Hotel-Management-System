// src/utils/timezone.ts
const TIMEZONE_STORAGE_KEY = "rms_timezone";
const DEFAULT_TIMEZONE = "Asia/Kolkata";

export interface TimezoneOption {
  value: string;
  label: string;
  offset: string;
  shortLabel: string;
}

export const COMMON_TIMEZONES: TimezoneOption[] = [
  { value: "Asia/Kolkata",        label: "India Standard Time (Kolkata)", offset: "+05:30", shortLabel: "IST" },
  { value: "Asia/Dubai",          label: "Gulf Standard Time (Dubai)",    offset: "+04:00", shortLabel: "GST" },
  { value: "Asia/Singapore",      label: "Singapore Time",                offset: "+08:00", shortLabel: "SGT" },
  { value: "Asia/Tokyo",          label: "Japan Standard Time",           offset: "+09:00", shortLabel: "JST" },
  { value: "Europe/London",       label: "UK Time (London)",              offset: "+00:00", shortLabel: "GMT" },
  { value: "Europe/Paris",        label: "Central Europe (Paris)",        offset: "+01:00", shortLabel: "CET" },
  { value: "America/New_York",    label: "Eastern Time (New York)",       offset: "-05:00", shortLabel: "EST" },
  { value: "America/Los_Angeles", label: "Pacific Time (Los Angeles)",    offset: "-08:00", shortLabel: "PST" },
  { value: "Australia/Sydney",    label: "Australia Eastern (Sydney)",    offset: "+10:00", shortLabel: "AEST" },
  { value: "UTC",                 label: "Coordinated Universal Time",     offset: "+00:00", shortLabel: "UTC" },
];

let currentTimezone: string = DEFAULT_TIMEZONE;
const listeners = new Set<(tz: string) => void>();

export function isValidTimezone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export function initTimezone(): string {
  try {
    const saved = localStorage.getItem(TIMEZONE_STORAGE_KEY);
    if (saved && isValidTimezone(saved)) {
      currentTimezone = saved;
    } else {
      currentTimezone = DEFAULT_TIMEZONE;
      localStorage.setItem(TIMEZONE_STORAGE_KEY, DEFAULT_TIMEZONE);
    }
  } catch {
    currentTimezone = DEFAULT_TIMEZONE;
  }
  console.log("🌍 Timezone initialized:", currentTimezone);
  return currentTimezone;
}

export function getTimezone(): string {
  return currentTimezone;
}

export function getTimezoneShortLabel(): string {
  const found = COMMON_TIMEZONES.find((tz) => tz.value === currentTimezone);
  return found?.shortLabel ?? currentTimezone;
}

export function getTimezoneDisplayLabel(): string {
  const found = COMMON_TIMEZONES.find((tz) => tz.value === currentTimezone);
  if (found) return `${found.shortLabel} (${found.offset})`;
  return currentTimezone;
}

export function setTimezone(tz: string): void {
  if (!isValidTimezone(tz)) {
    console.warn(`Invalid timezone: ${tz}, using ${DEFAULT_TIMEZONE}`);
    tz = DEFAULT_TIMEZONE;
  }
  const previous = currentTimezone;
  currentTimezone = tz;
  try {
    localStorage.setItem(TIMEZONE_STORAGE_KEY, tz);
  } catch { /* ignore */ }

  console.log(`🌍 Timezone changed: ${previous} → ${tz} (notifying ${listeners.size} listeners)`);

  // Notify ALL subscribers
  listeners.forEach((cb) => {
    try {
      cb(tz);
    } catch (err) {
      console.error("Timezone listener error:", err);
    }
  });
}

export function subscribeToTimezone(cb: (tz: string) => void): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

export function enableCrossTabSync(): void {
  window.addEventListener("storage", (e) => {
    if (e.key === TIMEZONE_STORAGE_KEY && e.newValue && isValidTimezone(e.newValue)) {
      currentTimezone = e.newValue;
      console.log("🌍 Timezone synced from other tab:", e.newValue);
      listeners.forEach((cb) => cb(e.newValue!));
    }
  });
}

export const TIMEZONE_ADMIN_ROLES = ["Admin", "Accountant"] as const;
export type TimezoneAdminRole = (typeof TIMEZONE_ADMIN_ROLES)[number];

export function canChangeTimezone(role: string | undefined | null): boolean {
  if (!role) return false;
  return (TIMEZONE_ADMIN_ROLES as readonly string[]).includes(role);
}