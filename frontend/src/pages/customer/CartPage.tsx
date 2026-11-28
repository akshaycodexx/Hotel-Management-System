import { useCallback } from "react";
import { useNavigate, useParams } from "react-router-dom";
import CartPanel from "../../components/customer/CartPanel";
import { useAppDispatch, useAppSelector } from "../../store/hooks";
import { useDiningSession } from "../../hooks/useDiningSession";
import {
  clearCart,
  setSubmitting,
  setCartError,
} from "../../store/slices/cartSlice";
import { apiPost } from "../../api/axios";
import { validateSession } from "../../api/sessionApi";
import { useNotification } from "../../hooks/useNotification";
import {
  toLockRoundItems,
  type LockRoundPayload,
  type OrderRound,
} from "../../types/round";

// ─── Endpoint constant (single source of truth) ──────────────────────────────
// Backend route: $r->post('/rounds/lock', [RoundController::class, 'create']);
const LOCK_ROUND_ENDPOINT = "/rounds/lock";

async function submitLockRound(payload: LockRoundPayload): Promise<OrderRound> {
  const response = await apiPost<OrderRound>(LOCK_ROUND_ENDPOINT, payload);
  return response.data;
}

// ─── Helper: is this error genuinely about the session? ──────────────────────
// function isSessionError(err: { message?: string; status?: number }): boolean {
//   const msg = (err.message || "").toLowerCase();
//   return (
//     err.status === 401 ||
//     msg.includes("session not found") ||
//     msg.includes("session expired") ||
//     msg.includes("not in an active state") ||
//     msg.includes("session_expired")
//   );
// }
function isSessionError(err: { message?: string; status?: number; code?: string }): boolean {
  if (err.status === 401 || err.status === 404) return true;
  if (
    err.code === "SESSION_EXPIRED" ||
    err.code === "SESSION_NOT_FOUND" ||
    err.code === "SESSION_CLOSED"
  ) {
    return true;
  }
  const msg = (err.message || "").toLowerCase();
  return (
    msg.includes("session not found") ||
    msg.includes("session expired") ||
    msg.includes("session has ended") ||
    msg.includes("session is closed") ||
    msg.includes("not in an active state")
  );
}


export default function CartPage() {
  const { tableId } = useParams<{ tableId: string }>();
  const navigate = useNavigate();
  const dispatch = useAppDispatch();

  const session = useAppSelector((s) => s.session.currentSession);
  const cartItems = useAppSelector((s) => s.cart.items);
  const specialInstructions = useAppSelector((s) => s.cart.specialInstructions);
  const isSubmitting = useAppSelector((s) => s.cart.isSubmitting);

  const { endSession } = useDiningSession();
  const { notifySuccess, notifyError } = useNotification();

  const redirectToLanding = useCallback(
    (title: string, message: string) => {
      notifyError(title, message);
      endSession();
      if (tableId) navigate(`/table/${tableId}`, { replace: true });
    },
    [notifyError, navigate, tableId, endSession]
  );

  const handleSubmitRound = useCallback(async () => {
    if (!session?.id) {
      redirectToLanding(
        "No Active Session",
        "Please re-enter your details to continue ordering."
      );
      return;
    }
    if (cartItems.length === 0) return;

    dispatch(setSubmitting(true));

    try {
      // ── STEP 1: Validate session ─────────────────────────────────────
      try {
        await validateSession(session.id);
      } catch (validationErr) {
        const e = validationErr as { message?: string; status?: number };
        if (isSessionError(e)) {
          dispatch(setSubmitting(false));
          redirectToLanding(
            "Session Expired",
            `${e.message || "Session invalid"}. Please re-enter your details.`
          );
          return;
        }
        throw validationErr;
      }

      // ── STEP 2: Build payload ─────────────────────────────────────────
      const payload: LockRoundPayload = {
        session_id: session.id,
        items: toLockRoundItems(cartItems),
        special_instructions: specialInstructions || undefined,
      };

      // ── STEP 3: Submit ────────────────────────────────────────────────
      await submitLockRound(payload);

      dispatch(clearCart());
      notifySuccess(
        "Order Submitted",
        "Your order round has been sent for approval"
      );
      navigate(`/table/${tableId}/tracking`);
    } catch (err: unknown) {
      const e = err as {
        message?: string;
        status?: number;
        code?: string;
        errors?: Record<string, string[] | Record<string, string[]>>;
      };

      // Extract clear message from validation errors if provided
      let errorMsg = e.message || "Could not place your order";
      if (e.errors && typeof e.errors === "object") {
        const errorDetails = Object.values(e.errors)
          .flatMap((errVal) =>
            typeof errVal === "object" && errVal !== null
              ? Object.values(errVal).flat()
              : [String(errVal)]
          )
          .filter(Boolean);
        if (errorDetails.length > 0) {
          errorMsg = errorDetails.join(", ");
        }
      }

      if (isSessionError(e)) {
        redirectToLanding(
          "Session Issue",
          "Your session is no longer active. Please re-enter your details."
        );
        return;
      }

      if (e.status === 404) {
        const wrongUrlMsg =
          `Order endpoint not found (${LOCK_ROUND_ENDPOINT}). ` +
          `Check the backend route for placing an order.`;
        dispatch(setCartError(wrongUrlMsg));
        notifyError("Route Not Found", wrongUrlMsg);
        return;
      }

      dispatch(setCartError(errorMsg));
      notifyError("Order Failed", errorMsg);
    } finally {
      dispatch(setSubmitting(false));
    }
  }, [
    session?.id,
    cartItems,
    specialInstructions,
    dispatch,
    navigate,
    tableId,
    notifySuccess,
    notifyError,
    redirectToLanding,
  ]);

  const handleBackToMenu = useCallback(() => {
    if (tableId) navigate(`/table/${tableId}/menu`);
  }, [navigate, tableId]);

  return (
    <CartPanel
      onSubmitRound={handleSubmitRound}
      onBackToMenu={handleBackToMenu}
      isSubmitting={isSubmitting}
    />
  );
}