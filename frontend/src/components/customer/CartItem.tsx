import React, { useState } from "react";
import { clsx } from "clsx";
import { Minus, Plus, Trash2, MessageSquare, UtensilsCrossed } from "lucide-react";
import type { CartItem as CartItemType } from "../../types/round";
import { formatCurrency } from "../../utils/formatters";

interface CartItemProps {
  item: CartItemType;
  onIncrease: () => void;
  onDecrease: () => void;
  onDelete: () => void;
  onNotesChange: (notes: string) => void;
}

export default function CartItem({
  item,
  onIncrease,
  onDecrease,
  onDelete,
  onNotesChange,
}: CartItemProps) {
  const [showNotes, setShowNotes] = useState(false);

  const MAX_ITEM_QTY = 50;
  const isMaxReached = item.quantity >= MAX_ITEM_QTY;

  return (
    <div className="bg-slate-800/40 border border-slate-700/30 rounded-xl p-3 animate-fade-in">
      <div className="flex items-start gap-3">
        {/* Image Thumbnail */}
        {item.image_url ? (
          <div className="w-12 h-12 rounded-lg overflow-hidden shrink-0 bg-slate-700/40">
            <img
              src={item.image_url}
              alt={item.item_name}
              className="w-full h-full object-cover"
            />
          </div>
        ) : (
          <div className="w-12 h-12 rounded-lg bg-slate-700/40 flex items-center justify-center shrink-0">
            <UtensilsCrossed className="w-5 h-5 text-slate-500" />
          </div>
        )}

        {/* Details */}
        <div className="flex-1 min-w-0">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                {item.is_vegetarian !== undefined && (
                  <span
                    className={clsx(
                      "w-3 h-3 rounded-sm border shrink-0 flex items-center justify-center",
                      item.is_vegetarian
                        ? "border-green-500"
                        : "border-red-500"
                    )}
                  >
                    <span
                      className={clsx(
                        "w-1.5 h-1.5 rounded-full",
                        item.is_vegetarian ? "bg-green-500" : "bg-red-500"
                      )}
                    />
                  </span>
                )}
                <h4 className="text-sm font-semibold text-slate-100 truncate">
                  {item.item_name}
                </h4>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                {formatCurrency(item.unit_price)} each
              </p>
            </div>

            {/* Delete */}
            <button
              onClick={onDelete}
              className="p-1 rounded-lg hover:bg-red-500/10 text-slate-600 hover:text-red-400 transition-colors shrink-0"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Quantity + Total Row */}
          <div className="flex items-center justify-between mt-2">
            {/* Quantity Controls */}
            <div className="flex items-center gap-0 rounded-lg border border-slate-600/40 bg-slate-700/40 overflow-hidden">
              <button
                onClick={onDecrease}
                className="p-1.5 hover:bg-slate-600/60 text-slate-400 hover:text-slate-200 transition-colors"
              >
                <Minus className="w-3 h-3" />
              </button>
              <span className="w-7 text-center text-xs font-bold text-slate-200">
                {item.quantity}
              </span>
              <button
                onClick={isMaxReached ? undefined : onIncrease}
                disabled={isMaxReached}
                title={isMaxReached ? `Maximum quantity (${MAX_ITEM_QTY}) reached` : "Add one more"}
                className={clsx(
                  "p-1.5 transition-colors",
                  isMaxReached
                    ? "opacity-30 cursor-not-allowed text-slate-500"
                    : "hover:bg-slate-600/60 text-slate-400 hover:text-slate-200"
                )}
              >
                <Plus className="w-3 h-3" />
              </button>
            </div>

            {/* Line Total */}
            <span className="text-sm font-bold text-orange-400">
              {formatCurrency(item.line_total)}
            </span>
          </div>

          {isMaxReached && (
            <p className="text-[10px] text-amber-400 font-medium mt-1">
              Maximum quantity reached ({MAX_ITEM_QTY})
            </p>
          )}

          {/* Notes Toggle */}
          <button
            onClick={() => setShowNotes(!showNotes)}
            className={clsx(
              "flex items-center gap-1 mt-2 text-[10px] transition-colors",
              item.item_notes
                ? "text-orange-400"
                : "text-slate-500 hover:text-slate-400"
            )}
          >
            <MessageSquare className="w-3 h-3" />
            {item.item_notes ? "Edit note" : "Add note"}
          </button>

          {/* Notes Input */}
          {showNotes && (
            <input
              type="text"
              value={item.item_notes || ""}
              onChange={(e) => onNotesChange(e.target.value)}
              placeholder="e.g., No onions, extra spicy..."
              className="mt-2 w-full h-7 px-2.5 text-xs bg-slate-700/50 border border-slate-600/40 rounded-lg text-slate-200 placeholder-slate-500 outline-none focus:border-orange-500/50"
              maxLength={200}
            />
          )}
        </div>
      </div>
    </div>
  );
}