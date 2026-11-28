import { useEffect, useCallback, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import BillView from "../../components/customer/BillView";
import RoundHistory from "../../components/customer/RoundHistory";
import FeedbackForm from "../../components/customer/FeedbackForm";
import SessionStatus from "../../components/customer/SessionStatus";
import Tabs from "../../components/common/Tabs";
import { useAppSelector } from "../../store/hooks";
import { useDiningSession } from "../../hooks/useDiningSession";
import { useNotification } from "../../hooks/useNotification";

type BillTab = "bill" | "history" | "feedback";

export default function BillPage() {
  const { tableId } = useParams<{ tableId: string }>();
  const navigate = useNavigate();
  const session = useAppSelector((state) => state.session.currentSession);
  const { handleRequestBill } = useDiningSession();
  const { notifySuccess, notifyError } = useNotification();
  const [activeTab, setActiveTab] = useState<BillTab>("bill");
  const [isRequesting, setIsRequesting] = useState(false);
  const [feedbackSubmitted, setFeedbackSubmitted] = useState(false);

  useEffect(() => {
    if (!session && tableId) {
      navigate(`/table/${tableId}`, { replace: true });
    }
  }, [session, tableId, navigate]);

  const onRequestBill = useCallback(async () => {
    setIsRequesting(true);
    try {
      await handleRequestBill();
      notifySuccess("Bill Requested", "Your bill is being prepared");
    } catch (err: unknown) {
      const e = err as { message?: string };
      notifyError("Request Failed", e.message || "Could not request bill");
    } finally {
      setIsRequesting(false);
    }
  }, [handleRequestBill, notifySuccess, notifyError]);

  const handleFeedbackSubmit = useCallback(
    (feedback: { rating: number; comment: string; categories: string[] }) => {
      // TODO: send feedback to API
      console.log("Feedback submitted:", feedback);
      setFeedbackSubmitted(true);
      notifySuccess("Thank You!", "Your feedback has been received");
    },
    [notifySuccess]
  );

  const isPaid = session?.payment_status === "Completed";

  return (
    <div className="space-y-4">
      <SessionStatus compact />

      {/* Tabs */}
      <Tabs
        tabs={[
          { id: "bill", label: "Bill" },
          { id: "history", label: "Orders" },
          ...(isPaid
            ? [{ id: "feedback" as const, label: "Feedback" }]
            : []),
        ]}
        activeTab={activeTab}
        onChange={(id) => setActiveTab(id as BillTab)}
        variant="pills"
        size="sm"
        fullWidth
      />

      {activeTab === "bill" && (
        <BillView
          key={activeTab}
          onRequestBill={onRequestBill}
          isRequestingBill={isRequesting}
        />
      )}

      {activeTab === "history" && <RoundHistory />}

      {activeTab === "feedback" && session && (
        <FeedbackForm
          sessionId={session.id}
          onSubmit={handleFeedbackSubmit}
          isSubmitted={feedbackSubmitted}
        />
      )}
    </div>
  );
}