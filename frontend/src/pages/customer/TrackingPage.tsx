import { useEffect } from "react";
import { useNavigate, useParams } from "react-router-dom";
import OrderTracker from "../../components/customer/OrderTracker";
import SessionStatus from "../../components/customer/SessionStatus";
import { useAppSelector } from "../../store/hooks";

export default function TrackingPage() {
  const { tableId } = useParams<{ tableId: string }>();
  const navigate = useNavigate();
  const session = useAppSelector((state) => state.session.currentSession);

  useEffect(() => {
    if (!session && tableId) {
      navigate(`/table/${tableId}`, { replace: true });
    }
  }, [session, tableId, navigate]);

  return (
    <div className="space-y-4">
      {/* Session Info */}
      <SessionStatus compact />

      {/* Order Tracker */}
      <OrderTracker />
    </div>
  );
}