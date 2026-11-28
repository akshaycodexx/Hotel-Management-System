import { useEffect, useState, useCallback, useRef } from "react";
import { apiGet, apiPost } from "../api/axios";
import toast from "react-hot-toast";

const POLL_INTERVAL = 10_000; // 10s
const SESSION_COOKIE = "rms_customer_session";
const SHOWN_COOKIE = "rms_notif_shown";
const COOKIE_DAYS = 1;

interface CustomerNotif {
  id: string;
  type: string;
  title: string;
  message: string;
  action_url?: string | null;
  is_read: boolean;
  read_at?: string | null;
  created_at: string;
}

// ─── Cookie helpers ────────────────────────────────
function setCookie(name: string, value: string, days = COOKIE_DAYS) {
  const expires = new Date(Date.now() + days * 864e5).toUTCString();
  document.cookie = `${name}=${encodeURIComponent(value)}; expires=${expires}; path=/; SameSite=Lax`;
}

function getCookie(name: string): string | null {
  const m = document.cookie.match(new RegExp(`(^| )${name}=([^;]+)`));
  return m ? decodeURIComponent(m[2]) : null;
}

function getShownIds(): Set<string> {
  const raw = getCookie(SHOWN_COOKIE);
  try {
    return new Set(raw ? (JSON.parse(raw) as string[]) : []);
  } catch {
    return new Set();
  }
}

function addShownId(id: string) {
  const ids = getShownIds();
  ids.add(id);
  const trimmed = Array.from(ids).slice(-50);
  setCookie(SHOWN_COOKIE, JSON.stringify(trimmed));
}

// ─── Hook ──────────────────────────────────────────
export function useCustomerNotifications(sessionId?: string | null) {
  const [notifications, setNotifications] = useState<CustomerNotif[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const shownRef = useRef(getShownIds());

  // Persist session id
  useEffect(() => {
    if (sessionId) setCookie(SESSION_COOKIE, sessionId);
  }, [sessionId]);

  // Ask for browser notification permission (once)
  useEffect(() => {
    if ("Notification" in window && Notification.permission === "default") {
      Notification.requestPermission().catch(() => {});
    }
  }, []);

  const fetchNotifications = useCallback(async () => {
    if (!sessionId) return;
    try {
      const res = await apiGet<{ notifications: CustomerNotif[]; unread_count: number }>(
        `/notifications/session/${sessionId}`
      );
      const list = res.data?.notifications ?? [];
      const unread = res.data?.unread_count ?? 0;
      setNotifications(list);
      setUnreadCount(unread);

      // Show toast + browser notification for NEW unread ones
      list.forEach((n) => {
        if (!n.is_read && !shownRef.current.has(n.id)) {
          shownRef.current.add(n.id);
          addShownId(n.id);

          toast(`${n.title}\n${n.message}`, {
            duration: 5000,
            style: {
              background: "#1e293b",
              color: "#f8fafc",
              border: "1px solid #f97316",
              borderRadius: "12px",
              fontSize: "13px",
              whiteSpace: "pre-line",
            },
          });

          // Browser notification (works when tab unfocused)
          if ("Notification" in window && Notification.permission === "granted") {
            try {
              new Notification(n.title, {
                body: n.message,
                icon: "/favicon.svg",
                tag: n.id,
              });
            } catch {}
          }
        }
      });
    } catch {
      // silent
    }
  }, [sessionId]);

  useEffect(() => {
    if (!sessionId) {
      setNotifications([]);
      setUnreadCount(0);
      return;
    }
    fetchNotifications();
    const t = setInterval(fetchNotifications, POLL_INTERVAL);
    return () => clearInterval(t);
  }, [sessionId, fetchNotifications]);

  const markAllRead = useCallback(async () => {
    if (!sessionId) return;
    await apiPost(`/notifications/session/${sessionId}/mark-all-read`, {});
    await fetchNotifications();
  }, [sessionId, fetchNotifications]);

  return { notifications, unreadCount, markAllRead, refetch: fetchNotifications };
}

/**
 * Read persisted session ID from cookie (for browser reopen scenarios).
 */
export function getPersistedSessionId(): string | null {
  return getCookie(SESSION_COOKIE);
}