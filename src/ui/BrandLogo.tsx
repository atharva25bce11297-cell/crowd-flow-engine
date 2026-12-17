interface BrandLogoProps {
  size?: number;
  animated?: boolean;
  className?: string;
}

/**
 * Custom kinetic vector monogram for CROWD FLOW ENGINE.
 * Uses the unified safety instrument palette (#0B0D11, #11141B, #F3F4F6, #22D3EE, #10B981).
 */
export function BrandLogo({ size = 44, animated = false, className = '' }: BrandLogoProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-label="CROWD FLOW ENGINE Logo"
    >
      <defs>
        <linearGradient id="cfeBlueStream" x1="6" y1="18" x2="58" y2="18" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#E08E26" />
          <stop offset="100%" stopColor="#E8431A" />
        </linearGradient>
        <linearGradient id="cfeGreenStream" x1="6" y1="46" x2="58" y2="46" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#2B7A66" />
          <stop offset="100%" stopColor="#4E9A86" />
        </linearGradient>
        <linearGradient id="cfeFrameGrad" x1="8" y1="6" x2="56" y2="58" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#4A453D" />
          <stop offset="50%" stopColor="#9A9488" stopOpacity="0.6" />
          <stop offset="100%" stopColor="#4A453D" />
        </linearGradient>
      </defs>

      {/* Architectural Hexagonal Crest Backdrop */}
      <path
        d="M32 3L57 17.5V46.5L32 61L7 46.5V17.5L32 3Z"
        fill="#1C1A17"
        stroke="url(#cfeFrameGrad)"
        strokeWidth="2"
        strokeLinejoin="round"
      />

      {/* Subtle Internal Geometric Track Grid */}
      <path
        d="M12 32H52"
        stroke="#33302A"
        strokeWidth="1"
        strokeLinecap="round"
      />

      {/* Upper Industrial Amber Stream */}
      <path
        d="M11 32C19 32 22 17 32 17C42 17 45 25 53 25"
        stroke="url(#cfeBlueStream)"
        strokeWidth="3.2"
        strokeLinecap="round"
        className={animated ? 'cfe-stream-blue' : undefined}
      />

      {/* Lower Mineral Verdigris Adaptive Re-Route Stream */}
      <path
        d="M11 32C19 32 22 47 32 47C42 47 45 39 53 39"
        stroke="url(#cfeGreenStream)"
        strokeWidth="3.2"
        strokeLinecap="round"
        className={animated ? 'cfe-stream-green' : undefined}
      />

      {/* Central Warm Alabaster Vector */}
      <path
        d="M11 32H24M40 32H53"
        stroke="#F0ECE3"
        strokeWidth="3.2"
        strokeLinecap="round"
        className={animated ? 'cfe-stream-core' : undefined}
      />

      {/* Central Routing Splitter Diamond & Anchor Nodes */}
      <path
        d="M32 24.5L39.5 32L32 39.5L24.5 32L32 24.5Z"
        fill="#161512"
        stroke="#F0ECE3"
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
      <circle cx="32" cy="32" r="2.6" fill="#4E9A86" />
      <circle cx="11.5" cy="32" r="2.4" fill="#E08E26" />
      <circle cx="52.5" cy="25" r="2.3" fill="#E08E26" />
      <circle cx="52.5" cy="39" r="2.3" fill="#4E9A86" />
      <circle cx="52.5" cy="32" r="2.3" fill="#F0ECE3" />
    </svg>
  );
}
