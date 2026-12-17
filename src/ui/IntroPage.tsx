import { ArrowRight, Layers, ShieldCheck, Sparkles, Zap } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useSimStore } from '../store/useSimStore';
import { BrandLogo } from './BrandLogo';

/**
 * Full-screen ambient animated crowd-stream background behind the welcome hero.
 */
function AmbientBackgroundStreams() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const resize = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    };
    resize();
    window.addEventListener('resize', resize);

    const nodes = Array.from({ length: 65 }, (_, i) => ({
      x: Math.random() * window.innerWidth,
      y: Math.random() * window.innerHeight,
      vx: 0.45 + Math.random() * 0.9,
      vy: (Math.random() - 0.5) * 0.35,
      green: i % 2 === 0,
      r: 1.8 + Math.random() * 2.2,
    }));

    let raf = 0;
    const tick = () => {
      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);

      // Subtle glowing flow lines
      for (let i = 0; i < nodes.length; i++) {
        const n = nodes[i];
        n.x += n.vx;
        n.y += n.vy;
        if (n.x > w + 20) n.x = -20;
        if (n.y < 0) n.y = h;
        if (n.y > h) n.y = 0;

        for (let j = i + 1; j < nodes.length; j++) {
          const m = nodes[j];
          const d = Math.hypot(n.x - m.x, n.y - m.y);
          if (d < 130) {
            ctx.strokeStyle = n.green
              ? `rgba(34, 197, 94, ${(1 - d / 130) * 0.16})`
              : `rgba(56, 189, 248, ${(1 - d / 130) * 0.16})`;
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(n.x, n.y);
            ctx.lineTo(m.x, m.y);
            ctx.stroke();
          }
        }

        ctx.fillStyle = n.green ? 'rgba(34, 197, 94, 0.55)' : 'rgba(56, 189, 248, 0.55)';
        ctx.beginPath();
        ctx.arc(n.x, n.y, n.r, 0, Math.PI * 2);
        ctx.fill();
      }

      raf = requestAnimationFrame(tick);
    };

    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      className="pointer-events-none fixed inset-0 w-full h-full opacity-80 z-0"
    />
  );
}

/**
 * Animated interactive preview showing crush build-up vs adaptive green/blue splitting.
 */
