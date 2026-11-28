import React, { useRef, useCallback, useEffect } from "react";
import { clsx } from "clsx";
import { Search, X, Loader2 } from "lucide-react";
import { debounce } from "../../utils/helpers";

interface SearchBarProps {
  value: string;
  onChange: (value: string) => void;
  onSearch?: (value: string) => void;
  placeholder?: string;
  debounceMs?: number;
  isLoading?: boolean;
  className?: string;
  inputClassName?: string;
  autoFocus?: boolean;
  clearable?: boolean;
  size?: "sm" | "md" | "lg";
  variant?: "default" | "filled" | "minimal";
}

const SIZE_CLASSES = {
  sm: "h-8 text-xs pl-8 pr-8",
  md: "h-10 text-sm pl-10 pr-10",
  lg: "h-12 text-base pl-12 pr-12",
};

const ICON_SIZE = {
  sm: "w-3.5 h-3.5",
  md: "w-4 h-4",
  lg: "w-5 h-5",
};

const ICON_POSITION = {
  sm: "left-2.5",
  md: "left-3",
  lg: "left-3.5",
};

const CLEAR_POSITION = {
  sm: "right-2.5",
  md: "right-3",
  lg: "right-3.5",
};

const VARIANT_CLASSES = {
  default:
    "bg-slate-800/60 border border-slate-700/60 hover:border-slate-600/80 focus:border-orange-500/60 focus:ring-2 focus:ring-orange-500/15 rounded-xl",
  filled:
    "bg-slate-700/60 border border-transparent hover:bg-slate-700 focus:border-orange-500/50 focus:ring-2 focus:ring-orange-500/10 rounded-xl",
  minimal:
    "bg-transparent border border-transparent focus:border-slate-600/50 rounded-lg",
};

export default function SearchBar({
  value,
  onChange,
  onSearch,
  placeholder = "Search...",
  debounceMs = 300,
  isLoading = false,
  className,
  inputClassName,
  autoFocus = false,
  clearable = true,
  size = "md",
  variant = "default",
}: SearchBarProps) {
  const inputRef = useRef<HTMLInputElement>(null);

  // Debounced search handler
  const debouncedSearch = useCallback(
    debounce((val: string) => {
      onSearch?.(val);
    }, debounceMs),
    [onSearch, debounceMs]
  );

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    onChange(val);
    debouncedSearch(val);
  };

  const handleClear = () => {
    onChange("");
    onSearch?.("");
    inputRef.current?.focus();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" && onSearch) {
      onSearch(value);
    }
    if (e.key === "Escape") {
      handleClear();
    }
  };

  useEffect(() => {
    if (autoFocus) {
      inputRef.current?.focus();
    }
  }, [autoFocus]);

  return (
    <div className={clsx("relative flex items-center", className)}>
      {/* Search Icon or Spinner */}
      <span
        className={clsx(
          "absolute pointer-events-none text-slate-500",
          ICON_POSITION[size]
        )}
      >
        {isLoading ? (
          <Loader2
            className={clsx(ICON_SIZE[size], "animate-spin text-orange-400")}
          />
        ) : (
          <Search className={clsx(ICON_SIZE[size])} />
        )}
      </span>

      {/* Input */}
      <input
        ref={inputRef}
        type="search"
        value={value}
        onChange={handleChange}
        onKeyDown={handleKeyDown}
        placeholder={placeholder}
        autoFocus={autoFocus}
        className={clsx(
          "w-full text-slate-100 placeholder-slate-500 outline-none transition-all duration-200",
          SIZE_CLASSES[size],
          VARIANT_CLASSES[variant],
          inputClassName
        )}
      />

      {/* Clear Button */}
      {clearable && value && (
        <button
          onClick={handleClear}
          className={clsx(
            "absolute text-slate-500 hover:text-slate-300 transition-colors",
            CLEAR_POSITION[size]
          )}
          type="button"
        >
          <X className={ICON_SIZE[size]} />
        </button>
      )}
    </div>
  );
}