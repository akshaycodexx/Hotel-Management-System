import React, { useState, useRef, useEffect } from "react";
import { clsx } from "clsx";
import { motion } from "framer-motion";

interface Tab {
  id: string;
  label: string;
  icon?: React.ReactNode;
  badge?: number | string;
  disabled?: boolean;
}

interface TabsProps {
  tabs: Tab[];
  activeTab: string;
  onChange: (tabId: string) => void;
  variant?: "underline" | "pills" | "solid" | "minimal";
  size?: "sm" | "md" | "lg";
  fullWidth?: boolean;
  className?: string;
  tabClassName?: string;
}

const SIZE_CLASSES = {
  sm: "px-3 py-1.5 text-xs gap-1.5",
  md: "px-4 py-2 text-sm gap-2",
  lg: "px-5 py-2.5 text-base gap-2",
};

export default function Tabs({
  tabs,
  activeTab,
  onChange,
  variant = "underline",
  size = "md",
  fullWidth = false,
  className,
  tabClassName,
}: TabsProps) {
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  const renderVariant = () => {
    switch (variant) {
      case "pills":
        return (
          <div
            className={clsx(
              "flex items-center gap-1 p-1 bg-slate-800/60 rounded-xl border border-slate-700/40",
              className
            )}
          >
            {tabs.map((tab) => (
              <button
                key={tab.id}
                ref={(el) => (tabRefs.current[tab.id] = el)}
                onClick={() => !tab.disabled && onChange(tab.id)}
                disabled={tab.disabled}
                className={clsx(
                  "relative flex items-center font-medium rounded-lg transition-all duration-200",
                  SIZE_CLASSES[size],
                  fullWidth && "flex-1 justify-center",
                  tab.disabled && "opacity-40 cursor-not-allowed",
                  activeTab === tab.id
                    ? "bg-orange-500/20 text-orange-400 border border-orange-500/30"
                    : "text-slate-400 hover:text-slate-300 hover:bg-slate-700/40",
                  tabClassName
                )}
              >
                {tab.icon && (
                  <span className="shrink-0">{tab.icon}</span>
                )}
                {tab.label}
                {tab.badge !== undefined && (
                  <span
                    className={clsx(
                      "px-1.5 py-0.5 rounded-full text-[10px] font-bold ml-1",
                      activeTab === tab.id
                        ? "bg-orange-500 text-white"
                        : "bg-slate-700/60 text-slate-400"
                    )}
                  >
                    {tab.badge}
                  </span>
                )}
              </button>
            ))}
          </div>
        );

      case "solid":
        return (
          <div
            className={clsx(
              "flex items-center gap-0.5 bg-slate-900/60 rounded-xl p-1 border border-slate-800/60",
              className
            )}
          >
            {tabs.map((tab) => (
              <button
                key={tab.id}
                onClick={() => !tab.disabled && onChange(tab.id)}
                disabled={tab.disabled}
                className={clsx(
                  "flex items-center font-semibold rounded-lg transition-all duration-200",
                  SIZE_CLASSES[size],
                  fullWidth && "flex-1 justify-center",
                  tab.disabled && "opacity-40 cursor-not-allowed",
                  activeTab === tab.id
                    ? "bg-slate-700 text-slate-100 shadow-sm"
                    : "text-slate-500 hover:text-slate-300",
                  tabClassName
                )}
              >
                {tab.icon}
                {tab.label}
                {tab.badge !== undefined && (
                  <span className="ml-1.5 px-1.5 py-0.5 rounded-full bg-orange-500 text-white text-[10px] font-bold">
                    {tab.badge}
                  </span>
                )}
              </button>
            ))}
          </div>
        );

      case "minimal":
        return (
          <div
            className={clsx("flex items-center gap-0", className)}
          >
            {tabs.map((tab) => (
              <button
                key={tab.id}
                onClick={() => !tab.disabled && onChange(tab.id)}
                disabled={tab.disabled}
                className={clsx(
                  "flex items-center font-medium transition-all duration-200 border-b-2",
                  SIZE_CLASSES[size],
                  fullWidth && "flex-1 justify-center",
                  tab.disabled && "opacity-40 cursor-not-allowed",
                  activeTab === tab.id
                    ? "text-orange-400 border-orange-500"
                    : "text-slate-500 hover:text-slate-300 border-transparent",
                  tabClassName
                )}
              >
                {tab.icon}
                {tab.label}
              </button>
            ))}
          </div>
        );

      // Underline (default)
      default:
        return (
          <div
            className={clsx(
              "flex items-center gap-0 border-b border-slate-700/50",
              className
            )}
          >
            {tabs.map((tab) => (
              <button
                key={tab.id}
                onClick={() => !tab.disabled && onChange(tab.id)}
                disabled={tab.disabled}
                className={clsx(
                  "relative flex items-center font-medium transition-all duration-200 -mb-px border-b-2",
                  SIZE_CLASSES[size],
                  fullWidth && "flex-1 justify-center",
                  tab.disabled && "opacity-40 cursor-not-allowed",
                  activeTab === tab.id
                    ? "text-orange-400 border-orange-500"
                    : "text-slate-500 hover:text-slate-300 border-transparent",
                  tabClassName
                )}
              >
                {tab.icon && <span>{tab.icon}</span>}
                {tab.label}
                {tab.badge !== undefined && (
                  <span
                    className={clsx(
                      "px-1.5 py-0.5 rounded-full text-[10px] font-bold",
                      activeTab === tab.id
                        ? "bg-orange-500 text-white"
                        : "bg-slate-700/60 text-slate-500"
                    )}
                  >
                    {tab.badge}
                  </span>
                )}
              </button>
            ))}
          </div>
        );
    }
  };

  return renderVariant();
}