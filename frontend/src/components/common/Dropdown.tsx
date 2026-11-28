import React, { useState, useRef, useEffect, useCallback } from "react";
import { clsx } from "clsx";
import { ChevronDown, Check } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";

export interface DropdownOption<T = string> {
  value: T;
  label: string;
  icon?: React.ReactNode;
  description?: string;
  disabled?: boolean;
  divider?: boolean;
}

interface DropdownProps<T = string> {
  options: DropdownOption<T>[];
  value?: T;
  onChange: (value: T) => void;
  placeholder?: string;
  label?: string;
  errorText?: string;
  disabled?: boolean;
  size?: "sm" | "md" | "lg";
  variant?: "default" | "filled";
  className?: string;
  triggerClassName?: string;
  isRequired?: boolean;
  searchable?: boolean;
  maxHeight?: number;
}

const SIZE_CLASSES = {
  sm: "h-8 px-3 text-xs rounded-lg",
  md: "h-10 px-3.5 text-sm rounded-xl",
  lg: "h-12 px-4 text-base rounded-xl",
};

export default function Dropdown<T extends string = string>({
  options,
  value,
  onChange,
  placeholder = "Select...",
  label,
  errorText,
  disabled = false,
  size = "md",
  variant = "default",
  className,
  triggerClassName,
  isRequired = false,
  searchable = false,
  maxHeight = 240,
}: DropdownProps<T>) {
  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState("");
  const containerRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const selectedOption = options.find((o) => o.value === value);

  const filteredOptions = searchable && search
    ? options.filter(
        (o) =>
          o.label.toLowerCase().includes(search.toLowerCase()) ||
          o.description?.toLowerCase().includes(search.toLowerCase())
      )
    : options;

  // Close on outside click
  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setIsOpen(false);
        setSearch("");
      }
    };
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, []);

  // Focus search input when opened
  useEffect(() => {
    if (isOpen && searchable) {
      setTimeout(() => searchRef.current?.focus(), 50);
    }
  }, [isOpen, searchable]);

  const handleSelect = (option: DropdownOption<T>) => {
    if (option.disabled) return;
    onChange(option.value);
    setIsOpen(false);
    setSearch("");
  };

  // Keyboard navigation
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      setIsOpen(false);
      setSearch("");
    }
    if (e.key === "Enter" && !isOpen) {
      setIsOpen(true);
    }
  };

  return (
    <div
      ref={containerRef}
      className={clsx("relative flex flex-col gap-1.5", className)}
      onKeyDown={handleKeyDown}
    >
      {/* Label */}
      {label && (
        <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
          {label}
          {isRequired && <span className="text-orange-500 ml-1">*</span>}
        </label>
      )}

      {/* Trigger */}
      <button
        type="button"
        onClick={() => !disabled && setIsOpen(!isOpen)}
        disabled={disabled}
        className={clsx(
          "flex items-center justify-between gap-2 w-full transition-all duration-200 outline-none",
          SIZE_CLASSES[size],
          variant === "default"
            ? "bg-slate-800/60 border border-slate-700/60 hover:border-slate-600/80"
            : "bg-slate-700/60 border border-transparent hover:bg-slate-700",
          isOpen && "!border-orange-500/60 ring-2 ring-orange-500/15",
          errorText && "!border-red-500/60",
          disabled && "opacity-50 cursor-not-allowed",
          triggerClassName
        )}
      >
        <span
          className={clsx(
            "truncate text-left",
            selectedOption ? "text-slate-100" : "text-slate-500"
          )}
        >
          {selectedOption ? (
            <span className="flex items-center gap-2">
              {selectedOption.icon}
              {selectedOption.label}
            </span>
          ) : (
            placeholder
          )}
        </span>
        <ChevronDown
          className={clsx(
            "w-4 h-4 text-slate-500 transition-transform duration-200 shrink-0",
            isOpen && "rotate-180"
          )}
        />
      </button>

      {/* Error */}
      {errorText && (
        <p className="text-xs text-red-400">{errorText}</p>
      )}

      {/* Dropdown Panel */}
      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, y: -4, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.98 }}
            transition={{ duration: 0.15 }}
            className="absolute top-full left-0 right-0 z-50 mt-1 bg-slate-800 border border-slate-700/60 rounded-xl shadow-2xl shadow-black/40 overflow-hidden"
          >
            {/* Search */}
            {searchable && (
              <div className="p-2 border-b border-slate-700/40">
                <input
                  ref={searchRef}
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search..."
                  className="w-full h-7 px-2.5 text-xs bg-slate-700/60 border border-slate-600/40 rounded-lg text-slate-100 placeholder-slate-500 outline-none focus:border-orange-500/50"
                />
              </div>
            )}

            {/* Options */}
            <div
              className="overflow-y-auto py-1 scrollbar-hide"
              style={{ maxHeight }}
            >
              {filteredOptions.length === 0 ? (
                <p className="px-3 py-4 text-xs text-slate-500 text-center">
                  No options found
                </p>
              ) : (
                filteredOptions.map((option, i) => (
                  <React.Fragment key={String(option.value)}>
                    {option.divider && i > 0 && (
                      <div className="my-1 border-t border-slate-700/40" />
                    )}
                    <button
                      type="button"
                      onClick={() => handleSelect(option)}
                      disabled={option.disabled}
                      className={clsx(
                        "w-full flex items-center justify-between gap-2 px-3 py-2 text-sm transition-colors",
                        option.disabled
                          ? "opacity-40 cursor-not-allowed"
                          : "hover:bg-slate-700/60 cursor-pointer",
                        value === option.value
                          ? "text-orange-400 bg-orange-500/10"
                          : "text-slate-300"
                      )}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        {option.icon && (
                          <span className="shrink-0">{option.icon}</span>
                        )}
                        <div className="text-left min-w-0">
                          <p className="truncate font-medium">
                            {option.label}
                          </p>
                          {option.description && (
                            <p className="text-[11px] text-slate-500 truncate">
                              {option.description}
                            </p>
                          )}
                        </div>
                      </div>
                      {value === option.value && (
                        <Check className="w-3.5 h-3.5 text-orange-400 shrink-0" />
                      )}
                    </button>
                  </React.Fragment>
                ))
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}