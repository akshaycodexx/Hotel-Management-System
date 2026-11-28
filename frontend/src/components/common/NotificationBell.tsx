import { useState, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import {
    Bell,
    X,
    ExternalLink,
    CheckCircle2,
    AlertTriangle,
    AlertCircle,
    Info,
    CheckCheck,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useAppSelector, useAppDispatch } from "../../store/hooks";
import {
    markNotificationReadOnServer,
    markAllNotificationsReadOnServer,
} from "../../store/slices/notificationSlice";
import type { NotificationItem } from "../../types";
import { clsx } from "clsx";

function formatNotifTime(raw?: string): string {
    if (!raw) return "";
    try {
        const iso = raw.includes("T") && !raw.endsWith("Z") && !raw.includes("+")
            ? raw + "Z"
            : raw;
        const date = new Date(iso);
        if (isNaN(date.getTime())) return "";

        const now = new Date();
        const diffMs = now.getTime() - date.getTime();
        const diffMins = Math.floor(diffMs / 60000);

        if (diffMins < 1) return "Just now";
        if (diffMins < 60) return `${diffMins}m ago`;
        const diffHours = Math.floor(diffMins / 60);
        if (diffHours < 24) return `${diffHours}h ago`;
        return date.toLocaleDateString([], { month: "short", day: "numeric" });
    } catch {
        return "";
    }
}

export default function NotificationBell() {
    const dispatch = useAppDispatch();
    const navigate = useNavigate();
    const { notifications, unread_count } = useAppSelector((s) => s.notifications);
    const [open, setOpen] = useState(false);
    const [isMobile, setIsMobile] = useState(() =>
        typeof window !== "undefined" ? window.innerWidth < 640 : false
    );

    const dropdownRef = useRef<HTMLDivElement>(null);
    const mobileCardRef = useRef<HTMLDivElement>(null);
    const listRef = useRef<HTMLDivElement>(null);

    // Forward wheel scrolls from header/footer directly to the list container
    const handleCardWheel = (e: React.WheelEvent) => {
        if (listRef.current && !listRef.current.contains(e.target as Node)) {
            listRef.current.scrollTop += e.deltaY;
        }
    };

    // Keep screen size state updated
    useEffect(() => {
        const handleResize = () => {
            setIsMobile(window.innerWidth < 640);
        };
        window.addEventListener("resize", handleResize);
        return () => window.removeEventListener("resize", handleResize);
    }, []);

    // Close on outside click or Escape key
    useEffect(() => {
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === "Escape") setOpen(false);
        };
        const onClick = (e: MouseEvent) => {
            const target = e.target as Node;
            if (
                dropdownRef.current?.contains(target) ||
                mobileCardRef.current?.contains(target)
            ) {
                return;
            }
            setOpen(false);
        };

        if (open) {
            document.addEventListener("mousedown", onClick);
            document.addEventListener("keydown", onKeyDown);
        }
        return () => {
            document.removeEventListener("mousedown", onClick);
            document.removeEventListener("keydown", onKeyDown);
        };
    }, [open]);

    // Lock background scrolling on mobile when open
    useEffect(() => {
        if (!open || !isMobile) return;
        const originalOverflow = document.body.style.overflow;
        document.body.style.overflow = "hidden";
        return () => {
            document.body.style.overflow = originalOverflow;
        };
    }, [open, isMobile]);

    const handleClick = async (n: NotificationItem) => {
        if (!n.is_read) {
            await dispatch(markNotificationReadOnServer(n.id));
        }
        if ((n as any).action_url) {
            navigate((n as any).action_url);
            setOpen(false);
        }
    };

    const handleMarkAllRead = async () => {
        await dispatch(markAllNotificationsReadOnServer());
    };

    const displayNotifs = notifications.slice(0, 50);

    const getIcon = (type?: string) => {
        switch (type) {
            case "warning":
                return <AlertTriangle className="w-3.5 h-3.5 text-amber-400" />;
            case "error":
                return <AlertCircle className="w-3.5 h-3.5 text-red-400" />;
            case "success":
                return <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />;
            default:
                return <Info className="w-3.5 h-3.5 text-blue-400" />;
        }
    };

    // Notification card content with guaranteed internal scroll
    const renderPanelContent = () => (
        <>
            {/* Header — Fixed at top */}
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-800 bg-slate-900 shrink-0 select-none">
                <div className="flex items-center gap-2">
                    <div className="p-1.5 rounded-lg bg-orange-500/15 border border-orange-500/30 text-orange-400">
                        <Bell className="w-3.5 h-3.5" />
                    </div>
                    <h3 className="text-sm font-bold text-slate-100">
                        Notifications
                    </h3>
                    {unread_count > 0 && (
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-orange-500 text-white font-semibold font-mono">
                            {unread_count} new
                        </span>
                    )}
                </div>

                <div className="flex items-center gap-1.5">
                    {unread_count > 0 && (
                        <button
                            onClick={handleMarkAllRead}
                            className="text-[11px] text-slate-400 hover:text-orange-400 hover:bg-slate-800/60 px-2 py-1 rounded-lg transition-colors flex items-center gap-1 cursor-pointer"
                            title="Mark all as read"
                        >
                            <CheckCheck className="w-3.5 h-3.5" />
                            <span>Read all</span>
                        </button>
                    )}
                    <button
                        onClick={() => setOpen(false)}
                        className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-slate-200 transition-colors cursor-pointer"
                        aria-label="Close notifications"
                    >
                        <X className="w-4 h-4" />
                    </button>
                </div>
            </div>

            {/* Notifications List — Explicitly scrollable with visible scrollbar */}
            <div
                ref={listRef}
                className="flex-1 min-h-0 overflow-y-auto overscroll-contain divide-y divide-slate-800/60 bg-slate-900"
                style={{
                    overflowY: "auto",
                    WebkitOverflowScrolling: "touch",
                    touchAction: "pan-y",
                }}
            >
                {displayNotifs.length === 0 ? (
                    <div className="py-14 px-4 text-center bg-slate-900">
                        <div className="w-12 h-12 rounded-2xl bg-slate-800/60 border border-slate-700/50 flex items-center justify-center mx-auto mb-3">
                            <Bell className="w-5 h-5 text-slate-500" />
                        </div>
                        <p className="text-sm font-semibold text-slate-300">
                            All caught up!
                        </p>
                        <p className="text-xs text-slate-500 mt-1">
                            No notifications yet
                        </p>
                    </div>
                ) : (
                    displayNotifs.map((n) => {
                        const timeStr = formatNotifTime(
                            n.timestamp || (n as any).created_at
                        );
                        const actionUrl = (n as any).action_url;

                        return (
                            <button
                                key={n.id}
                                onClick={() => handleClick(n)}
                                className={clsx(
                                    "w-full text-left p-3.5 transition-colors relative flex items-start gap-3 cursor-pointer",
                                    n.is_read
                                        ? "bg-slate-900 hover:bg-slate-800/60 opacity-80"
                                        : "bg-slate-900 hover:bg-slate-800/80 border-l-2 border-l-orange-500"
                                )}
                            >
                                {/* Type Icon */}
                                <div
                                    className={clsx(
                                        "w-7 h-7 rounded-lg flex items-center justify-center shrink-0 border mt-0.5",
                                        n.type === "warning" && "bg-amber-500/10 border-amber-500/25",
                                        n.type === "error" && "bg-red-500/10 border-red-500/25",
                                        n.type === "success" && "bg-emerald-500/10 border-emerald-500/25",
                                        (!n.type || n.type === "info") && "bg-blue-500/10 border-blue-500/25"
                                    )}
                                >
                                    {getIcon(n.type)}
                                </div>

                                {/* Message Body */}
                                <div className="flex-1 min-w-0 pr-2">
                                    <div className="flex items-center justify-between gap-2">
                                        <p
                                            className={clsx(
                                                "text-xs font-semibold truncate",
                                                n.is_read ? "text-slate-300" : "text-slate-100"
                                            )}
                                        >
                                            {n.title}
                                        </p>
                                        {timeStr && (
                                            <span className="text-[10px] text-slate-500 shrink-0 font-medium">
                                                {timeStr}
                                            </span>
                                        )}
                                    </div>

                                    <p className="text-[11px] text-slate-400 mt-0.5 leading-relaxed line-clamp-2">
                                        {n.message}
                                    </p>

                                    {actionUrl && (
                                        <div className="flex items-center gap-1 mt-1.5 text-[10px] font-semibold text-orange-400">
                                            <span>View Details</span>
                                            <ExternalLink className="w-2.5 h-2.5" />
                                        </div>
                                    )}
                                </div>

                                {/* Unread indicator */}
                                {!n.is_read && (
                                    <span className="w-2 h-2 rounded-full bg-orange-500 shrink-0 mt-2" />
                                )}
                            </button>
                        );
                    })
                )}
            </div>

            {/* Footer — Fixed at bottom */}
            {displayNotifs.length > 0 && (
                <div className="px-4 py-2.5 bg-slate-900 border-t border-slate-800 flex items-center justify-between text-[10px] text-slate-400 shrink-0 select-none">
                    <span>Showing {displayNotifs.length} notifications</span>
                    {unread_count > 0 && (
                        <span className="text-orange-400 font-semibold">
                            {unread_count} unread
                        </span>
                    )}
                </div>
            )}
        </>
    );

    return (
        <div className="relative" ref={dropdownRef}>
            {/* Bell Button */}
            <button
                onClick={() => setOpen(!open)}
                className={clsx(
                    "relative p-2 rounded-xl transition-all duration-150 cursor-pointer",
                    open
                        ? "bg-slate-800 text-orange-400 shadow-sm"
                        : "text-slate-400 hover:text-slate-100 hover:bg-slate-800/70"
                )}
                aria-label="Toggle notifications"
                title="Notifications"
            >
                <Bell className="w-4 h-4" />
                {unread_count > 0 && (
                    <>
                        <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-orange-500 animate-ping" />
                        <span className="absolute -top-1 -right-1 min-w-[17px] h-4 px-1 rounded-full bg-orange-500 text-white text-[9px] font-bold flex items-center justify-center shadow-md shadow-orange-500/30">
                            {unread_count > 99 ? "99+" : unread_count}
                        </span>
                    </>
                )}
            </button>

            {/* Notification Drawer / Dropdown */}
            {open &&
                (isMobile
                    ? createPortal(
                          <>
                              {/* Mobile Backdrop overlay */}
                              <div
                                  className="fixed inset-0 bg-black/60 backdrop-blur-xs z-[9998]"
                                  onClick={() => setOpen(false)}
                              />

                              {/* Mobile Drawer Card — 100% viewport safe with guaranteed scrolling */}
                              <div
                                  ref={mobileCardRef}
                                  className="fixed inset-x-3 top-14 z-[9999] bg-slate-900 border border-slate-700/90 rounded-2xl shadow-2xl overflow-hidden flex flex-col"
                                  style={{
                                      height: displayNotifs.length > 3 ? "min(75vh, 520px)" : "auto",
                                      maxHeight: "calc(100vh - 80px)",
                                  }}
                                  onWheel={handleCardWheel}
                              >
                                  {renderPanelContent()}
                              </div>
                          </>,
                          document.body
                      )
                    : (
                          <div
                              className="absolute right-0 top-full mt-2 w-80 sm:w-96 bg-slate-900 border border-slate-700/90 rounded-2xl shadow-2xl shadow-black/80 overflow-hidden z-50 flex flex-col"
                              style={{
                                  height: displayNotifs.length > 3 ? "480px" : "auto",
                                  maxHeight: "calc(100vh - 90px)",
                              }}
                              onWheel={handleCardWheel}
                          >
                              {renderPanelContent()}
                          </div>
                      ))}
        </div>
    );
}
