// src/main.tsx
import React, { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Provider } from "react-redux";
import { BrowserRouter } from "react-router-dom";
import { Toaster } from "react-hot-toast";

import App from "./App";
import { store } from "./store";
import { ThemeProvider } from "./context/ThemeContext";
import { TimezoneProvider } from "./context/TimezoneContext";
import { initTimezone, enableCrossTabSync } from "./utils/timezone";

import "./styles/index.css";

// ═══════════════════════════════════════════════════════════════════════════
// PRE-RENDER INITIALIZATION
// Applied BEFORE React renders to prevent flash-of-wrong-theme.
// ═══════════════════════════════════════════════════════════════════════════

(function applyInitialTheme() {
  try {
    // One-time migration: switch all panels to Light Theme as default
    // (Users can still toggle Dark/Light anytime afterwards and it will be remembered)
    const MIGRATION_FLAG = "rms_theme_default_light_v1";
    if (!localStorage.getItem(MIGRATION_FLAG)) {
      const keysToReset: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k === "rms_theme" || (k && k.startsWith("rms_theme:"))) {
          keysToReset.push(k);
        }
      }
      keysToReset.forEach((k) => localStorage.removeItem(k));
      localStorage.setItem(MIGRATION_FLAG, "1");
    }

    const saved = localStorage.getItem("rms_theme");
    const systemDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
    const resolved =
      saved === "light"
        ? "light"
        : saved === "dark"
          ? "dark"
          : saved === "system"
            ? systemDark
              ? "dark"
              : "light"
            : "light"; // Default = light

    document.documentElement.classList.remove("light", "dark");
    document.documentElement.classList.add(resolved, "theme-loading");
    document.documentElement.setAttribute("data-theme", resolved);

    // Remove theme-loading class after paint (re-enables transitions)
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        document.documentElement.classList.remove("theme-loading");
      });
    });
  } catch {
    document.documentElement.classList.remove("dark");
    document.documentElement.classList.add("light");
    document.documentElement.setAttribute("data-theme", "light");
  }
})();

// Initialize timezone system (default: Asia/Kolkata) + cross-tab sync
initTimezone();
enableCrossTabSync();

// ═══════════════════════════════════════════════════════════════════════════
// GLOBAL ERROR BOUNDARY
// Catches any uncaught React errors — theme-aware fallback UI.
// ═══════════════════════════════════════════════════════════════════════════

class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; error: Error | null }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    console.error("Application Error:", error, errorInfo);
    // Log to error reporting service here (Sentry, etc.) if needed
  }

  handleReload = () => {
    window.location.reload();
  };

  handleTryAgain = () => {
    this.setState({ hasError: false, error: null });
  };

  render() {
    if (this.state.hasError) {
      return (
        <div
          className="min-h-screen flex items-center justify-center p-8"
          style={{ backgroundColor: "rgb(var(--bg-primary))" }}
        >
          <div className="max-w-md text-center">
            <div
              className="w-16 h-16 rounded-2xl flex items-center justify-center mx-auto mb-4"
              style={{
                backgroundColor: "rgb(var(--status-danger) / 0.1)",
                border: "1px solid rgb(var(--status-danger) / 0.2)",
              }}
            >
              <span className="text-3xl">⚠️</span>
            </div>
            <h1
              className="text-xl font-bold mb-2"
              style={{ color: "rgb(var(--text-primary))" }}
            >
              Something went wrong
            </h1>
            <p
              className="text-sm mb-4 leading-relaxed"
              style={{ color: "rgb(var(--text-tertiary))" }}
            >
              The application encountered an unexpected error. Please try
              refreshing the page.
            </p>
            {this.state.error && (
              <div
                className="text-left p-3 rounded-xl mb-4 overflow-x-auto"
                style={{
                  backgroundColor: "rgb(var(--bg-tertiary) / 0.6)",
                  border: "1px solid rgb(var(--border-subtle) / 0.4)",
                }}
              >
                <p
                  className="text-xs font-mono break-all"
                  style={{ color: "rgb(var(--status-danger))" }}
                >
                  {this.state.error.message}
                </p>
              </div>
            )}
            <div className="flex items-center justify-center gap-3">
              <button
                onClick={this.handleReload}
                className="px-4 py-2 rounded-xl text-sm font-semibold transition-colors"
                style={{
                  backgroundColor: "rgb(var(--brand-primary))",
                  color: "white",
                }}
                onMouseEnter={(e) =>
                (e.currentTarget.style.backgroundColor =
                  "rgb(var(--brand-primary-hover))")
                }
                onMouseLeave={(e) =>
                (e.currentTarget.style.backgroundColor =
                  "rgb(var(--brand-primary))")
                }
              >
                Reload Application
              </button>
              <button
                onClick={this.handleTryAgain}
                className="px-4 py-2 rounded-xl text-sm font-semibold transition-colors"
                style={{
                  backgroundColor: "rgb(var(--bg-elevated))",
                  color: "rgb(var(--text-primary))",
                }}
                onMouseEnter={(e) =>
                (e.currentTarget.style.backgroundColor =
                  "rgb(var(--bg-tertiary))")
                }
                onMouseLeave={(e) =>
                (e.currentTarget.style.backgroundColor =
                  "rgb(var(--bg-elevated))")
                }
              >
                Try Again
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// TOAST NOTIFICATIONS (theme-aware)
// ═══════════════════════════════════════════════════════════════════════════

function ThemedToaster() {
  return (
    <Toaster
      position="top-right"
      toastOptions={{
        duration: 4000,
        style: {
          background: "rgb(var(--bg-tertiary))",
          color: "rgb(var(--text-primary))",
          border: "1px solid rgb(var(--border-default))",
          borderRadius: "12px",
          fontSize: "14px",
          fontFamily: "Inter, system-ui, sans-serif",
          boxShadow: "0 10px 25px rgb(var(--shadow-color) / 0.3)",
        },
        success: {
          iconTheme: {
            primary: "rgb(var(--status-success))",
            secondary: "white",
          },
        },
        error: {
          iconTheme: {
            primary: "rgb(var(--status-danger))",
            secondary: "white",
          },
        },
      }}
    />
  );
}

// ═══════════════════════════════════════════════════════════════════════════
// MOUNT APPLICATION
// ═══════════════════════════════════════════════════════════════════════════

const rootElement = document.getElementById("root");

if (!rootElement) {
  throw new Error(
    'Root element not found. Make sure there is a <div id="root"> in your HTML.'
  );
}

const root = createRoot(rootElement);

root.render(
  <StrictMode>
    <ErrorBoundary>
      <Provider store={store}>
        <ThemeProvider>
          <TimezoneProvider>
            <BrowserRouter>
              <App />
              <ThemedToaster />
            </BrowserRouter>
          </TimezoneProvider>
        </ThemeProvider>
      </Provider>
    </ErrorBoundary>
  </StrictMode>
);

// ═══════════════════════════════════════════════════════════════════════════
// HMR SUPPORT
// ═══════════════════════════════════════════════════════════════════════════

if (import.meta.hot) {
  import.meta.hot.accept();
}

// ═══════════════════════════════════════════════════════════════════════════
// DEVELOPMENT LOGGING
// ═══════════════════════════════════════════════════════════════════════════

if (import.meta.env.DEV) {
  console.log(
    "%cRestaurant Management System",
    "color: #ea580c; font-size: 16px; font-weight: bold;"
  );
  console.log(
    "%cLAN-Based Self-Ordering Application",
    "color: #94a3b8; font-size: 12px;"
  );
  console.log(
    "%cEnvironment: Development",
    "color: #10b981; font-size: 11px;"
  );
}