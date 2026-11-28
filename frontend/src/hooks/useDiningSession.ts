import { useCallback } from "react";
import { useAppDispatch, useAppSelector } from "../store/hooks";
import {
  lookupOrCreateSession,
  requestBill,
  clearCurrentSession,
} from "../store/slices/sessionSlice";
import { clearCart } from "../store/slices/cartSlice";
import type { CreateSessionPayload, SessionLookupParams } from "../types/session";
import { getCurrentBusinessDate } from "../utils/formatters";
import { useSessionPolling } from "./usePolling";
import { useLiveSync } from "../utils/liveSync";
import { getSessionById } from "../api/sessionApi";
import { setCurrentSession } from "../store/slices/sessionSlice";
import { STORAGE_KEYS } from "../utils/constants";
import { removeLocalStorage } from "../utils/helpers";
import { useNotification } from "./useNotification";

export interface UseDiningSessionReturn {
  session: ReturnType<typeof useAppSelector> extends infer T ? T : never;
  isLoading: boolean;
  isCreating: boolean;
  error: string | null;
  isBillRequested: boolean;

  initializeSession: (
    tableId: string,
    customerName: string,
    customerPhone: string
  ) => Promise<void>;

  refreshSession: () => Promise<void>;
  handleRequestBill: () => Promise<void>;
  endSession: () => void;
}

/**
 * Primary hook for managing the customer's dining session lifecycle.
 * Handles session lookup, creation, polling, and bill request.
 */
export function useDiningSession() {
  const dispatch = useAppDispatch();
  const { notifyWarning } = useNotification();

  const { currentSession, isLoading, isCreating, error, isBillRequested } =
    useAppSelector((state) => state.session);

  /**
   * Clear session state and remove local persistence (auto-logout)
   */
  const endSession = useCallback(() => {
    dispatch(clearCurrentSession());
    dispatch(clearCart());
    removeLocalStorage(STORAGE_KEYS.SESSION_DATA);
    removeLocalStorage(STORAGE_KEYS.CUSTOMER_SESSION_TOKEN);
    removeLocalStorage(STORAGE_KEYS.CART_DATA);
    if (typeof document !== "undefined") {
      document.cookie = "rms_customer_session=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/; SameSite=Lax";
      document.cookie = "rms_notif_shown=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/; SameSite=Lax";
    }
  }, [dispatch]);

  /**
   * Look up an existing session or create a new one
   */
  const initializeSession = useCallback(
    async (
      tableId: string,
      customerName: string,
      customerPhone: string
    ) => {
      const businessDate = getCurrentBusinessDate();

      const lookupParams: SessionLookupParams = {
        table_id: tableId,
        phone: customerPhone,
        business_date: businessDate,
      };

      const createPayload: CreateSessionPayload = {
        table_id: tableId,
        customer_name: customerName,
        customer_phone: customerPhone,
        business_date: businessDate,
      };

      await dispatch(
        lookupOrCreateSession({ lookupParams, createPayload })
      ).unwrap();
    },
    [dispatch]
  );

  /**
   * Refresh the current session data from the server
   */
  const refreshSession = useCallback(async () => {
    if (!currentSession?.id) return;

    try {
      const updated = await getSessionById(currentSession.id);
      if (!updated) {
        endSession();
        return;
      }

      // Check if session was cancelled due to inactivity (20 minutes without placing order)
      if (updated.status === "Cancelled" && updated.payment_status !== "Completed") {
        endSession();
        notifyWarning(
          "Session Expired",
          "Your dining session has expired due to 20 minutes of inactivity without placing an order. Please scan the table QR code to start a new session."
        );
        return;
      }

      // For active, billed, or completed/closed sessions, update Redux state
      // (Do NOT endSession on Closed + Completed so customer can view receipt/bill)
      dispatch(setCurrentSession(updated));
    } catch (err: any) {
      if (err?.response?.status === 404 || err?.status === 404 || err?.status === 401) {
        endSession();
      }
      console.warn("Failed to refresh session:", err);
    }
  }, [currentSession?.id, dispatch, endSession, notifyWarning]);

  /**
   * Polling callback — auto-refresh session status
   */
  const pollSessionStatus = useCallback(async () => {
    if (!currentSession?.id) return;
    if (
      currentSession.payment_status === "Completed" ||
      currentSession.status === "Closed" ||
      currentSession.status === "Archived" ||
      currentSession.status === "Cancelled"
    ) {
      return;
    }

    await refreshSession();
  }, [currentSession?.id, currentSession?.status, currentSession?.payment_status, refreshSession]);

  // Auto-poll session status while session is active and unpaid
  useSessionPolling(
    pollSessionStatus,
    !!currentSession &&
      currentSession.payment_status !== "Completed" &&
      currentSession.status !== "Closed" &&
      currentSession.status !== "Archived" &&
      currentSession.status !== "Cancelled"
  );

  // Instant broadcast sync across tabs when payment is confirmed or session is updated
  useLiveSync(["PAYMENT_COMPLETED", "SESSION_UPDATED"], (_event, payload) => {
    if (!currentSession?.id) return;
    if (!payload?.sessionId || payload.sessionId === currentSession.id) {
      if (payload?.session) {
        const updated = payload.session;
        if (updated.status === "Cancelled" && updated.payment_status !== "Completed") {
          endSession();
          notifyWarning(
            "Session Expired",
            "Your dining session has expired due to 20 minutes of inactivity without placing an order. Please scan the table QR code to start a new session."
          );
        } else {
          dispatch(setCurrentSession(updated));
        }
      } else {
        refreshSession();
      }
    }
  });

  /**
   * Customer requests the final bill
   */
  const handleRequestBill = useCallback(async () => {
    if (!currentSession?.id) return;
    await dispatch(requestBill(currentSession.id)).unwrap();
  }, [currentSession?.id, dispatch]);

  return {
    session: currentSession,
    isLoading,
    isCreating,
    error,
    isBillRequested,
    initializeSession,
    refreshSession,
    handleRequestBill,
    endSession,
  };
}