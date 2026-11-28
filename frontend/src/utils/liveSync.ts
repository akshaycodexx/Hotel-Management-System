// src/utils/liveSync.ts
import { useEffect, useRef } from "react";
import { getActiveUser } from "./authStorage";

export type LiveEventType =
  | "ORDER_APPROVED"
  | "ORDER_REJECTED"
  | "ORDER_SUBMITTED"
  | "ORDER_READY"
  | "ORDER_SERVED"
  | "SESSION_UPDATED"
  | "PAYMENT_COMPLETED"
  | "TABLES_UPDATED"
  | "AUTH_LOGOUT"
  | "ALL";

interface LiveSyncMessage {
  event: LiveEventType;
  payload?: any;
  tenantId?: string | null;
  timestamp: number;
}

const CHANNEL_NAME = "rms_live_sync_bus";
const CUSTOM_EVENT_NAME = "rms_live_event_internal";

let broadcastChannel: BroadcastChannel | null = null;
try {
  if (typeof window !== "undefined" && "BroadcastChannel" in window) {
    broadcastChannel = new BroadcastChannel(CHANNEL_NAME);
  }
} catch {
  broadcastChannel = null;
}

function isTenantMatch(msg: LiveSyncMessage): boolean {
  if (msg.event === "AUTH_LOGOUT") return true;
  const activeTenantId = getActiveUser()?.tenant_id ?? null;
  // If both sides have a concrete tenant_id and they differ, drop the cross-tenant event!
  if (msg.tenantId && activeTenantId && msg.tenantId !== activeTenantId) {
    return false;
  }
  return true;
}

/**
 * Emit a tenant-scoped live event to all components in the current window and other matching tabs.
 */
export function emitLiveEvent(event: LiveEventType, payload?: any): void {
  const message: LiveSyncMessage = {
    event,
    payload,
    tenantId: event === "AUTH_LOGOUT" ? null : (getActiveUser()?.tenant_id ?? null),
    timestamp: Date.now(),
  };

  try {
    if (broadcastChannel) {
      broadcastChannel.postMessage(message);
    }
  } catch (err) {
    console.warn("BroadcastChannel error:", err);
  }

  try {
    if (typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent(CUSTOM_EVENT_NAME, { detail: message })
      );
    }
  } catch (err) {
    console.warn("CustomEvent dispatch error:", err);
  }
}

/**
 * React hook to subscribe to live sync events across tabs and within the active window.
 */
export function useLiveSync(
  events: LiveEventType[],
  handler: (event: LiveEventType, payload?: any) => void
): void {
  const handlerRef = useRef(handler);
  handlerRef.current = handler;

  const eventsRef = useRef(events);
  eventsRef.current = events;

  useEffect(() => {
    const handleMessage = (msg: LiveSyncMessage) => {
      if (!msg || !msg.event) return;
      if (!isTenantMatch(msg)) return;
      const targetEvents = eventsRef.current;
      if (targetEvents.includes("ALL") || targetEvents.includes(msg.event)) {
        handlerRef.current(msg.event, msg.payload);
      }
    };

    const onBroadcastMessage = (e: MessageEvent<LiveSyncMessage>) => {
      handleMessage(e.data);
    };

    if (broadcastChannel) {
      broadcastChannel.addEventListener("message", onBroadcastMessage);
    }

    const onInternalMessage = (e: Event) => {
      const customEvent = e as CustomEvent<LiveSyncMessage>;
      handleMessage(customEvent.detail);
    };

    window.addEventListener(CUSTOM_EVENT_NAME, onInternalMessage);

    return () => {
      if (broadcastChannel) {
        broadcastChannel.removeEventListener("message", onBroadcastMessage);
      }
      window.removeEventListener(CUSTOM_EVENT_NAME, onInternalMessage);
    };
  }, []);
}

/**
 * Direct event listener subscription (non-hook version)
 */
export function onLiveEvent(
  event: LiveEventType,
  callback: (payload?: any) => void
): () => void {
  const dispatchIfMatch = (msg: LiveSyncMessage | undefined) => {
    if (!msg || !isTenantMatch(msg)) return;
    if (event === "ALL" || msg.event === event) {
      callback(msg.payload);
    }
  };

  const handler = (e: Event) => {
    const customEvent = e as CustomEvent<LiveSyncMessage>;
    dispatchIfMatch(customEvent.detail);
  };
  window.addEventListener(CUSTOM_EVENT_NAME, handler);

  const bcHandler = (e: MessageEvent<LiveSyncMessage>) => {
    dispatchIfMatch(e.data);
  };
  if (broadcastChannel) {
    broadcastChannel.addEventListener("message", bcHandler);
  }

  return () => {
    window.removeEventListener(CUSTOM_EVENT_NAME, handler);
    if (broadcastChannel) {
      broadcastChannel.removeEventListener("message", bcHandler);
    }
  };
}
