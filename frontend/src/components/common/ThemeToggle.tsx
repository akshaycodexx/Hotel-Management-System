// src/components/common/ThemeToggle.tsx
import React from "react";
import { Sun, Moon } from "lucide-react";
import { useTheme } from "../../context/ThemeContext";
import { clsx } from "clsx";

interface Props {
    className?: string;
}

export default function ThemeToggle({ className = "" }: Props) {
    const { resolvedTheme, toggleTheme } = useTheme();
    const isDark = resolvedTheme === "dark";

    return (
        <button
            type="button"
            onClick={toggleTheme}
            title={isDark ? "Switch to light mode" : "Switch to dark mode"}
            aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
            className={clsx(
                "relative inline-flex items-center justify-center",
                "w-9 h-9 rounded-lg",
                "border transition-all duration-200",
                "hover:scale-105 active:scale-95",
                "focus-visible:outline-2 focus-visible:outline-offset-2 cursor-pointer",
                className
            )}
            style={{
                backgroundColor: "rgb(var(--bg-tertiary))",
                borderColor: "rgb(var(--border-subtle))",
                color: "rgb(var(--text-secondary))",
            }}
        >
            <Sun
                className={clsx(
                    "w-4 h-4 absolute transition-all duration-300 pointer-events-none",
                    isDark
                        ? "opacity-0 scale-50 rotate-90"
                        : "opacity-100 scale-100 rotate-0"
                )}
                style={{ color: "rgb(var(--brand-primary))" }}
            />
            <Moon
                className={clsx(
                    "w-4 h-4 absolute transition-all duration-300 pointer-events-none",
                    isDark
                        ? "opacity-100 scale-100 rotate-0"
                        : "opacity-0 scale-50 -rotate-90"
                )}
            />
        </button>
    );
}