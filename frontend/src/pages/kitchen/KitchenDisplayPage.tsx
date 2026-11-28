import React, { useEffect } from "react";
import { useAppDispatch } from "../../store/hooks";
import { fetchKitchenQueue, fetchKitchenStats } from "../../store/slices/kitchenSlice";
import KitchenBoard from "../../components/kitchen/KitchenBoard";
import KitchenFilters from "../../components/kitchen/KitchenFilters";

export default function KitchenDisplayPage() {
  const dispatch = useAppDispatch();

  useEffect(() => {
    dispatch(fetchKitchenQueue());
    dispatch(fetchKitchenStats());
  }, [dispatch]);

  return (
    <div className="flex flex-col h-full min-h-0">
      {/* Filters Strip */}
      <KitchenFilters />

      {/* Kitchen Board (Kanban) — allow board to control its own scroll */}
      <div className="flex-1 min-h-0 overflow-hidden">
        <KitchenBoard />
      </div>
    </div>
  );
}