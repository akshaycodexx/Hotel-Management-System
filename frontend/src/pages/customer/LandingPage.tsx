import { useState, useCallback, useEffect, useRef } from "react";
import { useNavigate, useParams } from "react-router-dom";
import CustomerForm from "../../components/customer/CustomerForm";
import { useDiningSession } from "../../hooks/useDiningSession";
import { useNotification } from "../../hooks/useNotification";
import { useAppDispatch } from "../../store/hooks";
import { setCurrentSession } from "../../store/slices/sessionSlice";
import { apiGet } from "../../api/axios";
import { getSessionById, lookupSession } from "../../api/sessionApi";
import ChefLoader from "../../components/ChefLoader";
import Button from "../../components/common/Button";
import { AlertTriangle } from "lucide-react";
import type { TableInfo } from "../../types/session";
import { useRestaurantSettings } from "../../hooks/useRestaurantSettings";
import { STORAGE_KEYS } from "../../utils/constants";
import { getLocalStorage } from "../../utils/helpers";
import { getCurrentBusinessDate } from "../../utils/formatters";

export default function LandingPage() {
  const { tableId } = useParams<{ tableId: string }>();
  const navigate = useNavigate();
  const dispatch = useAppDispatch();
  const { session, initializeSession, endSession, isCreating } = useDiningSession();
  const { notifyError } = useNotification();
  const { restaurantName } = useRestaurantSettings();

  const [tableInfo, setTableInfo] = useState<TableInfo | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isVerifyingSession, setIsVerifyingSession] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const verifiedSessionIdRef = useRef<string | null>(null);

  // Strict QR-scan session validation:
  // - Never auto-jump to /bill for old Closed/Completed sessions; clear them so a fresh scan asks Name & Phone!
  // - Clear stale sessions (wrong table, previous day, cancelled/closed, or missing X-Session-Token).
  // - Only auto-resume if backend confirms the session is still Active/Billed and unpaid.
  useEffect(() => {
    if (!session) {
      setIsVerifyingSession(false);
      return;
    }

    if (verifiedSessionIdRef.current === "SUBMITTING") {
      return;
    }

    const isTerminal =
      session.status === "Closed" ||
      session.status === "Archived" ||
      session.status === "Cancelled" ||
      session.payment_status === "Completed";

    const normalizedTableId = tableId?.toLowerCase();
    const isDifferentTable = Boolean(
      normalizedTableId &&
        session.table_id?.toLowerCase() !== normalizedTableId &&
        session.busy_table_code?.toLowerCase() !== normalizedTableId
    );

    const isDifferentDay = Boolean(
      session.business_date &&
        session.business_date !== getCurrentBusinessDate()
    );

    const hasSessionToken = Boolean(
      getLocalStorage<string | null>(STORAGE_KEYS.CUSTOMER_SESSION_TOKEN, null)
    );

    if (isTerminal || isDifferentTable || isDifferentDay || !hasSessionToken) {
      verifiedSessionIdRef.current = null;
      endSession();
      setIsVerifyingSession(false);
      return;
    }

    // Already verified this exact active session
    if (verifiedSessionIdRef.current === session.id) {
      return;
    }

    let cancelled = false;
    verifiedSessionIdRef.current = session.id;
    setIsVerifyingSession(true);

    getSessionById(session.id)
      .then((fresh) => {
        if (cancelled) return;
        const freshValid =
          fresh &&
          (fresh.status === "Active" || fresh.status === "Billed") &&
          fresh.payment_status !== "Completed";

        if (freshValid && tableId) {
          dispatch(setCurrentSession(fresh));
          navigate(`/table/${tableId}/menu`, { replace: true });
        } else {
          verifiedSessionIdRef.current = null;
          endSession();
          setIsVerifyingSession(false);
        }
      })
      .catch(() => {
        if (cancelled) return;
        verifiedSessionIdRef.current = null;
        endSession();
        setIsVerifyingSession(false);
      });

    return () => {
      cancelled = true;
    };
  }, [session, tableId, navigate, dispatch, endSession]);

  // Load table info on mount
  useEffect(() => {
    if (!tableId) {
      setError("No table ID provided. Please scan the QR code on your table.");
      setIsLoading(false);
      return;
    }

    loadTableInfo();
  }, [tableId]);

  const loadTableInfo = async () => {
    try {
      const response = await apiGet<TableInfo>(`/tables/${tableId}`);
      const table = response.data;

      if (!table) {
        setError("Table not found. Please scan the QR code again.");
        setIsLoading(false);
        return;
      }

      if (table.status === "Inactive" || !table.is_active) {
        setError("This table is currently not accepting orders. Please contact staff.");
        setIsLoading(false);
        return;
      }

      setTableInfo(table);
      setError(null);
    } catch (err: any) {
      if (err.status === 404) {
        setError("Table not found. Please scan the QR code again.");
      } else {
        setError("Unable to connect. Please check your WiFi connection.");
      }
    } finally {
      setIsLoading(false);
    }
  };

  const handleCustomerSubmit = useCallback(
    async (name: string, phone: string) => {
      if (!tableId) return;
      verifiedSessionIdRef.current = "SUBMITTING";
      try {
        localStorage.setItem("rms_last_customer_phone", phone);
        localStorage.setItem("rms_last_customer_name", name);
        await initializeSession(tableInfo?.id || tableId, name, phone);
        navigate(`/table/${tableId}/menu`, { replace: true });
      } catch (err: any) {
        verifiedSessionIdRef.current = null;
        notifyError("Session Error", err.message || "Failed to start session");
      }
    },
    [tableId, tableInfo?.id, initializeSession, navigate, notifyError]
  );

  // Loading state
  if (isLoading || isVerifyingSession) {
    return (
      <div className="flex-1 flex items-center justify-center min-h-[60vh]">
        <ChefLoader variant="inline" />
      </div>
    );
  }

  // Error state
  if (error) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center min-h-[60vh] gap-6">
        <div className="w-20 h-20 rounded-3xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center">
          <AlertTriangle className="w-10 h-10 text-amber-400" />
        </div>
        <div className="text-center max-w-sm">
          <h2 className="text-lg font-bold text-slate-100 mb-2">
            Oops!
          </h2>
          <p className="text-sm text-slate-400 leading-relaxed mb-6">
            {error}
          </p>
          <Button variant="primary" onClick={loadTableInfo}>
            Try Again
          </Button>
        </div>
      </div>
    );
  }

  // Show customer form
  return (
    <CustomerForm
      tableId={tableId!}
      tableName={tableInfo?.table_name}
      restaurantName={tableInfo?.restaurant_name || restaurantName}
      onSubmit={handleCustomerSubmit}
      isLoading={isCreating}
      isReserved={tableInfo?.status === "Reserved"}
      reservationName={tableInfo?.reservation_name || undefined}
      reservationTime={tableInfo?.reservation_time || undefined}
    />
  );
}