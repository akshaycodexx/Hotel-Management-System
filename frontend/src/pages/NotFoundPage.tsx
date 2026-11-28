import React from "react";
import { useNavigate, useLocation } from "react-router-dom";
import Button from "../components/common/Button";
import { Home, ArrowLeft, Search, ChefHat } from "lucide-react";
import { ROUTES } from "../utils/constants";

export default function NotFoundPage() {
  const navigate = useNavigate();
  const location = useLocation();

  const isCustomerRoute = location.pathname.includes("/table/");
  const isAdminRoute =
    location.pathname.includes("/admin/") ||
    location.pathname.includes("/accountant/") ||
    location.pathname.includes("/kitchen/");

  const handleGoHome = () => {
    if (isAdminRoute) {
      navigate(ROUTES.ADMIN_DASHBOARD);
    } else {
      navigate("/");
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-950 via-slate-900 to-slate-950 flex items-center justify-center p-4">
      <div className="text-center max-w-md">
        {/* 404 Visual */}
        <div className="relative mb-8">
          <div className="text-[120px] font-black text-slate-800/50 leading-none select-none">
            404
          </div>
          <div className="absolute inset-0 flex items-center justify-center">
            <div className="w-20 h-20 rounded-3xl bg-orange-500/10 border border-orange-500/20 flex items-center justify-center">
              <ChefHat className="w-10 h-10 text-orange-400" />
            </div>
          </div>
        </div>

        {/* Text */}
        <h1 className="text-2xl font-bold text-slate-100 mb-3">
          Page Not Found
        </h1>
        <p className="text-sm text-slate-400 leading-relaxed mb-2">
          The page you're looking for doesn't exist or has been moved.
        </p>
        <p className="text-xs text-slate-600 mb-8">
          Requested path:{" "}
          <code className="px-2 py-0.5 rounded bg-slate-800 text-slate-400 font-mono">
            {location.pathname}
          </code>
        </p>

        {/* Actions */}
        <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
          <Button
            variant="primary"
            size="md"
            onClick={handleGoHome}
            leftIcon={<Home className="w-4 h-4" />}
          >
            {isAdminRoute ? "Go to Dashboard" : "Go Home"}
          </Button>
          <Button
            variant="ghost"
            size="md"
            onClick={() => navigate(-1)}
            leftIcon={<ArrowLeft className="w-4 h-4" />}
          >
            Go Back
          </Button>
        </div>

        {/* Help */}
        <div className="mt-10 p-4 rounded-2xl bg-slate-800/30 border border-slate-700/30">
          <p className="text-xs text-slate-500 mb-3 font-medium">
            Looking for something?
          </p>
          <div className="grid grid-cols-2 gap-2 text-xs">
            <HelpLink
              label="Customer Order"
              description="Scan QR code"
              onClick={() => navigate("/")}
            />
            <HelpLink
              label="Admin Dashboard"
              description="System overview"
              onClick={() => navigate(ROUTES.ADMIN_DASHBOARD)}
            />
            <HelpLink
              label="Kitchen Display"
              description="Order queue"
              onClick={() => navigate(ROUTES.KITCHEN_DISPLAY)}
            />
            <HelpLink
              label="Billing Desk"
              description="Review orders & billing"
              onClick={() => navigate(ROUTES.ACCOUNTANT_REVIEW)}
            />
          </div>
        </div>
      </div>
    </div>
  );
}

function HelpLink({
  label,
  description,
  onClick,
}: {
  label: string;
  description: string;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className="text-left p-2.5 rounded-xl bg-slate-800/40 border border-slate-700/30 hover:border-orange-500/30 hover:bg-orange-500/5 transition-all"
    >
      <p className="text-slate-300 font-medium">{label}</p>
      <p className="text-[10px] text-slate-600">{description}</p>
    </button>
  );
}