function HeroFlowAnimation({ optimized }: { optimized: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const optRef = useRef(optimized);
  optRef.current = optimized;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const W = 560;
    const H = 300;
    canvas.width = W;
    canvas.height = H;

    interface Particle {
      x: number;
      y: number;
      lane: 0 | 1 | 2;
      speed: number;
    }

    const particles: Particle[] = Array.from({ length: 150 }, (_, i) => ({
      x: (i / 150) * W,
      y: H * 0.5 + (Math.random() - 0.5) * 140,
      lane: (i % 3) as 0 | 1 | 2,
      speed: 1.3 + Math.random() * 0.9,
    }));

    let rafId = 0;

    const render = () => {
      const isOpt = optRef.current;

      ctx.fillStyle = '#04070D';
      ctx.fillRect(0, 0, W, H);

      ctx.strokeStyle = 'rgba(37, 99, 235, 0.14)';
      ctx.lineWidth = 1;
      for (let gx = 0; gx <= W; gx += 28) {
        ctx.beginPath();
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, H);
        ctx.stroke();
      }
      for (let gy = 0; gy <= H; gy += 28) {
        ctx.beginPath();
        ctx.moveTo(0, gy);
        ctx.lineTo(W, gy);
        ctx.stroke();
      }

      ctx.fillStyle = '#0F172A';
      ctx.strokeStyle = '#38BDF8';
      ctx.lineWidth = 1.5;

      const drawWall = (x: number, y: number, w: number, h: number) => {
        ctx.fillRect(x, y, w, h);
        ctx.strokeRect(x, y, w, h);
      };

      drawWall(175, 62, 210, 22);
      drawWall(175, H - 84, 210, 22);
      drawWall(240, 84, 80, 44);
      drawWall(240, H - 128, 80, 44);

      if (isOpt) {
        ctx.strokeStyle = '#22C55E';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(132, H / 2);
        ctx.lineTo(156, H / 2 - 18);
        ctx.moveTo(132, H / 2);
        ctx.lineTo(156, H / 2 + 18);
        ctx.stroke();

        ctx.setLineDash([6, 6]);
        ctx.strokeStyle = 'rgba(34, 197, 94, 0.45)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(75, H / 2);
        ctx.quadraticCurveTo(150, 32, 280, 32);
        ctx.quadraticCurveTo(410, 32, 485, H / 2);
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(75, H / 2);
        ctx.quadraticCurveTo(150, H - 32, 280, H - 32);
        ctx.quadraticCurveTo(410, H - 32, 485, H / 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      for (const p of particles) {
        let targetY = H / 2;
        if (isOpt) {
          if (p.lane === 1 && p.x > 85 && p.x < 465) targetY = 32;
          else if (p.lane === 2 && p.x > 85 && p.x < 465) targetY = H - 32;
          else targetY = H / 2;
        } else {
          targetY = H / 2 + Math.sin(p.x * 0.03 + p.lane) * 10;
        }

        const inJamZone = !isOpt && p.x > 195 && p.x < 275;
        const stepX = inJamZone ? p.speed * 0.35 : p.speed * (isOpt ? 1.5 : 1.15);
        p.x += stepX;
        p.y += (targetY - p.y) * 0.08 + (inJamZone ? (Math.random() - 0.5) * 2.4 : 0);

        if (p.x > W + 10) {
          p.x = -10;
          p.y = H * 0.5 + (Math.random() - 0.5) * 120;
        }

        if (inJamZone) {
          ctx.fillStyle = '#FFFFFF';
          ctx.shadowColor = '#FFFFFF';
          ctx.shadowBlur = 10;
        } else if (isOpt) {
          ctx.fillStyle = '#22C55E';
          ctx.shadowColor = '#22C55E';
          ctx.shadowBlur = 6;
        } else {
          ctx.fillStyle = '#38BDF8';
          ctx.shadowColor = '#38BDF8';
          ctx.shadowBlur = 6;
        }

        ctx.beginPath();
        ctx.arc(p.x, p.y, inJamZone ? 4.2 : 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.shadowBlur = 0;

      ctx.fillStyle = isOpt ? 'rgba(16, 185, 129, 0.22)' : 'rgba(37, 99, 235, 0.25)';
      ctx.strokeStyle = isOpt ? '#22C55E' : '#FFFFFF';
      ctx.lineWidth = 1;
      ctx.fillRect(14, 14, 224, 28);
      ctx.strokeRect(14, 14, 224, 28);

      ctx.fillStyle = '#FFFFFF';
      ctx.font = 'bold 11px monospace';
      ctx.fillText(
        isOpt ? 'ADAPTIVE RE-ROUTING: 2.3 ppl/m²' : 'BASELINE CRUSH: 7.4 ppl/m²',
        24,
        32
      );

      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, []);

  return (
    <canvas
      ref={canvasRef}
      className="w-full h-auto rounded-2xl border border-blue-500/40 shadow-2xl shadow-blue-500/15"
    />
  );
}

export function IntroPage({ onReplayAnimation }: { onReplayAnimation?: () => void }) {
  const setPage = useSimStore((s) => s.setPage);
  const [previewOptimized, setPreviewOptimized] = useState(false);

  useEffect(() => {
    const timer = setInterval(() => {
      setPreviewOptimized((v) => !v);
    }, 3200);
    return () => clearInterval(timer);
  }, []);

  return (
    <div className="min-h-screen w-full bg-[#030508] text-white flex flex-col justify-between relative">
      {/* Live Particle Network Background */}
      <AmbientBackgroundStreams />

      {/* Ambient Blue & Green Soft Corner Glows (Static Calm Backdrops) */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden z-0">
        <div className="absolute -top-40 -left-40 w-[520px] h-[520px] rounded-full bg-blue-600/15 blur-[130px]" />
        <div className="absolute -bottom-40 -right-40 w-[540px] h-[540px] rounded-full bg-emerald-500/15 blur-[140px]" />
      </div>

      {/* Header */}
      <header className="relative z-10 max-w-6xl w-full mx-auto px-6 py-5 flex items-center justify-between animate-fade-up">
        <div className="flex items-center gap-3.5">
          <BrandLogo size={46} animated />
          <div>
            <div className="font-black text-base sm:text-lg tracking-[0.16em] text-white uppercase">
              CROWD FLOW ENGINE
            </div>
            <div className="text-[10px] font-mono tracking-[0.14em] text-blue-300 uppercase">
              SPATIAL CROWD SIMULATION PLATFORM
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {onReplayAnimation && (
            <button
              onClick={onReplayAnimation}
              className="px-3 py-2 rounded-xl border border-white/20 bg-black/70 hover:bg-white/10 text-xs font-medium text-slate-300 hover:text-white transition"
            >
              Replay Intro
            </button>
          )}
          <button
            onClick={() => setPage('SIM')}
            className="px-4 py-2 rounded-xl border border-blue-500/40 bg-black/80 hover:bg-blue-950/60 text-xs font-semibold text-blue-200 transition"
          >
            Quick Launch Preset Twin
          </button>
        </div>
      </header>

      {/* Main Hero */}
      <main className="relative z-10 max-w-6xl w-full mx-auto px-6 py-4 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
        <div className="lg:col-span-6 space-y-5 animate-fade-up">
          <div className="inline-flex items-center gap-2.5 px-3 py-1.5 rounded-full bg-emerald-500/10 border border-emerald-500/40 text-emerald-300 text-xs font-mono tracking-wider">
            <span className="w-2 h-2 rounded-full bg-emerald-400" />
            CROWD FLOW ENGINE · ADAPTIVE ROUTING SYSTEM
          </div>

          <h1 className="text-4xl sm:text-5xl font-black tracking-tight leading-[1.08] text-white">
            Prevent Lethal{' '}
            <span className="bg-gradient-to-r from-blue-400 to-emerald-400 bg-clip-text text-transparent">
              Crowd Crushes
            </span>{' '}
            Before They Form.
          </h1>

          <p className="text-sm sm:text-base text-slate-300 leading-relaxed max-w-xl">
            Upload any 2D floorplan, define expected crowd range &amp; arrival rates,
            visualize congestion in real time 3D, and let CROWD FLOW ENGINE analyze bottlenecks
            and deploy physical bypass barriers around live hazards.
          </p>

          <div className="flex flex-wrap items-center gap-4 pt-1">
            <button
              onClick={() => setPage('SETUP')}
              className="px-6 py-3.5 rounded-xl bg-gradient-to-r from-emerald-500 to-blue-500 hover:from-emerald-400 hover:to-blue-400 text-black font-bold text-sm flex items-center gap-2 shadow-xl shadow-emerald-500/25 transition transform hover:-translate-y-0.5"
            >
              Upload Blueprint &amp; Configure Crowd
              <ArrowRight className="w-4 h-4" />
            </button>

            <button
              onClick={() => setPreviewOptimized((v) => !v)}
              className="px-4 py-3.5 rounded-xl border border-white/25 bg-black/70 hover:bg-white/10 text-white text-xs font-semibold transition"
            >
              Preview: {previewOptimized ? 'Adaptive Flow' : 'Baseline Crush'}
            </button>
          </div>
        </div>

        <div className="lg:col-span-6 space-y-2.5 animate-fade-up-delay">
          <HeroFlowAnimation optimized={previewOptimized} />
          <div className="flex items-center justify-between text-[11px] font-mono text-slate-400 px-1">
            <span>GREEN: Safe Laminar Flow (&lt; 2.5 ppl/m²)</span>
            <span>BLUE: Elevated</span>
            <span className="text-white">WHITE: Critical Crush (&gt; 5.0)</span>
          </div>
        </div>
      </main>

      {/* Feature Cards */}
      <section className="relative z-10 max-w-6xl w-full mx-auto px-6 pb-8 pt-2 grid grid-cols-1 md:grid-cols-3 gap-4 animate-fade-up-delay-2">
        <div className="p-4 rounded-2xl bg-[#070B12]/90 border border-blue-500/25 space-y-1.5 backdrop-blur-md">
          <div className="w-8 h-8 rounded-lg bg-blue-500/15 border border-blue-500/30 flex items-center justify-center text-blue-400">
            <Layers className="w-4 h-4" />
          </div>
          <h3 className="font-bold text-sm text-white">1. 2D Blueprint to 3D Twin</h3>
          <p className="text-xs text-slate-400 leading-relaxed">
            Upload any PNG/JPG/SVG blueprint, tune wall sensitivity, calibrate meters, and
            set your expected crowd range &amp; arrival rate.
          </p>
        </div>

        <div className="p-4 rounded-2xl bg-[#070B12]/90 border border-emerald-500/25 space-y-1.5 backdrop-blur-md">
          <div className="w-8 h-8 rounded-lg bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
            <Sparkles className="w-4 h-4" />
          </div>
          <h3 className="font-bold text-sm text-white">2. Live Flow &amp; Hazard Testing</h3>
          <p className="text-xs text-slate-400 leading-relaxed">
            Tune incoming arrival rate (people/min) mid-run and drop live hazards anywhere on
            the floor to watch routes adapt dynamically.
          </p>
        </div>

        <div className="p-4 rounded-2xl bg-[#070B12]/90 border border-white/20 space-y-1.5 backdrop-blur-md">
          <div className="w-8 h-8 rounded-lg bg-white/10 border border-white/25 flex items-center justify-center text-white">
            <ShieldCheck className="w-4 h-4" />
          </div>
          <h3 className="font-bold text-sm text-white">3. Geometry-Agnostic Re-Routing</h3>
          <p className="text-xs text-slate-400 leading-relaxed">
            Analyzes live congestion clusters and discovers parallel bypass corridors in any
            layout without adding unrealistic exits.
          </p>
        </div>
      </section>

      <footer className="relative z-10 border-t border-white/10 py-3 px-6 text-center text-[11px] font-mono text-slate-500 flex items-center justify-center gap-2">
        <Zap className="w-3 h-3 text-emerald-400" />
        100% Client-Side WebGL + Spatial-Hash Physics Engine · 60 FPS Instanced Crowd
      </footer>
    </div>
  );
}
