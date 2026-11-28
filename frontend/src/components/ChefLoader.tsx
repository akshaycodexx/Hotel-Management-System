import "./ChefLoader.css";

interface ChefLoaderProps {
  variant?: "full" | "inline";
  className?: string;
}

/**
 * ChefLoader – restaurant-themed line-art loading screen (no text).
 *
 * Usage:
 *   <ChefLoader />                  // full-screen overlay (default)
 *   <ChefLoader variant="inline" /> // inside a card / section
 *
 * Example (route/data loading):
 *   if (loading) return <ChefLoader />;
 */
export default function ChefLoader({
  variant = "full",
  className = "",
}: ChefLoaderProps) {
  const mode = variant === "inline" ? "chef-loader--inline" : "chef-loader--full";

  return (
    <div
      className={`chef-loader ${mode} ${className}`.trim()}
      role="status"
      aria-live="polite"
      aria-label="Loading"
    >
      <div className="chef-loader__ring chef-loader__ring--a" />
      <div className="chef-loader__ring chef-loader__ring--b" />

      <svg className="chef-loader__svg" viewBox="0 0 360 340" aria-hidden="true">
        <g className="cl-bob">
          {/* coat */}
          <path className="cl-l" d="M104 296L112 181Q160 165 208 181L216 296" />
          <path className="cl-a" d="M146 172L160 192L174 172" />
          <g className="cl-n cl-thin">
            <circle cx="148" cy="220" r="3" />
            <circle cx="172" cy="220" r="3" />
            <circle cx="148" cy="250" r="3" />
            <circle cx="172" cy="250" r="3" />
          </g>
          {/* left arm (on hip) */}
          <path className="cl-l" d="M112 184C84 214 80 244 120 262L132 246C108 232 112 214 128 196" />
          <circle className="cl-l" cx="126" cy="258" r="8" />
          {/* head */}
          <circle className="cl-l" cx="128" cy="130" r="6" />
          <circle className="cl-l" cx="192" cy="130" r="6" />
          <circle className="cl-l" cx="160" cy="127" r="32" />
          <circle className="cl-eye" cx="149" cy="127" r="2.8" />
          <circle className="cl-eye" cx="171" cy="127" r="2.8" />
          <path className="cl-n" d="M146 139c6-5 12-3 14 0c2-3 8-5 14 0" />
          <path className="cl-n" d="M152 148q8 6 16 0" />
          {/* chef hat */}
          <circle className="cl-l" cx="136" cy="80" r="20" />
          <circle className="cl-l" cx="184" cy="80" r="20" />
          <circle className="cl-l" cx="160" cy="68" r="24" />
          <rect className="cl-l" x="130" y="88" width="60" height="20" rx="5" />
          {/* right arm */}
          <path className="cl-l" d="M200 184L240 208L230 226L194 204Z" />
        </g>

        {/* frying pan */}
        <g className="cl-pan">
          <rect className="cl-l" x="200" y="213" width="48" height="8" rx="4" />
          <path className="cl-l cl-accent-stroke" d="M250 210h70l-6 15h-58z" />
          <circle className="cl-l" cx="246" cy="217" r="9" />
        </g>

        {/* tossed food */}
        <circle className="cl-food cl-a" cx="276" cy="203" r="6" style={{ animationDelay: "0s" }} />
        <circle className="cl-food cl-n" cx="293" cy="205" r="5" style={{ animationDelay: ".08s" }} />
        <circle className="cl-food cl-a" cx="309" cy="203" r="5.5" style={{ animationDelay: ".16s" }} />

        {/* counter */}
        <path className="cl-a" d="M40 296H320" />
        <path className="cl-n cl-dash" d="M80 310H280" />
      </svg>
    </div>
  );
}
