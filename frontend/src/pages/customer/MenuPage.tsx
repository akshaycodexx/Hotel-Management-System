import React, { useEffect } from "react";
import { useNavigate, useParams } from "react-router-dom";
import MenuBrowser from "../../components/customer/MenuBrowser";
import SessionStatus from "../../components/customer/SessionStatus";
import { useAppSelector } from "../../store/hooks";

export default function MenuPage() {
  const { tableId } = useParams<{ tableId: string }>();
  const navigate = useNavigate();
  const session = useAppSelector((state) => state.session.currentSession);

  // Redirect to landing if no session or session is cancelled/closed
  useEffect(() => {
    if ((!session || session.status === "Cancelled" || session.status === "Closed") && tableId) {
      navigate(`/table/${tableId}`, { replace: true });
    }
  }, [session, tableId, navigate]);

  return (
    <div className="space-y-4">
      {/* Session Banner */}
      <SessionStatus compact />

      {/* Menu */}
      <MenuBrowser />
    </div>
  );
}