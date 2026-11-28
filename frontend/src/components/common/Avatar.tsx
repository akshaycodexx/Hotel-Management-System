import React from "react";
import { clsx } from "clsx";
import { getInitials, stringToColor } from "../../utils/helpers";
import { User } from "lucide-react";

type AvatarSize = "xs" | "sm" | "md" | "lg" | "xl";

interface AvatarProps {
  name?: string;
  src?: string;
  size?: AvatarSize;
  className?: string;
  showStatus?: boolean;
  status?: "online" | "offline" | "busy" | "away";
  rounded?: "sm" | "md" | "lg" | "full";
  onClick?: () => void;
}

interface AvatarGroupProps {
  users: { name: string; src?: string }[];
  max?: number;
  size?: AvatarSize;
  className?: string;
}

const SIZE_CLASSES: Record<AvatarSize, string> = {
  xs: "w-6 h-6 text-[9px]",
  sm: "w-8 h-8 text-xs",
  md: "w-10 h-10 text-sm",
  lg: "w-12 h-12 text-base",
  xl: "w-16 h-16 text-lg",
};

const STATUS_CLASSES = {
  online: "bg-emerald-400",
  offline: "bg-slate-500",
  busy: "bg-red-400",
  away: "bg-amber-400",
};

const STATUS_SIZE: Record<AvatarSize, string> = {
  xs: "w-1.5 h-1.5 border",
  sm: "w-2 h-2 border",
  md: "w-2.5 h-2.5 border-2",
  lg: "w-3 h-3 border-2",
  xl: "w-3.5 h-3.5 border-2",
};

const ROUNDED_CLASSES = {
  sm: "rounded-sm",
  md: "rounded-md",
  lg: "rounded-xl",
  full: "rounded-full",
};

export default function Avatar({
  name,
  src,
  size = "md",
  className,
  showStatus = false,
  status = "online",
  rounded = "lg",
  onClick,
}: AvatarProps) {
  const initials = name ? getInitials(name) : "";
  const bgColor = name ? stringToColor(name) : "#475569";

  return (
    <div
      className={clsx("relative shrink-0", onClick && "cursor-pointer")}
      onClick={onClick}
    >
      {src ? (
        <img
          src={src}
          alt={name || "Avatar"}
          className={clsx(
            "object-cover",
            SIZE_CLASSES[size],
            ROUNDED_CLASSES[rounded],
            className
          )}
        />
      ) : (
        <div
          className={clsx(
            "flex items-center justify-center font-bold text-white",
            SIZE_CLASSES[size],
            ROUNDED_CLASSES[rounded],
            className
          )}
          style={{ backgroundColor: bgColor }}
        >
          {initials || (
            <User
              className={clsx(
                size === "xs" ? "w-3 h-3" : "w-4 h-4"
              )}
            />
          )}
        </div>
      )}

      {/* Status Dot */}
      {showStatus && (
        <span
          className={clsx(
            "absolute bottom-0 right-0 rounded-full border-slate-900",
            STATUS_CLASSES[status],
            STATUS_SIZE[size]
          )}
        />
      )}
    </div>
  );
}

export function AvatarGroup({
  users,
  max = 4,
  size = "sm",
  className,
}: AvatarGroupProps) {
  const visible = users.slice(0, max);
  const remaining = users.length - max;

  return (
    <div className={clsx("flex items-center -space-x-2", className)}>
      {visible.map((user, i) => (
        <div
          key={i}
          className="ring-2 ring-slate-900 rounded-xl"
        >
          <Avatar name={user.name} src={user.src} size={size} />
        </div>
      ))}
      {remaining > 0 && (
        <div
          className={clsx(
            "flex items-center justify-center font-bold text-slate-400 bg-slate-700 ring-2 ring-slate-900 rounded-xl",
            SIZE_CLASSES[size]
          )}
        >
          +{remaining}
        </div>
      )}
    </div>
  );
}