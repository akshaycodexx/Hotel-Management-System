import React, { useState, useEffect } from "react";
import { clsx } from "clsx";
import { Clock } from "lucide-react";
import type { KitchenTimerProps } from "../../types/kitchen";
import { differenceInMinutes, differenceInSeconds, parseISO } from "date-fns";

export default function KitchenTimer({
  startTime,
  warningThresholdMinutes = 15,
  dangerThresholdMinutes = 25,
}: KitchenTimerProps) {
  const [elapsed, setElapsed] = useState({ minutes: 0, seconds: 0 });

  useEffect(() => {
    const start = parseISO(startTime);

    const update = () => {
      const now = new Date();
      const totalSeconds = differenceInSeconds(now, start);
      setElapsed({
        minutes: Math.floor(totalSeconds / 60),
        seconds: totalSeconds % 60,
      });
    };

    update();
    const interval = setInterval(update, 1000);
    return () => clearInterval(interval);
  }, [startTime]);

  const totalMinutes = elapsed.minutes;
  const isDanger = totalMinutes >= dangerThresholdMinutes;
  const isWarning =
    totalMinutes >= warningThresholdMinutes && !isDanger;

  const formattedTime = `${String(elapsed.minutes).padStart(2, "0")}:${String(
    elapsed.seconds
  ).padStart(2, "0")}`;

  return (
    <div
      className={clsx(
        "flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-mono font-bold",
        isDanger
          ? "bg-red-500/15 border-red-500/30 text-red-400 animate-pulse"
          : isWarning
          ? "bg-amber-500/15 border-amber-500/30 text-amber-400"
          : "bg-slate-700/40 border-slate-600/30 text-slate-300"
      )}
    >
      <Clock
        className={clsx(
          "w-3 h-3",
          isDanger
            ? "text-red-400"
            : isWarning
            ? "text-amber-400"
            : "text-slate-500"
        )}
      />
      {formattedTime}
    </div>
  );
}