// src/components/common/TimezoneSelector.tsx
import React, { useState, useEffect } from "react";
import { Globe, Check } from "lucide-react";
import { useAppSelector } from "../../store/hooks";
import { useTimezone, useTimezoneContext } from "../../context/TimezoneContext";
import { COMMON_TIMEZONES, canChangeTimezone } from "../../utils/timezone";

interface Props {
    className?: string;
    readOnlyForOthers?: boolean;
}

export default function TimezoneSelector({
    className = "",
    readOnlyForOthers = false,
}: Props) {
    const user = useAppSelector((s) => s.auth?.user);
    const tz = useTimezone();
    const { setTimezone } = useTimezoneContext();
    const [isOpen, setIsOpen] = useState(false);
    const allowed = canChangeTimezone(user?.role);

    useEffect(() => {
        if (!isOpen) return;
        const onClick = (e: MouseEvent) => {
            const target = e.target as HTMLElement;
            if (!target.closest("[data-timezone-selector]")) setIsOpen(false);
        };
        document.addEventListener("mousedown", onClick);
        return () => document.removeEventListener("mousedown", onClick);
    }, [isOpen]);

    const currentOption =
        COMMON_TIMEZONES.find((opt) => opt.value === tz) ?? {
            value: tz,
            label: tz,
            offset: "",
            shortLabel: tz,
        };

    if (!allowed && !readOnlyForOthers) return null;

    if (!allowed && readOnlyForOthers) {
        return (
            <div
                className={`inline-flex items-center gap-1.5 text-xs text-slate-500 ${className}`}
                title={`Timezone: ${currentOption.label}`}
            >
                <Globe className="w-3.5 h-3.5" />
                <span className="font-medium">{currentOption.shortLabel}</span>
            </div>
        );
    }

    return (
        <div data-timezone-selector className={`relative inline-block ${className}`}>
            <button
                type="button"
                onClick={() => setIsOpen(!isOpen)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-800 border border-slate-700 hover:border-orange-500/50 text-xs text-slate-200 transition-colors"
                title="Change timezone"
            >
                <Globe className="w-3.5 h-3.5 text-orange-400" />
                <span className="font-medium">{currentOption.shortLabel}</span>
                <span className="text-slate-500 text-[10px]">{currentOption.offset}</span>
            </button>

            {isOpen && (
                <div className="absolute top-full right-0 mt-1 w-72 bg-slate-800 border border-slate-700 rounded-xl shadow-2xl z-50 overflow-hidden">
                    <div className="px-3 py-2 border-b border-slate-700 bg-slate-900/50">
                        <p className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider">
                            Select Timezone
                        </p>
                    </div>
                    <div className="max-h-72 overflow-y-auto">
                        {COMMON_TIMEZONES.map((opt) => {
                            const active = opt.value === tz;
                            return (
                                <button
                                    key={opt.value}
                                    type="button"
                                    onClick={() => {
                                        setTimezone(opt.value);
                                        setIsOpen(false);
                                    }}
                                    className={`w-full flex items-center justify-between px-3 py-2 text-xs text-left transition-colors ${active
                                        ? "bg-orange-500/10 text-orange-400"
                                        : "text-slate-300 hover:bg-slate-700/50"
                                        }`}
                                >
                                    <div className="flex flex-col min-w-0">
                                        <span className="font-medium truncate">{opt.label}</span>
                                        <span className="text-[10px] text-slate-500">
                                            {opt.shortLabel} · {opt.offset}
                                        </span>
                                    </div>
                                    {active && <Check className="w-3.5 h-3.5 shrink-0 text-orange-400" />}
                                </button>
                            );
                        })}
                    </div>
                </div>
            )}
        </div>
    );
}