// src/context/ThemeContext.tsx
import {
  createContext,
  useContext,
  useEffect,
  useState,
  useCallback,
  type ReactNode,
} from "react";
import { useAppSelector } from "../store/hooks";

export type Theme = "light" | "dark" | "system";
export type ResolvedTheme = "light" | "dark";

interface ThemeContextValue {
  theme: Theme;
  resolvedTheme: ResolvedTheme;
  setTheme: (theme: Theme) => void;
  toggleTheme: () => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

// ─── Storage key helpers ──────────────────────────────────────────────────

/**
 * Per-user storage key.
 * - Logged-in user → `rms_theme:user:<userId>` (or by username)
 * - Not logged in  → `rms_theme:guest`
 * Each user's theme is independent of others on the same browser.
 */
function getStorageKey(userId: string | null | undefined): string {
  return userId ? `rms_theme:user:${userId}` : "rms_theme:guest";
}

/** Legacy key from earlier version — we'll migrate from this once. */
const LEGACY_KEY = "rms_theme";

function getSystemTheme(): ResolvedTheme {
  if (typeof window === "undefined") return "light";
  return window.matchMedia("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";
}

function readSavedTheme(key: string): Theme | null {
  try {
    const saved = localStorage.getItem(key);
    if (saved === "light" || saved === "dark" || saved === "system") {
      return saved;
    }
  } catch { /* ignore */ }
  return null;
}

function writeSavedTheme(key: string, theme: Theme) {
  try {
    localStorage.setItem(key, theme);
    localStorage.setItem(LEGACY_KEY, theme);
  } catch { /* ignore quota errors */ }
}

/** Migrate legacy `rms_theme` value into the current user's key (one-time). */
function migrateLegacyThemeIfNeeded(userKey: string) {
  try {
    const legacy = localStorage.getItem(LEGACY_KEY);
    if (legacy && !localStorage.getItem(userKey)) {
      if (legacy === "light" || legacy === "dark" || legacy === "system") {
        localStorage.setItem(userKey, legacy);
      }
    }
  } catch { /* ignore */ }
}

/** Apply theme to <html> — swaps CSS variables via class/data attribute. */
function applyTheme(resolved: ResolvedTheme) {
  const root = document.documentElement;
  root.classList.remove("light", "dark");
  root.classList.add(resolved);
  root.setAttribute("data-theme", resolved);
  if (document.body) {
    document.body.classList.remove("light", "dark");
    document.body.classList.add(resolved);
    document.body.setAttribute("data-theme", resolved);
  }
}

// ─── Provider ────────────────────────────────────────────────────────────

interface ProviderProps {
  children: ReactNode;
}

export function ThemeProvider({ children }: ProviderProps) {
  // Identify current user (null when logged out)
  const user = useAppSelector((s) => s.auth?.user);
  const userId = user?.id ?? null;
  const storageKey = getStorageKey(userId);

  // Initialize from storage (with legacy migration; default = light)
  const [theme, setThemeState] = useState<Theme>(() => {
    migrateLegacyThemeIfNeeded(storageKey);
    return readSavedTheme(storageKey) ?? "light";
  });

  const [resolvedTheme, setResolvedTheme] = useState<ResolvedTheme>(() =>
    theme === "system" ? getSystemTheme() : theme
  );

  // 🔑 KEY: When user changes (login/logout), reload their theme
  useEffect(() => {
    migrateLegacyThemeIfNeeded(storageKey);
    const savedForUser = readSavedTheme(storageKey) ?? "light";
    setThemeState(savedForUser);
  }, [storageKey]);

  // Apply theme whenever it changes
  useEffect(() => {
    const resolved: ResolvedTheme =
      theme === "system" ? getSystemTheme() : theme;
    setResolvedTheme(resolved);
    applyTheme(resolved);
  }, [theme]);

  // React to OS theme changes when in "system" mode
  useEffect(() => {
    if (theme !== "system") return;

    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const handler = (e: MediaQueryListEvent) => {
      const newResolved: ResolvedTheme = e.matches ? "dark" : "light";
      setResolvedTheme(newResolved);
      applyTheme(newResolved);
    };

    mq.addEventListener("change", handler);
    return () => mq.removeEventListener("change", handler);
  }, [theme]);

  // Cross-tab sync (per user)
  useEffect(() => {
    const handler = (e: StorageEvent) => {
      if (e.key === storageKey && e.newValue) {
        const newTheme = e.newValue as Theme;
        if (newTheme === "light" || newTheme === "dark" || newTheme === "system") {
          setThemeState(newTheme);
        }
      }
    };
    window.addEventListener("storage", handler);
    return () => window.removeEventListener("storage", handler);
  }, [storageKey]);

  const setTheme = useCallback(
    (newTheme: Theme) => {
      setThemeState(newTheme);
      writeSavedTheme(storageKey, newTheme);
      const res: ResolvedTheme = newTheme === "system" ? getSystemTheme() : newTheme;
      setResolvedTheme(res);
      applyTheme(res);
    },
    [storageKey]
  );

  const toggleTheme = useCallback(() => {
    const next: Theme = resolvedTheme === "dark" ? "light" : "dark";
    setTheme(next);
  }, [resolvedTheme, setTheme]);

  return (
    <ThemeContext.Provider
      value={{ theme, resolvedTheme, setTheme, toggleTheme }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

const defaultThemeValue: ThemeContextValue = {
  theme: "light",
  resolvedTheme: "light",
  setTheme: () => {},
  toggleTheme: () => {},
};

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    return defaultThemeValue;
  }
  return ctx;
}