import { useCallback, useEffect, useRef } from "react";
import toast from "react-hot-toast";
import { useAppDispatch, useAppSelector } from "../store/hooks";
import {
  pushNotification,
  markAsRead,
  markAllAsRead,
  removeNotification,
  clearAllNotifications,
  fetchNotifications,
} from "../store/slices/notificationSlice";
import type { NotificationItem } from "../types";
import { useNotificationPolling } from "./usePolling";
import { useCurrentUser } from "../store/hooks";

export interface UseNotificationReturn {
  notifications: NotificationItem[];
  unreadCount: number;
  isLoading: boolean;

  notify: (
    type: NotificationItem["type"],
    title: string,
    message: string,
    options?: Partial<Omit<NotificationItem, "type" | "title" | "message">>
  ) => void;

  notifySuccess: (title: string, message: string) => void;
  notifyError: (title: string, message: string) => void;
  notifyWarning: (title: string, message: string) => void;
  notifyInfo: (title: string, message: string) => void;

  markRead: (id: string) => void;
  markAllRead: () => void;
  remove: (id: string) => void;
  clearAll: () => void;
}

// Sound effect map
const NOTIFICATION_SOUNDS: Record<string, string> = {
  success: "/assets/sounds/success.mp3",
  error: "/assets/sounds/error.mp3",
  warning: "/assets/sounds/warning.mp3",
  info: "/assets/sounds/info.mp3",
  order: "/assets/sounds/order.mp3",
};

function playSound(type: string): void {
  try {
    const src = NOTIFICATION_SOUNDS[type] || NOTIFICATION_SOUNDS.info;
    const audio = new Audio(src);
    audio.volume = 0.4;
    audio.play().catch(() => {
      // Silently ignore — user may have blocked autoplay
    });
  } catch {
    // Ignore audio errors
  }
}

/**
 * Hook for managing in-app notifications with toast display,
 * sound effects, and notification center state.
 */
export function useNotification(): UseNotificationReturn {
  const dispatch = useAppDispatch();
  const user = useCurrentUser();

  const { notifications, unread_count, isLoading } = useAppSelector(
    (state) => state.notifications
  );

  const prevUnreadCount = useRef(unread_count);

  // Play sound when new notifications arrive
  useEffect(() => {
    if (unread_count > prevUnreadCount.current) {
      playSound("info");
    }
    prevUnreadCount.current = unread_count;
  }, [unread_count]);

  // Poll for new notifications (only for staff roles)
  const pollNotifications = useCallback(async () => {
    if (!user) return;
    await dispatch(fetchNotifications()).unwrap().catch(() => {});
  }, [dispatch, user]);

  useNotificationPolling(pollNotifications, !!user);

  /**
   * Core notify method — pushes to store and shows toast
   */
  const notify = useCallback(
    (
      type: NotificationItem["type"],
      title: string,
      message: string,
      options?: Partial<Omit<NotificationItem, "type" | "title" | "message">>
    ) => {
      // Push to Redux store (notification center)
      dispatch(
        pushNotification({
          type,
          title,
          message,
          ...options,
        })
      );

      // Show toast
      const toastMessage = `${title}: ${message}`;
      switch (type) {
        case "success":
          toast.success(toastMessage, { duration: 4000 });
          break;
        case "error":
          toast.error(toastMessage, { duration: 6000 });
          break;
        case "warning":
          toast(toastMessage, {
            icon: "⚠️",
            duration: 5000,
            style: {
              background: "#451a03",
              color: "#fde68a",
              border: "1px solid #92400e",
            },
          });
          break;
        case "info":
        default:
          toast(toastMessage, {
            icon: "ℹ️",
            duration: 4000,
            style: {
              background: "#1e3a5f",
              color: "#bfdbfe",
              border: "1px solid #1d4ed8",
            },
          });
          break;
      }
    },
    [dispatch]
  );

  const notifySuccess = useCallback(
    (title: string, message: string) => notify("success", title, message),
    [notify]
  );

  const notifyError = useCallback(
    (title: string, message: string) => notify("error", title, message),
    [notify]
  );

  const notifyWarning = useCallback(
    (title: string, message: string) => notify("warning", title, message),
    [notify]
  );

  const notifyInfo = useCallback(
    (title: string, message: string) => notify("info", title, message),
    [notify]
  );

  const markRead = useCallback(
    (id: string) => dispatch(markAsRead(id)),
    [dispatch]
  );

  const markAllRead = useCallback(
    () => dispatch(markAllAsRead()),
    [dispatch]
  );

  const remove = useCallback(
    (id: string) => dispatch(removeNotification(id)),
    [dispatch]
  );

  const clearAll = useCallback(
    () => dispatch(clearAllNotifications()),
    [dispatch]
  );

  return {
    notifications,
    unreadCount: unread_count,
    isLoading,
    notify,
    notifySuccess,
    notifyError,
    notifyWarning,
    notifyInfo,
    markRead,
    markAllRead,
    remove,
    clearAll,
  };
}