import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  Download,
  Eraser,
  Flame,
  FolderOpen,
  Layers,
  MapPin,
  PenTool,
  Sliders,
  Upload,
} from 'lucide-react';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  loadImageFromDataUrl,
  loadImageFromFile,
  parseBlueprintImageToGrid,
} from '../parser/blueprintToGrid';
import { cloneVenueGrid, renderPresetBlueprintPNG, VENUE_PRESETS } from '../presets/venues';
import { parseBlueprintOnServer, saveVenueRevision } from '../services/api';
import { simEngine, useSimStore } from '../store/useSimStore';
import { ArrivalMode, CellType, CrowdZoneRect, SimulationMode, VenueGrid } from '../types';

type BrushTool = 'WALL' | 'ERASE' | 'SPAWN' | 'EXIT' | 'CROWD_ZONE';

export function SetupPage() {
  const setPage = useSimStore((s) => s.setPage);
  const launchFromSetup = useSimStore((s) => s.launchFromSetup);
  const user = useSimStore((s) => s.user);
  const openAuthModal = useSimStore((s) => s.openAuthModal);
  const activeSavedVenueId = useSimStore((s) => s.activeSavedVenueId);
  const activeSavedVenueVersion = useSimStore((s) => s.activeSavedVenueVersion);
  const setSavedVenueMeta = useSimStore((s) => s.setSavedVenueMeta);
  const originalBlueprintDataUrl = useSimStore((s) => s.originalBlueprintDataUrl);
  const setOriginalBlueprintDataUrl = useSimStore((s) => s.setOriginalBlueprintDataUrl);

  const [selectedPresetIdx, setSelectedPresetIdx] = useState<number | null>(() =>
    activeSavedVenueId ? null : 0
  );
  const [sourceImg, setSourceImg] = useState<HTMLImageElement | null>(null);
  const [venueName, setVenueName] = useState(() =>
    activeSavedVenueId ? simEngine.grid.name : VENUE_PRESETS[0].name
  );
  const [threshold, setThreshold] = useState(145);
  const [widthMeters, setWidthMeters] = useState(() =>
    activeSavedVenueId ? simEngine.grid.widthMeters : VENUE_PRESETS[0].widthMeters
  );

  // Expected crowd range (min-max), incoming rate, or pre-existing Area Crowd evacuation
  const [minCrowd, setMinCrowd] = useState(300);
  const [maxCrowd, setMaxCrowd] = useState(1200);
  const [incomingRate, setIncomingRate] = useState(780);
  const [arrivalMode, setArrivalMode] = useState<ArrivalMode>('STEADY');
  const [simulationMode, setSimulationMode] = useState<SimulationMode>('INFLOW');
  const [areaCrowdCount, setAreaCrowdCount] = useState(450);
  const [crowdZone, setCrowdZone] = useState<CrowdZoneRect | null>(null);
  const zoneDragStartRef = useRef<{ gx: number; gz: number } | null>(null);

  const [brush, setBrush] = useState<BrushTool>('WALL');
  const [grid, setGrid] = useState<VenueGrid>(() =>
    cloneVenueGrid(activeSavedVenueId ? simEngine.grid : VENUE_PRESETS[0])
  );
  const [dragOver, setDragOver] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [savingLayout, setSavingLayout] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const paintingRef = useRef(false);

  // Re-parse only when a custom/sample uploaded image is active and threshold changes
  useEffect(() => {
    if (!sourceImg || selectedPresetIdx !== null) return;
    const parsed = parseBlueprintImageToGrid(sourceImg, {
      threshold,
      widthMeters,
      name: venueName,
    });
    setGrid(parsed);
    setErrorMsg(null);
  }, [sourceImg, threshold, selectedPresetIdx]);

  useEffect(() => {
    setGrid((prev) => ({ ...prev, widthMeters, name: venueName }));
  }, [widthMeters, venueName]);

  // Draw live 2D interactive preview
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const cellPx = Math.max(6, Math.floor(640 / Math.max(grid.cols, grid.rows)));
    canvas.width = grid.cols * cellPx;
    canvas.height = grid.rows * cellPx;

    ctx.fillStyle = '#0D1017';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    if (sourceImg && selectedPresetIdx === null) {
      ctx.save();
      ctx.globalAlpha = 0.22;
      ctx.drawImage(sourceImg, 0, 0, canvas.width, canvas.height);
      ctx.restore();
    }

    for (let z = 0; z < grid.rows; z++) {
      for (let x = 0; x < grid.cols; x++) {
        const idx = z * grid.cols + x;
        const c = grid.cells[idx];
        if (c === CellType.WALL) {
          if (grid.theme?.cellColors && grid.theme.mode === 'CUSTOM_IMAGE') {
            const r = grid.theme.cellColors[idx * 3];
            const g = grid.theme.cellColors[idx * 3 + 1];
            const b = grid.theme.cellColors[idx * 3 + 2];
            ctx.fillStyle = `rgb(${r},${g},${b})`;
          } else {
            ctx.fillStyle = grid.theme?.buildingColor ?? '#C9BCA9';
          }
          ctx.fillRect(x * cellPx, z * cellPx, cellPx - 0.5, cellPx - 0.5);
        } else if (c === CellType.SPAWN) {
          ctx.fillStyle = '#22D3EE';
          ctx.fillRect(x * cellPx, z * cellPx, cellPx - 0.5, cellPx - 0.5);
        } else if (c === CellType.EXIT) {
          ctx.fillStyle = '#10B981';
          ctx.fillRect(x * cellPx, z * cellPx, cellPx - 0.5, cellPx - 0.5);
        } else if (grid.theme?.cellColors && grid.theme.mode === 'CUSTOM_IMAGE') {
          const r = grid.theme.cellColors[idx * 3];
          const g = grid.theme.cellColors[idx * 3 + 1];
          const b = grid.theme.cellColors[idx * 3 + 2];
          ctx.fillStyle = `rgba(${r},${g},${b},0.65)`;
          ctx.fillRect(x * cellPx, z * cellPx, cellPx, cellPx);
        }
      }
    }

    ctx.strokeStyle = 'rgba(56, 189, 248, 0.12)';
    ctx.lineWidth = 0.5;
    for (let x = 0; x <= grid.cols; x++) {
      ctx.beginPath();
      ctx.moveTo(x * cellPx, 0);
      ctx.lineTo(x * cellPx, canvas.height);
      ctx.stroke();
    }
    for (let z = 0; z <= grid.rows; z++) {
      ctx.beginPath();
      ctx.moveTo(0, z * cellPx);
      ctx.lineTo(canvas.width, z * cellPx);
      ctx.stroke();
    }

    // Highlight selected Crowd Evacuation Zone rectangle when Area Crowd mode is active
    if (crowdZone) {
      const zx = Math.min(crowdZone.x0, crowdZone.x1) * cellPx;
      const zy = Math.min(crowdZone.z0, crowdZone.z1) * cellPx;
      const zw = (Math.abs(crowdZone.x1 - crowdZone.x0) + 1) * cellPx;
      const zh = (Math.abs(crowdZone.z1 - crowdZone.z0) + 1) * cellPx;
      ctx.fillStyle = 'rgba(34, 211, 238, 0.22)';
      ctx.fillRect(zx, zy, zw, zh);
      ctx.save();
      ctx.strokeStyle = '#22D3EE';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
      ctx.strokeRect(zx, zy, zw, zh);
      ctx.restore();
    }
  }, [grid, sourceImg, selectedPresetIdx, crowdZone]);

  const handleSelectPreset = (idx: number) => {
    const preset = VENUE_PRESETS[idx];
    setSelectedPresetIdx(idx);
    setSourceImg(null);
    setSavedVenueMeta(null, 1);
    setOriginalBlueprintDataUrl(null);
    setVenueName(preset.name);
    setWidthMeters(preset.widthMeters);
    setGrid(cloneVenueGrid(preset));
    setErrorMsg(null);
    setSaveNotice(null);
  };

  const handleFile = useCallback(async (file: File) => {
    try {
      setErrorMsg(null);
      setSaveNotice(null);
      const cleanName = file.name.replace(/\.[^.]+$/, '');
      const img = await loadImageFromFile(file);
      setSelectedPresetIdx(null);
      setSourceImg(img);
      setVenueName(cleanName);

      // Capture blueprint thumbnail snapshot cleanly for cloud archive
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          setOriginalBlueprintDataUrl(reader.result);
        }
      };
      reader.readAsDataURL(file);

      // Try FastAPI OpenCV + NumPy accelerated parser asynchronously; local TS parser stays instant
      void parseBlueprintOnServer(file, threshold, widthMeters, cleanName).then((srv) => {
        if (!srv) return;
        setGrid({
          id: `srv-${Date.now()}`,
          name: srv.name,
          cols: srv.cols,
          rows: srv.rows,
          widthMeters: srv.widthMeters,
          cells: new Uint8Array(srv.cells),
          theme: {
            mode: 'CUSTOM_IMAGE',
            pavementColor: srv.theme.pavementColor,
            buildingColor: srv.theme.buildingColor,
            rooftopColor: srv.theme.rooftopColor,
            floorTextureUrl: srv.theme.floorTextureUrl ?? undefined,
            cellColors: srv.theme.cellColors ? new Uint8Array(srv.theme.cellColors) : undefined,
          },
        });
      });
    } catch {
      setErrorMsg('Could not load image file. Please upload a valid PNG, JPG, or SVG.');
    }
  }, [threshold, widthMeters, setOriginalBlueprintDataUrl]);

  const handleSaveLayoutToProfile = async () => {
    if (!user) {
      openAuthModal();
      return;
    }
    setSavingLayout(true);
    setErrorMsg(null);
    try {
      const saved = await saveVenueRevision({
        name: venueName || grid.name,
        cols: grid.cols,
        rows: grid.rows,
        width_meters: widthMeters,
        cells: Array.from(grid.cells),
        parent_venue_id: activeSavedVenueId,
        original_blueprint_data_url: originalBlueprintDataUrl,
      });
      setSavedVenueMeta(saved.id, saved.version);
      setSaveNotice(`Saved layout "${saved.name}" (v${saved.version}) to Archive`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save layout to profile.');
    } finally {
      setSavingLayout(false);
    }
  };

  const handleTestSamplePng = (idx: number) => {
    const preset = VENUE_PRESETS[idx];
    const url = renderPresetBlueprintPNG(preset);
    loadImageFromDataUrl(url).then((img) => {
      setSelectedPresetIdx(null);
      setSourceImg(img);
      setVenueName(`${preset.name} (Parsed PNG)`);
      setWidthMeters(preset.widthMeters);
    });
  };

  const handleDownloadSample = (idx: number) => {
    const preset = VENUE_PRESETS[idx];
    const url = renderPresetBlueprintPNG(preset);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${preset.id}-blueprint.png`;
    a.click();
  };

  const cellCoordsFromEvent = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const rx = (e.clientX - rect.left) / rect.width;
    const rz = (e.clientY - rect.top) / rect.height;
    const gx = Math.max(0, Math.min(grid.cols - 1, Math.floor(rx * grid.cols)));
    const gz = Math.max(0, Math.min(grid.rows - 1, Math.floor(rz * grid.rows)));
    return { gx, gz };
  };

  const paintCellAtEvent = (e: React.MouseEvent<HTMLCanvasElement>, isStart = false) => {
    const coords = cellCoordsFromEvent(e);
    if (!coords) return;
    const { gx, gz } = coords;

    if (brush === 'CROWD_ZONE') {
      if (isStart || !zoneDragStartRef.current) {
        zoneDragStartRef.current = { gx, gz };
        setCrowdZone({ x0: gx, z0: gz, x1: gx, z1: gz });
      } else {
        const s = zoneDragStartRef.current;
        setCrowdZone({
          x0: Math.min(s.gx, gx),
          z0: Math.min(s.gz, gz),
          x1: Math.max(s.gx, gx),
          z1: Math.max(s.gz, gz),
        });
      }
      setSimulationMode('ZONE_EXIT_ONLY');
      return;
    }

    const nextCells = new Uint8Array(grid.cells);
    const targetVal =
      brush === 'WALL'
        ? CellType.WALL
        : brush === 'SPAWN'
        ? CellType.SPAWN
        : brush === 'EXIT'
        ? CellType.EXIT
        : CellType.FLOOR;

    nextCells[gz * grid.cols + gx] = targetVal;
    if ((brush === 'SPAWN' || brush === 'EXIT') && gz + 1 < grid.rows - 1) {
      nextCells[(gz + 1) * grid.cols + gx] = targetVal;
    }

    setGrid({ ...grid, cells: nextCells });
  };

  const handleClearGates = (gateType: CellType.SPAWN | CellType.EXIT) => {
    const nextCells = new Uint8Array(grid.cells);
    for (let i = 0; i < nextCells.length; i++) {
      if (nextCells[i] === gateType) nextCells[i] = CellType.FLOOR;
    }
    setGrid({ ...grid, cells: nextCells });
  };

  const handleLaunch = () => {
    let hasSpawn = false;
    let hasExit = false;
    for (let i = 0; i < grid.cells.length; i++) {
      if (grid.cells[i] === CellType.SPAWN) hasSpawn = true;
      if (grid.cells[i] === CellType.EXIT) hasExit = true;
    }
    if (!hasExit) {
      setErrorMsg('Please mark at least one Exit Portal (Green) cell.');
      return;
    }
    if (simulationMode === 'INFLOW' && !hasSpawn) {
      setErrorMsg('Please mark at least one Entry Gate (Cyan) cell, or switch to Area Crowd (Exit Only).');
      return;
    }
    const low = Math.min(minCrowd, maxCrowd);
    const high = Math.max(minCrowd, maxCrowd);
    launchFromSetup(grid, [low, high], incomingRate, arrivalMode, simulationMode, areaCrowdCount, crowdZone);
  };

  const cellWidthM = widthMeters / grid.cols;
  const cellAreaM2 = cellWidthM * cellWidthM;

  return (
    <div className="min-h-screen w-full bg-[#0B0D11] text-[#F3F4F6] flex flex-col overflow-y-auto">
      {/* Header */}
      <header className="border-b border-[#1E232E] bg-[#0B0D11] px-6 py-4 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <button
            onClick={() => setPage('INTRO')}
            className="p-2 rounded-md border border-[#2D3545] hover:bg-[#161B24] text-[#9CA3AF] hover:text-[#F3F4F6] transition"
            title="Back to Front Page"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-md bg-[#11141B] border border-[#1E232E] text-[#22D3EE]">
              <Layers className="w-4 h-4" />
            </div>
            <div>
              <h1 className="text-base font-semibold text-[#F3F4F6]">
                Venue Blueprint &amp; Crowd Range Setup
              </h1>
              <p className="text-xs text-[#9CA3AF]">
                Select an architectural environment or upload a 2D floorplan, calibrate width, and set occupancy &amp; inflow rate
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {activeSavedVenueId && (
            <span className="hidden md:inline-block px-2.5 py-1 rounded bg-[#10B981]/15 border border-[#10B981]/40 text-[#10B981] font-mono text-[11px]">
              Editing v{activeSavedVenueVersion} (saves as v{activeSavedVenueVersion + 1})
            </span>
          )}
          <span className="hidden sm:inline-block px-3 py-1 rounded bg-[#11141B] border border-[#1E232E] text-[#10B981] font-mono text-xs tabular-nums">
            {grid.cols} × {grid.rows} MATRIX READY
          </span>
          <button
            type="button"
            onClick={handleSaveLayoutToProfile}
            disabled={savingLayout}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[#2D3545] bg-[#11141B] hover:bg-[#161B24] text-xs font-medium text-[#F3F4F6] transition disabled:opacity-60"
            title="Archive layout revision to Saved Venues"
          >
            <Bookmark className="w-3.5 h-3.5 text-[#10B981]" />
            <span>{savingLayout ? 'Saving...' : 'Save Layout'}</span>
          </button>
          <button
            type="button"
            onClick={() => (user ? setPage('DASHBOARD') : openAuthModal())}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[#2D3545] bg-[#11141B] hover:bg-[#161B24] text-xs font-medium text-[#9CA3AF] hover:text-[#F3F4F6] transition"
          >
            <FolderOpen className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{user ? 'My Venues' : 'Sign In'}</span>
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-7xl w-full mx-auto px-6 py-6 grid grid-cols-1 lg:grid-cols-12 gap-6 flex-1">
        {/* Left: Presets, Blueprint Upload & Interactive Floorplan Editor */}
        <div className="lg:col-span-7 flex flex-col gap-4">
          {/* Built-in Rich Architectural Presets (6 Distinct Venue Maps) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
            {VENUE_PRESETS.map((p, idx) => {
              const active = selectedPresetIdx === idx;
              return (
                <button
                  key={p.id}
                  onClick={() => handleSelectPreset(idx)}
                  className={`p-3 rounded-lg border text-left transition ${
                    active
                      ? 'bg-[#11141B] border-[#F3F4F6] text-[#F3F4F6]'
                      : 'bg-[#11141B] border-[#1E232E] text-[#9CA3AF] hover:border-[#2D3545] hover:text-[#F3F4F6]'
                  }`}
                >
                  <div className="text-xs font-semibold truncate">{p.name}</div>
                  <div className="text-[11px] font-mono text-[#22D3EE] mt-0.5 tabular-nums">
                    {p.cols}×{p.rows} · {p.widthMeters}m span
                  </div>
                </button>
              );
            })}
          </div>

          {/* Drag-and-Drop Custom 2D Blueprint Upload */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              const f = e.dataTransfer.files?.[0];
              if (f) handleFile(f);
            }}
            className={`flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-lg border border-dashed transition ${
              dragOver
                ? 'border-[#10B981] bg-[#10B981]/10'
                : 'border-[#2D3545] bg-[#11141B]'
            }`}
          >
            <div className="flex items-center gap-3">
              <Upload className="w-4 h-4 text-[#22D3EE] shrink-0" />
              <div className="text-xs">
                <span className="font-semibold text-[#F3F4F6]">Upload Desired 2D Blueprint (PNG/JPG/SVG)</span>
                <span className="text-[#9CA3AF] ml-1.5">or drag &amp; drop floorplan here</span>
              </div>
            </div>
            <div>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/svg+xml"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleFile(f);
                  e.target.value = '';
                }}
              />
              <button
                onClick={() => fileInputRef.current?.click()}
                className="px-3 py-1.5 rounded-md bg-[#F3F4F6] hover:bg-white text-[#0B0D11] text-xs font-semibold transition"
              >
                Browse File
              </button>
            </div>
          </div>

          {/* Interactive Brush Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[#11141B] border border-[#1E232E]">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] uppercase tracking-wider text-[#6B7280] mr-1">
                Touch-Up:
              </span>
              <button
                onClick={() => setBrush('WALL')}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium transition ${
                  brush === 'WALL'
                    ? 'bg-[#1E232E] text-[#F3F4F6] border border-[#2D3545]'
                    : 'text-[#9CA3AF] hover:bg-[#1E232E]/60'
                }`}
              >
                <PenTool className="w-3.5 h-3.5" /> Wall
              </button>
              <button
                onClick={() => setBrush('ERASE')}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium transition ${
                  brush === 'ERASE'
                    ? 'bg-[#1E232E] text-[#F3F4F6] border border-[#2D3545]'
                    : 'text-[#9CA3AF] hover:bg-[#1E232E]/60'
                }`}
              >
                <Eraser className="w-3.5 h-3.5" /> Erase
              </button>
              <button
                onClick={() => setBrush('SPAWN')}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium transition ${
                  brush === 'SPAWN'
                    ? 'bg-[#22D3EE]/15 text-[#22D3EE] border border-[#22D3EE]/60'
                    : 'text-[#9CA3AF] hover:bg-[#1E232E]/60'
                }`}
              >
                <MapPin className="w-3.5 h-3.5" /> Entry Gate
              </button>
              <button
                onClick={() => setBrush('EXIT')}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium transition ${
                  brush === 'EXIT'
                    ? 'bg-[#10B981]/15 text-[#10B981] border border-[#10B981]/60'
                    : 'text-[#9CA3AF] hover:bg-[#1E232E]/60'
                }`}
              >
                <MapPin className="w-3.5 h-3.5" /> Exit Portal
              </button>
              <button
                onClick={() => {
                  setBrush('CROWD_ZONE');
                  setSimulationMode('ZONE_EXIT_ONLY');
                }}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium transition ${
                  brush === 'CROWD_ZONE'
                    ? 'bg-[#F3F4F6] text-[#0B0D11] font-semibold'
                    : 'text-[#9CA3AF] hover:bg-[#1E232E]/60'
                }`}
                title="Drag rectangle on map to place initial crowd inside area (Exit Only simulation)"
              >
                Crowd Area
              </button>
              <button
                type="button"
                onClick={() => handleClearGates(CellType.SPAWN)}
                className="px-2 py-1 rounded text-[11px] font-mono text-[#6B7280] hover:text-[#22D3EE] hover:bg-[#1E232E]/60 transition"
                title="Clear all current Entry Gates so you can place custom entry points"
              >
                Clear Entries
              </button>
              <button
                type="button"
                onClick={() => handleClearGates(CellType.EXIT)}
                className="px-2 py-1 rounded text-[11px] font-mono text-[#6B7280] hover:text-[#10B981] hover:bg-[#1E232E]/60 transition"
                title="Clear all current Exit Portals so you can place custom exit points"
              >
                Clear Exits
              </button>
            </div>
            <div className="flex items-center gap-3 text-[11px] font-mono">
              <span className="text-[#22D3EE]">■ Entry</span>
              <span className="text-[#10B981]">■ Exit</span>
            </div>
          </div>

          {/* Interactive Blueprint Grid Canvas */}
          <div className="rounded-lg overflow-hidden border border-[#1E232E] bg-[#0D1017]">
            <canvas
              ref={canvasRef}
              onMouseDown={(e) => {
                paintingRef.current = true;
                paintCellAtEvent(e, true);
              }}
              onMouseMove={(e) => {
                if (paintingRef.current) paintCellAtEvent(e, false);
              }}
              onMouseUp={() => {
                paintingRef.current = false;
                zoneDragStartRef.current = null;
              }}
              onMouseLeave={() => {
                paintingRef.current = false;
                zoneDragStartRef.current = null;
              }}
              className="w-full h-auto cursor-crosshair block"
            />
          </div>

          {/* Sample PNG Downloads */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#9CA3AF]">
            <span>Test or download sample architectural PNGs:</span>
            <div className="flex flex-wrap gap-1.5">
              {VENUE_PRESETS.map((p, idx) => (
                <div
                  key={p.id}
                  className="flex items-center rounded border border-[#1E232E] bg-[#11141B] overflow-hidden"
                >
                  <button
                    onClick={() => handleTestSamplePng(idx)}
                    className="px-2.5 py-1 hover:bg-[#1E232E] text-[#F3F4F6] transition"
                  >
                    Parse PNG {idx + 1}
                  </button>
                  <button
                    onClick={() => handleDownloadSample(idx)}
                    className="px-2 py-1 border-l border-[#1E232E] hover:bg-[#10B981]/15 text-[#10B981] transition"
                    title={`Download ${p.name} PNG`}
                  >
                    <Download className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Right: Scale, Crowd Range & Incoming Flow Rate Configuration */}
        <div className="lg:col-span-5 flex flex-col justify-between gap-4">
          <div className="space-y-4">
            {/* Venue Name & Width */}
            <div className="p-4 rounded-lg bg-[#11141B] border border-[#1E232E] space-y-3">
              <div>
                <label className="block text-xs font-medium text-[#9CA3AF] mb-1">
                  Venue Name
                </label>
                <input
                  type="text"
                  value={venueName}
                  onChange={(e) => setVenueName(e.target.value)}
                  className="w-full px-3 py-2 rounded-md bg-[#0B0D11] border border-[#2D3545] text-sm text-[#F3F4F6] focus:outline-none focus:border-[#22D3EE]"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-medium text-[#9CA3AF]">
                    Real-World Venue Width (meters)
                  </label>
                  <span className="text-[11px] font-mono text-[#10B981] tabular-nums">
                    {cellWidthM.toFixed(2)}m/cell ({cellAreaM2.toFixed(2)} m²)
                  </span>
                </div>
                <input
                  type="number"
                  min={20}
                  max={220}
                  value={widthMeters}
                  onChange={(e) =>
                    setWidthMeters(Math.max(20, Math.min(220, Number(e.target.value) || 60)))
                  }
                  className="w-full px-3 py-1.5 rounded-md bg-[#0B0D11] border border-[#2D3545] text-sm font-mono text-[#F3F4F6] focus:outline-none focus:border-[#22D3EE]"
                />
              </div>

              {selectedPresetIdx === null && sourceImg && (
                <div className="pt-2 border-t border-[#1E232E] space-y-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="flex items-center gap-1.5 font-medium text-[#22D3EE]">
                      <Sliders className="w-3.5 h-3.5" /> Wall Sensitivity Threshold
                    </span>
                    <span className="font-mono text-[#F3F4F6] tabular-nums">{threshold} / 255</span>
                  </div>
                  <input
                    type="range"
                    min={40}
                    max={235}
                    value={threshold}
                    onChange={(e) => setThreshold(Number(e.target.value))}
                    className="w-full cursor-pointer"
                  />
                  {grid.theme && (
                    <div className="flex items-center justify-between gap-2 pt-1 text-[11px]">
                      <span className="text-[#9CA3AF]">Extracted Image Palette:</span>
                      <div className="flex items-center gap-2 font-mono">
                        <span className="flex items-center gap-1">
                          <span
                            className="w-3.5 h-3.5 rounded border border-[#2D3545]"
                            style={{ backgroundColor: grid.theme.buildingColor }}
                          />
                          Buildings
                        </span>
                        <span className="flex items-center gap-1">
                          <span
                            className="w-3.5 h-3.5 rounded border border-[#2D3545]"
                            style={{ backgroundColor: grid.theme.pavementColor }}
                          />
                          Pavement/Roads
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Expected Crowd Range (Min - Max) */}
            <div className="p-4 rounded-lg bg-[#11141B] border border-[#1E232E] space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-[#22D3EE]">
                  Expected Crowd Range
                </span>
                <span className="text-xs font-mono font-semibold text-[#F3F4F6] tabular-nums">
                  {Math.min(minCrowd, maxCrowd).toLocaleString()} –{' '}
                  {Math.max(minCrowd, maxCrowd).toLocaleString()} people
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] text-[#9CA3AF] mb-1">Min Expected</label>
                  <input
                    type="number"
                    min={50}
                    max={10000}
                    step={50}
                    value={minCrowd}
                    onChange={(e) =>
                      setMinCrowd(Math.max(50, Math.min(10000, Number(e.target.value) || 50)))
                    }
                    className="w-full px-3 py-1.5 rounded-md bg-[#0B0D11] border border-[#2D3545] text-sm font-mono text-[#F3F4F6] focus:outline-none focus:border-[#10B981]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-[#9CA3AF] mb-1">Max Peak Envelope</label>
                  <input
                    type="number"
                    min={100}
                    max={10000}
                    step={50}
                    value={maxCrowd}
                    onChange={(e) =>
                      setMaxCrowd(Math.max(100, Math.min(10000, Number(e.target.value) || 100)))
                    }
                    className="w-full px-3 py-1.5 rounded-md bg-[#0B0D11] border border-[#2D3545] text-sm font-mono text-[#F3F4F6] focus:outline-none focus:border-[#22D3EE]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                {[
                  { label: '200–500 Off-Peak', min: 200, max: 500, rate: 360 },
                  { label: '400–1,200 Rush', min: 400, max: 1200, rate: 780 },
                  { label: '1.2k–3.5k Surge', min: 1200, max: 3500, rate: 1600 },
                ].map((preset) => (
                  <button
                    key={preset.label}
                    onClick={() => {
                      setMinCrowd(preset.min);
                      setMaxCrowd(preset.max);
                      setIncomingRate(preset.rate);
                    }}
                    className={`px-2 py-1.5 rounded text-[11px] font-medium border transition ${
                      minCrowd === preset.min && maxCrowd === preset.max
                        ? 'bg-[#10B981]/15 border-[#10B981] text-[#10B981]'
                        : 'bg-[#0B0D11] border-[#1E232E] text-[#9CA3AF] hover:text-[#F3F4F6]'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Simulation Mode Switch & Incoming / Area Evacuation Config */}
            <div className="p-4 rounded-lg bg-[#11141B] border border-[#1E232E] space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-[#10B981]">
                  Simulation Flow Scenario
                </span>
                <div className="flex rounded bg-[#0B0D11] p-0.5 border border-[#2D3545]">
                  <button
                    type="button"
                    onClick={() => setSimulationMode('INFLOW')}
                    className={`px-2.5 py-1 rounded-[3px] text-[11px] font-medium transition ${
                      simulationMode === 'INFLOW'
                        ? 'bg-[#1E232E] text-[#F3F4F6]'
                        : 'text-[#6B7280] hover:text-[#F3F4F6]'
                    }`}
                  >
                    Continuous Inflow
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSimulationMode('ZONE_EXIT_ONLY');
                      setBrush('CROWD_ZONE');
                    }}
                    className={`px-2.5 py-1 rounded-[3px] text-[11px] font-medium transition ${
                      simulationMode === 'ZONE_EXIT_ONLY'
                        ? 'bg-[#22D3EE]/20 text-[#22D3EE]'
                        : 'text-[#6B7280] hover:text-[#F3F4F6]'
                    }`}
                  >
                    Area Crowd (Exit Only)
                  </button>
                </div>
              </div>

              {simulationMode === 'INFLOW' ? (
                <>
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-[#9CA3AF]">Initial Incoming Arrival Rate</span>
                    <span className="text-xs font-mono font-semibold text-[#F3F4F6] tabular-nums">
                      {incomingRate.toLocaleString()} ppl/min ({(incomingRate / 60).toFixed(1)}/sec)
                    </span>
                  </div>
                  <input
                    type="range"
                    min={60}
                    max={3000}
                    step={60}
                    value={incomingRate}
                    onChange={(e) => setIncomingRate(Number(e.target.value))}
                    className="w-full cursor-pointer"
                  />
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-[#9CA3AF]">Arrival Wave Pattern:</span>
                    <div className="flex rounded bg-[#0B0D11] p-0.5 border border-[#2D3545]">
                      <button
                        onClick={() => setArrivalMode('STEADY')}
                        className={`px-2.5 py-1 rounded-[3px] text-xs font-medium transition ${
                          arrivalMode === 'STEADY'
                            ? 'bg-[#1E232E] text-[#F3F4F6]'
                            : 'text-[#6B7280] hover:text-[#F3F4F6]'
                        }`}
                      >
                        Steady Flow
                      </button>
                      <button
                        onClick={() => setArrivalMode('BURST')}
                        className={`flex items-center gap-1 px-2.5 py-1 rounded-[3px] text-xs font-medium transition ${
                          arrivalMode === 'BURST'
                            ? 'bg-[#F59E0B]/20 text-[#F59E0B]'
                            : 'text-[#6B7280] hover:text-[#F3F4F6]'
                        }`}
                      >
                        <Flame className="w-3 h-3" /> Pulse Burst
                      </button>
                    </div>
                  </div>
                </>
              ) : (
                <div className="space-y-2.5 pt-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[#9CA3AF]">Pre-Existing Crowd Inside Area</span>
                    <span className="font-mono font-semibold text-[#22D3EE] tabular-nums">
                      {areaCrowdCount.toLocaleString()} people (Zero New Inflow)
                    </span>
                  </div>
                  <input
                    type="range"
                    min={40}
                    max={2500}
                    step={20}
                    value={areaCrowdCount}
                    onChange={(e) => setAreaCrowdCount(Number(e.target.value))}
                    className="w-full cursor-pointer"
                  />
                  <p className="text-[11px] text-[#6B7280]">
                    {crowdZone
                      ? `Zone selected: (${crowdZone.x0},${crowdZone.z0})–(${crowdZone.x1},${crowdZone.z1}). Drag "Crowd Area" on map to adjust.`
                      : 'Tip: Select "Crowd Area" tool above and drag on the map to confine crowd to a specific zone (or launch to fill interior).'}
                  </p>
                </div>
              )}
            </div>
          </div>

          {saveNotice && (
            <div className="px-3 py-2 rounded-md bg-[#10B981]/15 border border-[#10B981]/50 text-[#10B981] text-xs font-mono">
              {saveNotice}
            </div>
          )}

          {errorMsg && (
            <div className="px-3 py-2 rounded-md bg-[#EF4444]/15 border border-[#EF4444]/50 text-[#EF4444] text-xs">
              {errorMsg}
            </div>
          )}

          <button
            onClick={handleLaunch}
            className="w-full py-3 rounded-md bg-[#F3F4F6] hover:bg-white text-[#0B0D11] font-semibold text-sm flex items-center justify-center gap-2 transition"
          >
            Launch 3D Simulation
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </main>
    </div>
  );
}
