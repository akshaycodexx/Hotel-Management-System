// src/contexts/TimezoneContext.tsx
import React, {
    createContext,
    useContext,
    useEffect,
    useState,
    type ReactNode,
} from "react";
import {
    getTimezone,
    setTimezone as setTimezoneInStore,
    subscribeToTimezone,
} from "../utils/timezone";

interface TimezoneContextValue {
    /** Current active timezone (e.g., "Asia/Kolkata"). */
    timezone: string;
    /** Change the timezone globally. */
    setTimezone: (tz: string) => void;
    /** Live "now" — updated every second. Use this instead of `new Date()`. */
    now: Date;
}

const TimezoneContext = createContext<TimezoneContextValue | null>(null);

interface Props {
    children: ReactNode;
    /** How often the "now" value ticks. Default: 1000ms. */
    tickInterval?: number;
}

/**
 * Wrap your entire app in this. It provides:
 *  - Current timezone
 *  - Live "now" Date (updates every second)
 *  - setTimezone function
 *
 * When timezone changes OR every second, all consumers re-render.
 */
export function TimezoneProvider({ children, tickInterval = 1000 }: Props) {
    const [timezone, setTimezoneState] = useState<string>(getTimezone());
    const [now, setNow] = useState<Date>(new Date());

    useEffect(() => {
        // Tick every second
        const intervalId = setInterval(() => {
            setNow(new Date());
        }, tickInterval);

        // React to timezone changes made anywhere
        const unsub = subscribeToTimezone((newTz) => {
            setTimezoneState(newTz);
            setNow(new Date()); // force immediate refresh
        });

        return () => {
            clearInterval(intervalId);
            unsub();
        };
    }, [tickInterval]);

    const setTimezone = (tz: string) => {
        setTimezoneInStore(tz); // updates module state + notifies subscribers
    };

    return (
        <TimezoneContext.Provider value={{ timezone, setTimezone, now }}>
            {children}
        </TimezoneContext.Provider>
    );
}

const defaultTimezoneValue: TimezoneContextValue = {
    timezone: "Asia/Kolkata",
    now: new Date(),
    setTimezone: () => {},
};

/**
 * Hook — returns { timezone, now, setTimezone }.
 * Any component using this re-renders every second AND on TZ change.
 */
export function useTimezoneContext(): TimezoneContextValue {
    const ctx = useContext(TimezoneContext);
    if (!ctx) {
        return defaultTimezoneValue;
    }
    return ctx;
}

/**
 * Shortcut — returns the live `now` Date only.
 * Use in any component that needs "current time"-based display.
 */
export function useNow(): Date {
    return useTimezoneContext().now;
}

/**
 * Shortcut — returns the current timezone string.
 * Also triggers re-render on TZ change (and every second).
 */
export function useTimezone(): string {
    return useTimezoneContext().timezone;
}