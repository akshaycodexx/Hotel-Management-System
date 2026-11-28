// src/components/common/ThemeSelector.tsx
import React, { useState, useEffect, useRef } from "react";
import { Sun, Moon, Monitor, Check, Palette } from "lucide-react";
import { useTheme, type Theme } from "../../context/ThemeContext";
import { clsx } from "clsx";

interface Props {
    className?: string;
    /** Show compact button vs full-width settings-style */
    variant?: "compact" | "expanded";
}

const THEME_OPTIONS: {
    value: Theme;
    label: string;
    description: string;
    icon: React.ReactNode;
}[] = [
        {
            value: "light",
            label: "Light",
            description: "Bright, easy on the eyes in daylight",
            icon: <Sun className="w-4 h-4" />,
        },
        {
            value: "dark",
            label: "Dark",
            description: "Low-light, easy on the eyes at night",
            icon: <Moon className="w-4 h-4" />,
        },
        {
            value: "system",
            label: "System",
            description: "Match your operating system preference",
            icon: <Monitor className="w-4 h-4" />,
        },
    ];

export default function ThemeSelector({
    className = "",
    variant = "compact",
}: Props) {
    const { theme, setTheme } = useTheme();
    const [isOpen, setIsOpen] = useState(false);
    const menuRef = useRef<HTMLDivElement>(null);

    const current = THEME_OPTIONS.find((o) => o.value === theme) ?? THEME_OPTIONS[0];

    // Close on outside click
    useEffect(() => {
        if (!isOpen) return;
        const handler = (e: MouseEvent) => {
            if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
                setIsOpen(false);
            }
        };
        document.addEventListener("mousedown", handler);
        return () => document.removeEventListener("mousedown", handler);
    }, [isOpen]);

    // ─── Expanded variant (for settings pages) ───────────────────────────
    if (variant === "expanded") {
        return (
            <div className={clsx("space-y-2", className)}>
                <div className="flex items-center gap-2 mb-3">
                    <Palette className="w-4 h-4 text-[rgb(var(--brand-primary))]" />
                    <h3 className="text-sm font-semibold text-[rgb(var(--text-primary))]">
                        Appearance
                    </h3>
                </div>
                <div className="grid grid-cols-3 gap-2">
                    {THEME_OPTIONS.map((opt) => {
                        const active = theme === opt.value;
                        return (
                            <button
                                key={opt.value}
                                onClick={() => setTheme(opt.value)}
                                className={clsx(
                                    "flex flex-col items-center gap-2 p-3 rounded-xl border transition-all",
                                    active
                                        ? "bg-[rgb(var(--brand-primary))/0.1] border-[rgb(var(--brand-primary))/0.4] text-[rgb(var(--brand-primary))]"
                                        : "bg-[rgb(var(--bg-tertiary))] border-[rgb(var(--border-subtle))] text-[rgb(var(--text-secondary))] hover:border-[rgb(var(--border-default))]"
                                )}
                            >
                                <span className={clsx("p-2 rounded-lg", active ? "bg-[rgb(var(--brand-primary))/0.15]" : "bg-[rgb(var(--bg-elevated))]")}>
                                    {opt.icon}
                                </span>
                                <span className="text-xs font-semibold">{opt.label}</span>
                                {active && <Check className="w-3 h-3" />}
                            </button>
                        );
                    })}
                </div>
                <p className="text-[10px] text-[rgb(var(--text-muted))] text-center mt-2">
                    {current.description}
                </p>
            </div>
        );
    }

    // ─── Compact variant (dropdown for headers) ──────────────────────────
    return (
        <div ref={menuRef} className={clsx("relative inline-block", className)}>
            <button
                type="button"
                onClick={() => setIsOpen(!isOpen)}
                className={clsx(
                    "inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg",
                    "bg-[rgb(var(--bg-tertiary))] border border-[rgb(var(--border-subtle))]",
                    "hover:border-[rgb(var(--brand-primary))/0.5]",
                    "text-xs text-[rgb(var(--text-secondary))]",
                    "transition-colors"
                )}
                title="Change theme"
            >
                <span className="text-[rgb(var(--brand-primary))]">{current.icon}</span>
                <span className="font-medium">{current.label}</span>
            </button>

            {isOpen && (
                <div className="absolute top-full right-0 mt-1 w-56 bg-[rgb(var(--bg-tertiary))] border border-[rgb(var(--border-subtle))] rounded-xl shadow-2xl z-50 overflow-hidden animate-slide-up">
                    <div className="px-3 py-2 border-b border-[rgb(var(--border-subtle))] bg-[rgb(var(--bg-secondary))/0.5]">
                        <p className="text-[10px] font-semibold text-[rgb(var(--text-tertiary))] uppercase tracking-wider">
                            Theme
                        </p>
                    </div>
                    {THEME_OPTIONS.map((opt) => {
                        const active = theme === opt.value;
                        return (
                            <button
                                key={opt.value}
                                onClick={() => {
                                    setTheme(opt.value);
                                    setIsOpen(false);
                                }}
                                className={clsx(
                                    "w-full flex items-center justify-between gap-2 px-3 py-2.5 text-xs text-left transition-colors",
                                    active
                                        ? "bg-[rgb(var(--brand-primary))/0.1] text-[rgb(var(--brand-primary))]"
                                        : "text-[rgb(var(--text-secondary))] hover:bg-[rgb(var(--bg-elevated))]"
                                )}
                            >
                                <div className="flex items-center gap-2 min-w-0">
                                    <span className={active ? "text-[rgb(var(--brand-primary))]" : "text-[rgb(var(--text-tertiary))]"}>
                                        {opt.icon}
                                    </span>
                                    <div className="flex flex-col min-w-0">
                                        <span className="font-semibold">{opt.label}</span>
                                        <span className="text-[10px] text-[rgb(var(--text-muted))] truncate">
                                            {opt.description}
                                        </span>
                                    </div>
                                </div>
                                {active && <Check className="w-3.5 h-3.5 shrink-0" />}
                            </button>
                        );
                    })}
                </div>
            )}
        </div>
    );
}