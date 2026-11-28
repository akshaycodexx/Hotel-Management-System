import React, { useState, useCallback } from "react";
import { clsx } from "clsx";
import Button from "../common/Button";
import Input from "../common/Input";
import { Star, Send, MessageSquare, ThumbsUp } from "lucide-react";
import { motion } from "framer-motion";

interface FeedbackFormProps {
  sessionId: string;
  onSubmit: (feedback: {
    rating: number;
    comment: string;
    categories: string[];
  }) => void;
  isSubmitting?: boolean;
  isSubmitted?: boolean;
}

const FEEDBACK_CATEGORIES = [
  { id: "food_quality", label: "Food Quality" },
  { id: "service", label: "Staff Service" },
  { id: "ambience", label: "Dining Ambience" },
  { id: "speed", label: "Service Speed" },
  { id: "value", label: "Value for Money" },
  { id: "cleanliness", label: "Hygiene & Cleanliness" },
];

export default function FeedbackForm({
  sessionId,
  onSubmit,
  isSubmitting = false,
  isSubmitted = false,
}: FeedbackFormProps) {
  const [rating, setRating] = useState(0);
  const [hoveredRating, setHoveredRating] = useState(0);
  const [comment, setComment] = useState("");
  const [selectedCategories, setSelectedCategories] = useState<string[]>([]);

  const toggleCategory = (id: string) => {
    setSelectedCategories((prev) =>
      prev.includes(id) ? prev.filter((c) => c !== id) : [...prev, id]
    );
  };

  const handleSubmit = useCallback(
    (e: React.FormEvent) => {
      e.preventDefault();
      if (rating === 0) return;
      onSubmit({
        rating,
        comment: comment.trim(),
        categories: selectedCategories,
      });
    },
    [rating, comment, selectedCategories, onSubmit]
  );

  const getRatingLabel = (r: number) => {
    const labels = ["", "Poor", "Fair", "Good", "Very Good", "Excellent"];
    return labels[r] || "";
  };

  if (isSubmitted) {
    return (
      <motion.div
        initial={{ opacity: 0, scale: 0.9 }}
        animate={{ opacity: 1, scale: 1 }}
        className="flex flex-col items-center justify-center py-12 text-center gap-4"
      >
        <div className="w-16 h-16 rounded-2xl bg-emerald-500/15 border border-emerald-500/25 flex items-center justify-center">
          <ThumbsUp className="w-8 h-8 text-emerald-400" />
        </div>
        <h3 className="text-lg font-bold text-slate-100">
          Thank You!
        </h3>
        <p className="text-sm text-slate-400 max-w-xs">
          Your feedback helps us improve. We appreciate your time!
        </p>
      </motion.div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      {/* Header */}
      <div className="text-center">
        <div className="w-12 h-12 rounded-2xl bg-orange-500/15 border border-orange-500/25 flex items-center justify-center mx-auto mb-3">
          <MessageSquare className="w-6 h-6 text-orange-400" />
        </div>
        <h2 className="text-lg font-bold text-slate-100">
          How was your experience?
        </h2>
        <p className="text-sm text-slate-400 mt-1">
          We'd love to hear your feedback
        </p>
      </div>

      {/* Star Rating */}
      <div className="flex flex-col items-center gap-2">
        <div className="flex items-center gap-1">
          {[1, 2, 3, 4, 5].map((star) => (
            <button
              key={star}
              type="button"
              onClick={() => setRating(star)}
              onMouseEnter={() => setHoveredRating(star)}
              onMouseLeave={() => setHoveredRating(0)}
              className="p-1 transition-transform hover:scale-110 active:scale-95"
            >
              <Star
                className={clsx(
                  "w-8 h-8 transition-colors duration-150",
                  (hoveredRating || rating) >= star
                    ? "fill-amber-400 text-amber-400"
                    : "fill-none text-slate-600"
                )}
              />
            </button>
          ))}
        </div>
        {(hoveredRating > 0 || rating > 0) && (
          <p className="text-sm font-medium text-amber-400">
            {getRatingLabel(hoveredRating || rating)}
          </p>
        )}
      </div>

      {/* Categories */}
      <div>
        <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">
          What stood out?
        </p>
        <div className="flex flex-wrap gap-2">
          {FEEDBACK_CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => toggleCategory(cat.id)}
              className={clsx(
                "px-3 py-1.5 rounded-lg text-xs font-medium border transition-all duration-200",
                selectedCategories.includes(cat.id)
                  ? "bg-orange-500/20 text-orange-400 border-orange-500/40 font-semibold"
                  : "bg-slate-800/60 text-slate-400 border-slate-700/40 hover:border-slate-600/60"
              )}
            >
              {cat.label}
            </button>
          ))}
        </div>
      </div>

      {/* Comment */}
      <div className="space-y-1.5">
        <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
          Additional Comments
        </label>
        <textarea
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          placeholder="Tell us more about your experience..."
          rows={3}
          className="w-full bg-slate-800/60 border border-slate-700/60 rounded-xl px-3.5 py-2.5 text-sm text-slate-100 placeholder-slate-500 outline-none focus:border-orange-500/60 focus:ring-2 focus:ring-orange-500/15 resize-none transition-all"
          maxLength={500}
        />
        <p className="text-[10px] text-slate-600 text-right">
          {comment.length}/500
        </p>
      </div>

      {/* Submit */}
      <Button
        type="submit"
        variant="primary"
        size="lg"
        fullWidth
        disabled={rating === 0}
        isLoading={isSubmitting}
        loadingText="Submitting..."
        leftIcon={<Send className="w-4 h-4" />}
      >
        Submit Feedback
      </Button>
    </form>
  );
}