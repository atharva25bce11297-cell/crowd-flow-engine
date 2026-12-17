import { useEffect, useRef, useState } from 'react';
import { BrandLogo } from './BrandLogo';

interface LaunchAnimationProps {
  onComplete: () => void;
}

/**
 * Fast, non-flashing kinetic vector flow sequence before CROWD FLOW ENGINE opens.
 * Inspired by continuous multi-lane laminar conduit diagrams in Black, White, Blue, and Green.
 */
export function LaunchAnimation({ onComplete }: LaunchAnimationProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  const [progress, setProgress] = useState(0);
  const [phaseLabel, setPhaseLabel] = useState('INITIALIZING SPATIAL GRID');
  const [exiting, setExiting] = useState(false);

  useEffect(() => {
    const start = performance.now();
    const duration = 1350; // Fast ~1.35s smooth startup load

    let raf = 0;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d') ?? null;

    const resize = () => {
      if (!canvas) return;
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    };
    resize();
    window.addEventListener('resize', resize);

    const lanes = [
      { offsetY: -62, amp: -44, color: '#E08E26' },
      { offsetY: -22, amp: -16, color: '#F0ECE3' },
      { offsetY: 22, amp: 16, color: '#F0ECE3' },
      { offsetY: 62, amp: 44, color: '#4E9A86' },
    ];

    const streamBeads = Array.from({ length: 44 }, (_, i) => ({
      offset: (i / 44) % 1,
      laneIdx: i % lanes.length,
      speed: 0.72 + (i % 5) * 0.07,
    }));

    const cubicY = (u: number, y0: number, y1: number, y2: number, y3: number) => {
      const m = 1 - u;
      return m * m * m * y0 + 3 * m * m * u * y1 + 3 * m * u * u * y2 + u * u * u * y3;
    };

    const frame = (now: number) => {
      const elapsed = Math.max(0, now - start);
      const t = Math.min(1, elapsed / duration);
      const eased = 1 - Math.pow(1 - t, 2.2);
      setProgress(Math.round(eased * 100));

      if (t < 0.35) {
        setPhaseLabel('INITIALIZING SPATIAL GRID');
      } else if (t < 0.72) {
        setPhaseLabel('COMPUTING FLOW VECTORS');
      } else {
        setPhaseLabel('CROWD FLOW ENGINE READY');
      }

      if (ctx && canvas) {
        const W = canvas.width;
        const H = canvas.height;
        const cx = W / 2;
        const cy = H * 0.34;

        ctx.fillStyle = '#161512';
        ctx.fillRect(0, 0, W, H);

        // Warm architectural grid background
        ctx.strokeStyle = '#24211D';
        ctx.lineWidth = 1;
        const step = 40;
        for (let x = (cx % step) - step; x < W; x += step) {
          ctx.beginPath();
          ctx.moveTo(x + 0.5, 0);
          ctx.lineTo(x + 0.5, H);
          ctx.stroke();
        }
        for (let y = (cy % step) - step; y < H; y += step) {
          ctx.beginPath();
          ctx.moveTo(0, y + 0.5);
          ctx.lineTo(W, y + 0.5);
          ctx.stroke();
        }

        const trackW = Math.min(760, W * 0.88);
        const xStart = cx - trackW / 2;
        const drawEnd = xStart + trackW * Math.min(1, t * 1.45);

        // Smooth continuous laminar spline tracks guiding around the central logo emblem
        for (const lane of lanes) {
          const yStart = cy + lane.offsetY * 0.35;
          const ctrlY1 = cy + lane.offsetY + lane.amp * 0.9;
          const ctrlY2 = cy + lane.offsetY + lane.amp * 0.9;

          ctx.strokeStyle = lane.color === '#F0ECE3' ? 'rgba(240,236,227,0.16)' : `${lane.color}44`;
          ctx.lineWidth = 2;
          ctx.beginPath();
          const steps = 48;
          for (let s = 0; s <= steps; s++) {
            const u = s / steps;
            const px = xStart + (drawEnd - xStart) * u;
            const uu = (px - xStart) / trackW;
            const py = cubicY(uu, yStart, ctrlY1, ctrlY2, yStart);
            if (s === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.stroke();
        }

        // Smooth steady flowing tracer beads along each streamline (zero hard flashes)
        for (const b of streamBeads) {
          const lane = lanes[b.laneIdx];
          const u = (b.offset + elapsed * 0.00075 * b.speed) % 1;
          const px = xStart + u * trackW;
          if (px > drawEnd) continue;

          const yStart = cy + lane.offsetY * 0.35;
          const ctrlY = cy + lane.offsetY + lane.amp * 0.9;
          const py = cubicY(u, yStart, ctrlY, ctrlY, yStart);

          const fadeEdge = Math.sin(u * Math.PI);
          ctx.globalAlpha = 0.25 + 0.7 * fadeEdge;
          ctx.fillStyle = lane.color;
          ctx.beginPath();
          ctx.arc(px, py, 2.6, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      }

      if (t < 1) {
        raf = requestAnimationFrame(frame);
      } else {
        setExiting(true);
        setTimeout(() => onCompleteRef.current(), 180);
      }
    };

    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
    };
  }, []);

  return (
    <div
      className={`fixed inset-0 z-50 bg-[#161512] text-[#F0ECE3] flex flex-col items-center justify-center transition-opacity duration-200 ${
        exiting ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      <canvas ref={canvasRef} className="absolute inset-0 w-full h-full" />

      {/* Centered Logo & Loading Bar */}
      <div className="relative z-10 flex flex-col items-center gap-6 px-6 text-center">
        <div className="flex flex-col items-center gap-3">
          <div className="p-3 rounded-lg bg-[#1C1A17] border border-[#33302A]">
            <BrandLogo size={68} animated />
          </div>
          <div className="space-y-1">
            <h1 className="text-2xl sm:text-3xl font-semibold tracking-[0.22em] text-[#F0ECE3] uppercase">
              CROWD FLOW ENGINE
            </h1>
            <div className="text-[11px] font-mono tracking-[0.18em] text-[#4E9A86] uppercase">
              SPATIAL DIGITAL TWIN PLATFORM
            </div>
          </div>
        </div>

        {/* Sleek Steady Progress Bar */}
        <div className="w-72 sm:w-80 space-y-2">
          <div className="h-1.5 w-full rounded-full bg-[#0F0E0C] overflow-hidden border border-[#33302A]">
            <div
              className="h-full bg-[#4E9A86] transition-all duration-75"
              style={{ width: `${progress}%` }}
            />
          </div>
          <div className="flex items-center justify-between text-[10px] font-mono text-[#9A9488] tracking-wider tabular-nums">
            <span>{phaseLabel}</span>
            <span className="text-[#F0ECE3] font-semibold">{progress}%</span>
          </div>
        </div>

        <button
          onClick={() => {
            setExiting(true);
            setTimeout(onComplete, 120);
          }}
          className="px-4 py-1.5 rounded-md border border-[#33302A] bg-[#1C1A17] hover:bg-[#27241E] text-xs font-mono text-[#9A9488] hover:text-[#F0ECE3] transition"
        >
          Skip Intro →
        </button>
      </div>
    </div>
  );
}
