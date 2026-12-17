import { Box, Layers } from 'lucide-react';

interface HeroModelerFallbackProps {
  message?: string;
  onRetry?: () => void;
}

/**
 * Lightweight architectural SVG maquette poster shown immediately during
 * React.lazy + Suspense hydration (or if WebGL is unavailable). Zero Three.js imports.
 */
export function HeroModelerFallback({ message, onRetry }: HeroModelerFallbackProps) {
  return (
    <div
      aria-label="3D Architectural Venue Maquette Preview"
      className="rounded-[8px] border border-[#DFDCD3] overflow-hidden bg-[#FFFFFF] flex flex-col"
    >
      {/* Top Venue Switcher Skeleton */}
      <div className="px-3.5 py-2.5 border-b border-[#DFDCD3] bg-[#EFECE4] flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <span className="px-2.5 py-1 rounded-[4px] bg-[#1E293B] text-[#FFFFFF] text-xs font-semibold">
            Railway Platform FOB
          </span>
          <span className="px-2.5 py-1 rounded-[4px] text-[#52504A] text-xs font-medium">
            Political Rally Gate
          </span>
          <span className="px-2.5 py-1 rounded-[4px] text-[#52504A] text-xs font-medium">
            Arena Exit
          </span>
        </div>
        <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#52504A]">
          <Box className="w-3.5 h-3.5" />
          <span>3D Isometric</span>
        </div>
      </div>

      {/* Isometric Architectural SVG Poster */}
      <div className="relative h-[320px] sm:h-[380px] w-full bg-[#EFECE4] flex items-center justify-center overflow-hidden">
        <svg
          viewBox="0 0 720 380"
          className="w-full h-full object-cover"
          role="img"
          aria-label="Architectural isometric floorplan poster"
        >
          <defs>
            <pattern id="archGrid" width="24" height="24" patternUnits="userSpaceOnUse">
              <path
                d="M 24 0 L 0 0 0 24"
                fill="none"
                stroke="#DCD7CA"
                strokeWidth="0.75"
              />
            </pattern>
            <radialGradient id="thermalGlow" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#D94E28" stopOpacity="0.45" />
              <stop offset="55%" stopColor="#D9822B" stopOpacity="0.2" />
              <stop offset="100%" stopColor="#D9822B" stopOpacity="0" />
            </radialGradient>
          </defs>
          <rect width="720" height="380" fill="#EAE6DC" />
          <rect width="720" height="380" fill="url(#archGrid)" />

          {/* Isometric Platform Slab */}
          <polygon
            points="100,190 360,82 620,190 360,298"
            fill="#F6F4EE"
            stroke="#C8C3B8"
            strokeWidth="1.5"
          />
          <ellipse cx="355" cy="190" rx="88" ry="44" fill="url(#thermalGlow)" />

          {/* Extruded Structural Pier Blocks */}
          <polygon
            points="210,124 410,42 426,48 226,130"
            fill="#CFC9BD"
            stroke="#8E877B"
            strokeWidth="1"
          />
          <polygon
            points="296,260 496,178 512,184 312,266"
            fill="#CFC9BD"
            stroke="#8E877B"
            strokeWidth="1"
          />
          <polygon
            points="324,154 374,134 388,140 338,160"
            fill="#B7B0A2"
            stroke="#6B6860"
            strokeWidth="1"
          />
          <polygon
            points="344,214 394,194 408,200 358,220"
            fill="#B7B0A2"
            stroke="#6B6860"
            strokeWidth="1"
          />

          {/* Flow Guides */}
          <path
            d="M 165 205 L 348 188 L 545 170"
            stroke="#3B4D61"
            strokeWidth="2"
            strokeDasharray="6 4"
            fill="none"
          />
        </svg>

        <div className="absolute top-3 left-3 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[4px] bg-[#FFFFFF]/90 border border-[#DFDCD3] text-[11px] font-medium text-[#141413]">
          <Layers className="w-3.5 h-3.5 text-[#2E6F5E]" />
          <span>{message ? '3D Preview Unavailable' : 'Initializing 3D Architectural Maquette…'}</span>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="ml-2 underline font-semibold text-[#1E293B]"
            >
              Retry
            </button>
          )}
        </div>
      </div>

      {/* Bottom 3-Stat Bar */}
      <div className="px-4 py-3 border-t border-[#DFDCD3] bg-[#EFECE4] flex flex-wrap items-center justify-between gap-3 text-[11px] font-mono tabular-nums">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <span>
            <span className="font-sans text-[#52504A]">Peak Density:</span>{' '}
            <strong className="text-[#C84B24]">5.4 → 2.6 ppl/m²</strong>
          </span>
          <span>
            <span className="font-sans text-[#52504A]">Safe Capacity:</span>{' '}
            <strong className="text-[#141413]">1,400 ppl</strong>
          </span>
          <span>
            <span className="font-sans text-[#52504A]">Est. Rental Gear:</span>{' '}
            <strong className="text-[#141413]">₹2,600/day</strong>
          </span>
        </div>
      </div>
    </div>
  );
}
