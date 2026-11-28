// src/components/common/HeaderClock.tsx
import React from "react";
import { Clock } from "lucide-react";
import { useNow, useTimezone } from "../../context/TimezoneContext";
import { formatTime, formatDateTime } from "../../utils/formatters";
import { getTimezoneShortLabel } from "../../utils/timezone";

interface Props {
    format?: "time" | "datetime";
    showIcon?: boolean;
    showTimezone?: boolean;
    className?: string;
}

export default function HeaderClock({
    format = "time",
    showIcon = true,
    showTimezone = true,
    className = "",
}: Props) {
    const now = useNow();          // ✅ Live tick
    useTimezone();                  // ✅ Also react to TZ changes

    const time = format === "datetime" ? formatDateTime(now) : formatTime(now);
    const tzLabel = getTimezoneShortLabel();

    return (
        <span
            className={`inline-flex items-center gap-1.5 text-xs text-slate-400 tabular-nums ${className}`}
        >
            {showIcon && <Clock className="w-3.5 h-3.5 text-slate-500" />}
            <span>{time}</span>
            {showTimezone && (
                <span className="text-[10px] text-slate-600 font-medium">
                    {tzLabel}
                </span>
            )}
        </span>
    );
}