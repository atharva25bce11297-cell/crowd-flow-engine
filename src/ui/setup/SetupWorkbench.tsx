import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  computeExteriorVoidMask,
  loadImageFromFile,
  parseBlueprintImageToGrid,
} from '../../parser/blueprintToGrid';
import { cloneVenueGrid, renderPresetBlueprintPNG, VENUE_PRESETS } from '../../presets/venues';
import { parseBlueprintOnServer, saveVenueRevision } from '../../services/api';
import { useEntitlementStore } from '../../store/useEntitlementStore';
import { useProjectStore } from '../../store/useProjectStore';
import { simEngine, useSimStore } from '../../store/useSimStore';
import { CellType, CrowdZoneRect, VenueGrid } from '../../types';
import { formatArea, formatLength } from '../../utils/units';
import { BlueprintCanvas } from './BlueprintCanvas';
import { FloatingCadToolbar } from './FloatingCadToolbar';
import { ImportWizardModal } from './ImportWizardModal';
import { analyzeLiveThroats } from './LiveThroatAnalyzer';
import { SensitivityRibbon } from './SensitivityRibbon';
import { SetupInspectorRail } from './SetupInspectorRail';
import { StudioMassingPreviewPiP } from './StudioMassingPreviewPiP';
import { DrawTool, FlowScenario, SetupValidationState, WavePattern } from './types';
import { WorkbenchHeader } from './WorkbenchHeader';

interface HistorySnapshot {
  cells: Uint8Array;
  crowdMask: Uint8Array;
  cols: number;
  rows: number;
}

const MAX_HISTORY = 30;

/**
 * Locked 100vh Precision Architectural CAD Setup Workbench (Page 2).
 */
export function SetupWorkbench() {
  const setPage = useSimStore((s) => s.setPage);
  const unitSystem = useSimStore((s) => s.unitSystem);
  const launchFromSetup = useSimStore((s) => s.launchFromSetup);
  const user = useSimStore((s) => s.user);
  const openAuthModal = useSimStore((s) => s.openAuthModal);
  const activeSavedVenueId = useSimStore((s) => s.activeSavedVenueId);
  const activeSavedVenueVersion = useSimStore((s) => s.activeSavedVenueVersion);
  const setSavedVenueMeta = useSimStore((s) => s.setSavedVenueMeta);
  const originalBlueprintDataUrl = useSimStore((s) => s.originalBlueprintDataUrl);
  const setOriginalBlueprintDataUrl = useSimStore((s) => s.setOriginalBlueprintDataUrl);
  const canUploadCustomBlueprint = useEntitlementStore(
    (s) => Boolean(s.limits.canUploadCustomBlueprint ?? s.limits.auto_blueprint_trace)
  );
  const openUpgradeModal = useEntitlementStore((s) => s.openUpgradeModal);

  // Initial grid: active venue in simEngine or Preset 0
  const initialGrid = useMemo(
    () => cloneVenueGrid(simEngine.grid ?? VENUE_PRESETS[0]),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  const [selectedPresetId, setSelectedPresetId] = useState<string | null>(() =>
    activeSavedVenueId
      ? null
      : VENUE_PRESETS.some((p) => p.id === initialGrid.id)
      ? initialGrid.id
      : VENUE_PRESETS[0].id
  );
  const [grid, setGrid] = useState<VenueGrid>(initialGrid);
  const [crowdMask, setCrowdMask] = useState<Uint8Array>(
    () => new Uint8Array(initialGrid.cols * initialGrid.rows)
  );
  const [venueName, setVenueName] = useState(initialGrid.name);
  const [widthMeters, setWidthMeters] = useState(initialGrid.widthMeters);

  // Crowd envelope & flow scenario state
  const [minCrowd, setMinCrowd] = useState(300);
  const [maxCrowd, setMaxCrowd] = useState(1200);
  const [flowScenario, setFlowScenario] = useState<FlowScenario>('CONTINUOUS_INFLOW');
  const [arrivalRatePerMin, setArrivalRatePerMin] = useState(780);
  const [wavePattern, setWavePattern] = useState<WavePattern>('STEADY');

  // CAD painting tool & brush state
  const [activeTool, setActiveTool] = useState<DrawTool>('WALL');
  const [brushSize, setBrushSize] = useState<1 | 2>(1);

  // Undo / Redo 30-step history
  const [undoStack, setUndoStack] = useState<HistorySnapshot[]>([]);
  const [redoStack, setRedoStack] = useState<HistorySnapshot[]>([]);
  const strokeBaselineRef = useRef<HistorySnapshot | null>(null);
  const strokeMutatedRef = useRef(false);

  // Upload & contextual sensitivity calibration state
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploadRibbonOpen, setUploadRibbonOpen] = useState(false);
  const [pendingUploadImg, setPendingUploadImg] = useState<HTMLImageElement | null>(null);
  const [pendingUploadFile, setPendingUploadFile] = useState<File | null>(null);
  const [preUploadSnapshot, setPreUploadSnapshot] = useState<{
    grid: VenueGrid;
    crowdMask: Uint8Array;
    name: string;
    presetId: string | null;
  } | null>(null);
  const [threshold, setThreshold] = useState(145);
  const [invertPolarity, setInvertPolarity] = useState(false);
  const invertTouchedRef = useRef(false);
  const [noiseCleanup, setNoiseCleanup] = useState(true);
  const [uploadToast, setUploadToast] = useState<string | null>(null);

  const [savingLayout, setSavingLayout] = useState(false);
  const [justSaved, setJustSaved] = useState(false);
  const [showWalkableOverlay, setShowWalkableOverlay] = useState(true);
  const [wizardOpen, setWizardOpen] = useState(false);
  const [asetTargetSec, setAsetTargetSec] = useState(90);
  const [mobileInspectorOpen, setMobileInspectorOpen] = useState(false);
  const [focusIssue, setFocusIssue] = useState<{
    gx: number;
    gz: number;
    label: string;
    nonce: number;
  } | null>(null);
  const scaleInputRef = useRef<HTMLInputElement>(null);

  const importWizardPending = useProjectStore((s) => s.importWizardPending);
  const setImportWizardPending = useProjectStore((s) => s.setImportWizardPending);
  const createCustomProject = useProjectStore((s) => s.createCustomProject);
  const setStudioDirty = useProjectStore((s) => s.setStudioDirty);

  useEffect(() => {
    if (importWizardPending) {
      setWizardOpen(true);
      setImportWizardPending(false);
    }
  }, [importWizardPending, setImportWizardPending]);

  const liveAnalysis = useMemo(
    () => analyzeLiveThroats(grid, maxCrowd, asetTargetSec),
    [grid, maxCrowd, asetTargetSec]
  );

  const handleFixPreflightIssue = (kind: 'ENCLOSURE' | 'REACHABILITY' | 'SCALE' | 'DEMAND') => {
    if (kind === 'ENCLOSURE') {
      setActiveTool('WALL');
      if (liveAnalysis.breachCell) {
        setFocusIssue({
          gx: liveAnalysis.breachCell.gx,
          gz: liveAnalysis.breachCell.gz,
          label: 'Seal Perimeter Gap',
          nonce: Date.now(),
        });
      }
    } else if (kind === 'REACHABILITY') {
      setActiveTool(validation.exitCount === 0 ? 'EXIT' : 'ENTRY');
      if (liveAnalysis.unreachableCell) {
        setFocusIssue({
          gx: liveAnalysis.unreachableCell.gx,
          gz: liveAnalysis.unreachableCell.gz,
          label: validation.exitCount === 0 ? 'Place Door/Exit' : 'Connect Unreachable Entry',
          nonce: Date.now(),
        });
      }
    } else if (kind === 'SCALE') {
      scaleInputRef.current?.focus();
      scaleInputRef.current?.select();
    } else if (kind === 'DEMAND') {
      document.getElementById('cfe-max-crowd-input')?.focus();
    }
  };

  const pushUndoSnapshot = useCallback((snap: HistorySnapshot) => {
    setUndoStack((prev) => [...prev.slice(-(MAX_HISTORY - 1)), snap]);
    setRedoStack([]);
  }, []);

  const currentSnapshot = useCallback(
    (): HistorySnapshot => ({
      cells: new Uint8Array(grid.cells),
      crowdMask: new Uint8Array(crowdMask),
      cols: grid.cols,
      rows: grid.rows,
    }),
    [grid.cells, crowdMask, grid.cols, grid.rows]
  );

  // Sync venueName & widthMeters cleanly onto grid object
  useEffect(() => {
    setGrid((prev) => ({ ...prev, name: venueName, widthMeters }));
  }, [venueName, widthMeters]);

  // Live preview threshold / invert / noise cleanup directly on canvas while SensitivityRibbon is open
  useEffect(() => {
    if (!uploadRibbonOpen || !pendingUploadImg) return;
    const autoDetect = !invertTouchedRef.current;
    const parsed = parseBlueprintImageToGrid(pendingUploadImg, {
      threshold,
      widthMeters,
      name: venueName,
      invert: invertPolarity,
      autoDetectPolarity: autoDetect,
      noiseCleanup,
    });
    if (parsed.autoInverted && !invertTouchedRef.current) {
      invertTouchedRef.current = true;
      setInvertPolarity(true);
      setUploadToast('Auto-inverted dark blueprint');
    }
    setGrid(parsed);
    setCrowdMask(new Uint8Array(parsed.cols * parsed.rows));
  }, [uploadRibbonOpen, pendingUploadImg, threshold, invertPolarity, noiseCleanup]);

  const handleSelectPreset = (idx: number) => {
    const preset = VENUE_PRESETS[idx];
    const cloned = cloneVenueGrid(preset);
    pushUndoSnapshot(currentSnapshot());
    setSelectedPresetId(preset.id);
    setSavedVenueMeta(null, 1);
    setOriginalBlueprintDataUrl(null);
    setUploadRibbonOpen(false);
    setPendingUploadImg(null);
    setPendingUploadFile(null);
    setGrid(cloned);
    setCrowdMask(new Uint8Array(cloned.cols * cloned.rows));
    setVenueName(preset.name);
    setWidthMeters(preset.widthMeters);
  };

  const handleDownloadPresetPng = (idx: number) => {
    const preset = VENUE_PRESETS[idx];
    const url = renderPresetBlueprintPNG(preset);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${preset.id}-blueprint.png`;
    a.click();
  };

  const handleUploadedFile = useCallback(
    async (file: File) => {
      try {
        const cleanName = file.name.replace(/\.[^.]+$/, '');
        const img = await loadImageFromFile(file);
        setPreUploadSnapshot({
          grid: cloneVenueGrid(grid),
          crowdMask: new Uint8Array(crowdMask),
          name: venueName,
          presetId: selectedPresetId,
        });
        setSelectedPresetId(null);
        invertTouchedRef.current = false;
        setPendingUploadImg(img);
        setPendingUploadFile(file);
        setVenueName(cleanName);
        setThreshold(145);
        setInvertPolarity(false);
        setNoiseCleanup(true);
        setUploadToast(null);
        setUploadRibbonOpen(true);

        const reader = new FileReader();
        reader.onload = () => {
          if (typeof reader.result === 'string') {
            setOriginalBlueprintDataUrl(reader.result);
          }
        };
        reader.readAsDataURL(file);

        // Auto-detect dark blueprint polarity synchronously first so UI & server match
        const quickParsed = parseBlueprintImageToGrid(img, {
          threshold: 145,
          widthMeters,
          name: cleanName,
          invert: false,
          autoDetectPolarity: true,
          noiseCleanup: true,
        });
        if (quickParsed.autoInverted) {
          invertTouchedRef.current = true;
          setInvertPolarity(true);
          setUploadToast('Auto-inverted dark blueprint');
        }

        // Also refine with OpenCV backend if online
        void parseBlueprintOnServer(
          file,
          145,
          widthMeters,
          cleanName,
          quickParsed.autoInverted ? true : undefined
        ).then((srv) => {
          if (!srv) return;
          if (srv.autoInverted && !invertTouchedRef.current) {
            invertTouchedRef.current = true;
            setInvertPolarity(true);
            setUploadToast('Auto-inverted dark blueprint');
          }
          setGrid({
            id: `srv-${Date.now()}`,
            name: srv.name,
            cols: srv.cols,
            rows: srv.rows,
            widthMeters: srv.widthMeters,
            cells: new Uint8Array(srv.cells),
            exteriorMask: srv.exteriorMask
              ? new Uint8Array(srv.exteriorMask)
              : undefined,
            autoInverted: srv.autoInverted,
            theme: {
              mode: 'CUSTOM_IMAGE',
              pavementColor: srv.theme.pavementColor,
              buildingColor: srv.theme.buildingColor,
              rooftopColor: srv.theme.rooftopColor,
              floorTextureUrl: srv.theme.floorTextureUrl ?? undefined,
              cellColors: srv.theme.cellColors ? new Uint8Array(srv.theme.cellColors) : undefined,
            },
          });
          setCrowdMask(new Uint8Array(srv.cols * srv.rows));
        });
      } catch {
        // ignore invalid image files gracefully
      }
    },
    [grid, crowdMask, venueName, selectedPresetId, widthMeters, setOriginalBlueprintDataUrl]
  );

  const handleApplyCalibration = () => {
    if (preUploadSnapshot) {
      pushUndoSnapshot({
        cells: new Uint8Array(preUploadSnapshot.grid.cells),
        crowdMask: new Uint8Array(preUploadSnapshot.crowdMask),
        cols: preUploadSnapshot.grid.cols,
        rows: preUploadSnapshot.grid.rows,
      });
    }
    if (pendingUploadFile && noiseCleanup) {
      void parseBlueprintOnServer(
        pendingUploadFile,
        threshold,
        widthMeters,
        venueName,
        invertPolarity
      ).then((srv) => {
        if (!srv) return;
        setGrid((prev) => ({
          ...prev,
          cols: srv.cols,
          rows: srv.rows,
          cells: new Uint8Array(srv.cells),
          exteriorMask: srv.exteriorMask
            ? new Uint8Array(srv.exteriorMask)
            : prev.exteriorMask,
        }));
      });
    }
    setUploadRibbonOpen(false);
    setUploadToast(null);
    setPreUploadSnapshot(null);
  };

  const handleCancelCalibration = () => {
    if (preUploadSnapshot) {
      setGrid(preUploadSnapshot.grid);
      setCrowdMask(preUploadSnapshot.crowdMask);
      setVenueName(preUploadSnapshot.name);
      setSelectedPresetId(preUploadSnapshot.presetId);
    }
    setUploadRibbonOpen(false);
    setPendingUploadImg(null);
    setPendingUploadFile(null);
    setPreUploadSnapshot(null);
  };

  // Stroke-level painting & 30-step Undo/Redo handlers
  const handleBeginStroke = () => {
    if (!canUploadCustomBlueprint && activeTool !== 'SELECT' && activeTool !== 'MEASURE') {
      openUpgradeModal(
        'Upload Your Own Venue & Custom Wall Editing — Unlock with ₹399 Event Pass ($9) or ₹200/mo Pro.',
        'event_pass'
      );
      return;
    }
    strokeBaselineRef.current = currentSnapshot();
    strokeMutatedRef.current = false;
  };

  const handlePaintCells = useCallback(
    (coords: Array<{ gx: number; gz: number }>, toolOverride?: DrawTool) => {
      const tool = toolOverride ?? activeTool;
      if (tool === 'SELECT' || tool === 'MEASURE') return;
      if (!canUploadCustomBlueprint) return;
      setFocusIssue(null);
      setGrid((prevGrid) => {
        const nextCells = new Uint8Array(prevGrid.cells);
        let gridChanged = false;
        let nextMask: Uint8Array | null = null;

        for (const { gx, gz } of coords) {
          const idx = gz * prevGrid.cols + gx;
          if (tool === 'CROWD') {
            if (nextCells[idx] === CellType.FLOOR || nextCells[idx] === CellType.SPAWN || nextCells[idx] === CellType.TURNSTILE) {
              if (!nextMask) nextMask = new Uint8Array(crowdMask);
              if (nextMask[idx] !== 1) {
                nextMask[idx] = 1;
                strokeMutatedRef.current = true;
              }
            }
          } else {
            const target =
              tool === 'WALL'
                ? CellType.WALL
                : tool === 'ENTRY'
                ? CellType.SPAWN
                : tool === 'EXIT'
                ? CellType.EXIT
                : tool === 'BARRICADE'
                ? CellType.BARRICADE
                : tool === 'TURNSTILE'
                ? CellType.TURNSTILE
                : CellType.FLOOR;
            if (nextCells[idx] !== target) {
              nextCells[idx] = target;
              gridChanged = true;
              strokeMutatedRef.current = true;
            }
            if (crowdMask[idx] === 1) {
              if (!nextMask) nextMask = new Uint8Array(crowdMask);
              nextMask[idx] = 0;
              strokeMutatedRef.current = true;
            }
          }
        }

        if (nextMask) setCrowdMask(nextMask);
        if (gridChanged || nextMask) setStudioDirty(true);
        return gridChanged ? { ...prevGrid, cells: nextCells } : prevGrid;
      });
    },
    [activeTool, canUploadCustomBlueprint, crowdMask, setStudioDirty]
  );

  const handleEndStroke = () => {
    if (strokeBaselineRef.current && strokeMutatedRef.current) {
      pushUndoSnapshot(strokeBaselineRef.current);
    }
    strokeBaselineRef.current = null;
    strokeMutatedRef.current = false;
  };

  const handleUndo = useCallback(() => {
    setUndoStack((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      setRedoStack((r) => [...r.slice(-(MAX_HISTORY - 1)), currentSnapshot()]);
      setGrid((g) => ({
        ...g,
        cols: last.cols,
        rows: last.rows,
        cells: new Uint8Array(last.cells),
      }));
      setCrowdMask(new Uint8Array(last.crowdMask));
      return prev.slice(0, -1);
    });
  }, [currentSnapshot]);

  const handleRedo = useCallback(() => {
    setRedoStack((prev) => {
      if (prev.length === 0) return prev;
      const nxt = prev[prev.length - 1];
      setUndoStack((u) => [...u.slice(-(MAX_HISTORY - 1)), currentSnapshot()]);
      setGrid((g) => ({
        ...g,
        cols: nxt.cols,
        rows: nxt.rows,
        cells: new Uint8Array(nxt.cells),
      }));
      setCrowdMask(new Uint8Array(nxt.crowdMask));
      return prev.slice(0, -1);
    });
  }, [currentSnapshot]);

  // Clear menu operations (all undoable!)
  const handleClearType = (targetType: CellType) => {
    if (!canUploadCustomBlueprint) {
      openUpgradeModal(
        'Upload Your Own Venue & Custom Wall Editing — Unlock with ₹399 Event Pass ($9) or ₹200/mo Pro.',
        'event_pass'
      );
      return;
    }
    pushUndoSnapshot(currentSnapshot());
    setGrid((prev) => {
      const next = new Uint8Array(prev.cells);
      for (let i = 0; i < next.length; i++) {
        if (next[i] === targetType) next[i] = CellType.FLOOR;
      }
      return { ...prev, cells: next };
    });
  };

  const handleClearCrowd = () => {
    if (!canUploadCustomBlueprint) {
      openUpgradeModal(
        'Upload Your Own Venue & Custom Wall Editing — Unlock with ₹399 Event Pass ($9) or ₹200/mo Pro.',
        'event_pass'
      );
      return;
    }
    pushUndoSnapshot(currentSnapshot());
    setCrowdMask(new Uint8Array(grid.cols * grid.rows));
  };

  const handleResetBlankFloor = () => {
    if (!canUploadCustomBlueprint) {
      openUpgradeModal(
        'Upload Your Own Venue & Custom Wall Editing — Unlock with ₹399 Event Pass ($9) or ₹200/mo Pro.',
        'event_pass'
      );
      return;
    }
    pushUndoSnapshot(currentSnapshot());
    setGrid((prev) => {
      const next = new Uint8Array(prev.cols * prev.rows);
      for (let x = 0; x < prev.cols; x++) {
        next[x] = CellType.WALL;
        next[(prev.rows - 1) * prev.cols + x] = CellType.WALL;
      }
      for (let z = 0; z < prev.rows; z++) {
        next[z * prev.cols] = CellType.WALL;
        next[z * prev.cols + (prev.cols - 1)] = CellType.WALL;
      }
      return { ...prev, cells: next };
    });
    setCrowdMask(new Uint8Array(grid.cols * grid.rows));
  };

  const handleFillAllWalkableFloor = () => {
    pushUndoSnapshot(currentSnapshot());
    const extMask =
      grid.exteriorMask ?? computeExteriorVoidMask(grid.cells, grid.cols, grid.rows, true);
    const nextMask = new Uint8Array(grid.cols * grid.rows);
    for (let i = 0; i < grid.cells.length; i++) {
      if (extMask[i] === 1) continue;
      if (grid.cells[i] === CellType.FLOOR || grid.cells[i] === CellType.SPAWN) {
        nextMask[i] = 1;
      }
    }
    setCrowdMask(nextMask);
    setFlowScenario('AREA_CROWD');
  };

  // Keyboard shortcuts: 1-5 tools, [/] brush, Ctrl+Z / Ctrl+Shift+Z
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }
      if (e.key === 'v' || e.key === 'V') setActiveTool('SELECT');
      else if (e.key === '1') setActiveTool('WALL');
      else if (e.key === '2') setActiveTool('ERASE');
      else if (e.key === '3') setActiveTool('ENTRY');
      else if (e.key === '4') setActiveTool('EXIT');
      else if (e.key === '5') setActiveTool('CROWD');
      else if (e.key === '6') setActiveTool('BARRICADE');
      else if (e.key === '7') setActiveTool('TURNSTILE');
      else if (e.key === 'm' || e.key === 'M') setActiveTool('MEASURE');
      else if (e.key === '[') setBrushSize(1);
      else if (e.key === ']') setBrushSize(2);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleUndo, handleRedo]);

  // Live Pre-Flight Geometric Validation (Revision 2 §5.1)
  const validation: SetupValidationState = useMemo(() => {
    let entryCount = 0;
    let exitCount = 0;
    let barricadeCount = 0;
    let turnstileCount = 0;
    let crowdCellCount = 0;

    for (let i = 0; i < grid.cells.length; i++) {
      const c = grid.cells[i];
      if (c === CellType.SPAWN) entryCount++;
      else if (c === CellType.EXIT) exitCount++;
      else if (c === CellType.BARRICADE) barricadeCount++;
      else if (c === CellType.TURNSTILE) turnstileCount++;
      if (crowdMask[i] === 1) crowdCellCount++;
    }

    const totalFloorAreaM2 = liveAnalysis.totalFloorAreaM2;
    const walkableAreaM2 = liveAnalysis.walkableAreaM2;
    const estimatedPeakDensity = walkableAreaM2 > 0 ? maxCrowd / walkableAreaM2 : 0;

    let blockingReason: string | null = null;
    if (!liveAnalysis.perimeterEnclosed) {
      blockingReason = 'Seal perimeter wall breach (click Enclosure in footer to jump)';
    } else if (exitCount === 0) {
      blockingReason = 'Place at least 1 Door/Exit portal before launching';
    } else if (!liveAnalysis.allExitsReachable) {
      blockingReason = 'Connect unreachable Entry/Exit paths (click Exits in footer)';
    } else if (flowScenario === 'CONTINUOUS_INFLOW' && entryCount === 0) {
      blockingReason = 'Place at least 1 Entry portal for Continuous Inflow';
    } else if (!liveAnalysis.scaleCalibrated) {
      blockingReason = 'Calibrate Venue Width between 10m and 300m';
    } else if (maxCrowd < 10) {
      blockingReason = 'Set Max Envelope to at least 10 people';
    }

    return {
      isValid: blockingReason === null,
      entryCount,
      exitCount,
      crowdCellCount,
      barricadeCount,
      turnstileCount,
      totalFloorAreaM2,
      walkableAreaM2,
      estimatedPeakDensity,
      minThroat: liveAnalysis.minThroat,
      blockingReason,
    };
  }, [grid.cells, crowdMask, maxCrowd, flowScenario, liveAnalysis]);

  const handleSaveLayout = async () => {
    if (!canUploadCustomBlueprint) {
      openUpgradeModal(
        'Saving custom venue revisions & floorplans unlocks with ₹399 Event Pass ($9) or ₹200/mo Pro.',
        'event_pass'
      );
      return;
    }
    if (!user) {
      openAuthModal('STUDIO', 'Sign in to save calibrated venue revisions to your cloud archive.');
      return;
    }
    setSavingLayout(true);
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
      setStudioDirty(false);
      setJustSaved(true);
      setTimeout(() => setJustSaved(false), 2200);
    } finally {
      setSavingLayout(false);
    }
  };

  const handleLaunch = () => {
    if (!validation.isValid) return;
    setStudioDirty(false);
    useSimStore.setState({ asetTargetSec });
    let zoneBox: CrowdZoneRect | null = null;
    let maskToPass: Uint8Array | null = null;

    if (flowScenario === 'AREA_CROWD' && validation.crowdCellCount > 0) {
      let minX = grid.cols,
        maxX = -1,
        minZ = grid.rows,
        maxZ = -1;
      for (let z = 0; z < grid.rows; z++) {
        for (let x = 0; x < grid.cols; x++) {
          if (crowdMask[z * grid.cols + x] === 1) {
            minX = Math.min(minX, x);
            maxX = Math.max(maxX, x);
            minZ = Math.min(minZ, z);
            maxZ = Math.max(maxZ, z);
          }
        }
      }
      if (maxX >= minX) zoneBox = { x0: minX, z0: minZ, x1: maxX, z1: maxZ };
      maskToPass = new Uint8Array(crowdMask);
    }

    launchFromSetup(
      grid,
      [Math.min(minCrowd, maxCrowd), Math.max(minCrowd, maxCrowd)],
      arrivalRatePerMin,
      wavePattern === 'PULSE_BURST' ? 'BURST' : 'STEADY',
      flowScenario === 'AREA_CROWD' ? 'ZONE_EXIT_ONLY' : 'INFLOW',
      maxCrowd,
      zoneBox,
      maskToPass
    );
  };

  const revisionLabel = activeSavedVenueId
    ? `v${activeSavedVenueVersion} → v${activeSavedVenueVersion + 1}`
    : 'Draft';

  return (
    <div className="h-full min-h-0 w-full bg-concrete-stage text-[var(--text-primary)] flex flex-col">
      {/* Hidden File Input */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/svg+xml"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void handleUploadedFile(f);
          e.target.value = '';
        }}
      />

      {/* 52px Top Workbench Bar */}
      <WorkbenchHeader
        venueName={venueName}
        onVenueNameChange={setVenueName}
        revisionLabel={revisionLabel}
        selectedPresetId={selectedPresetId}
        onSelectPreset={handleSelectPreset}
        onDownloadPresetPng={handleDownloadPresetPng}
        onTriggerUpload={() => {
          if (!canUploadCustomBlueprint) {
            openUpgradeModal(
              'Upload Your Own Venue — Unlock custom blueprints with ₹399 Event Pass ($9) or ₹200/mo Pro.',
              'event_pass'
            );
            return;
          }
          if (!user) {
            openAuthModal('STUDIO', 'Sign in to upload and trace custom blueprints.');
            return;
          }
          fileInputRef.current?.click();
        }}
        onOpenImportWizard={() => {
          if (!canUploadCustomBlueprint) {
            openUpgradeModal(
              'Upload Your Own Venue — Unlock custom blueprints with ₹399 Event Pass ($9) or ₹200/mo Pro.',
              'event_pass'
            );
            return;
          }
          if (!user) {
            openAuthModal('STUDIO', 'Sign in to upload and trace custom blueprints.');
            return;
          }
          setWizardOpen(true);
        }}
        onBackToLanding={() => setPage('VENUES')}
        onSaveLayout={handleSaveLayout}
        savingLayout={savingLayout}
        justSaved={justSaved}
        isSignedIn={Boolean(user)}
        onOpenMyVenues={() => (user ? setPage('VENUES') : openAuthModal())}
      />

      {/* Split CAD Studio Workspace */}
      <div className="flex-1 min-h-0 flex flex-col xl:flex-row relative">
        {/* Compact < 1280px Inspector Toggle + Phone Authoring Guard (§5) */}
        <div className="xl:hidden shrink-0 px-3 pt-2 flex flex-wrap items-center justify-between gap-2">
          <div className="md:hidden text-xs text-[var(--thermal-warn)] bg-[#D99B26]/12 border border-[#D99B26]/40 rounded-[4px] px-2.5 py-1.5 w-full">
            Full CAD wall drawing requires ≥ 768px viewport. Viewing plan below — use Launch 3D Twin or Inspector to run scenarios.
          </div>
          <div className="flex items-center justify-between w-full gap-2">
            <button
              type="button"
              onClick={() => setMobileInspectorOpen(true)}
              className="h-8 px-3 rounded-[4px] well-concrete text-xs font-medium text-[var(--text-primary)]"
            >
              Properties &amp; Preflight
            </button>
            <button
              type="button"
              disabled={!validation.isValid}
              onClick={handleLaunch}
              className="h-8 px-3 rounded-[4px] action-primary text-xs font-semibold disabled:opacity-40"
            >
              Launch 3D Twin →
            </button>
          </div>
        </div>

        {/* Center-Left Drafting Area (>65% desktop width) */}
        <main className="relative flex-1 min-w-0 min-h-0 p-3 lg:p-4 hidden sm:flex flex-col items-center gap-2.5 overflow-hidden">
          {uploadToast && (
            <div className="px-3 py-1.5 rounded border border-[var(--thermal-safe)]/50 well-concrete text-[11px] font-mono text-[var(--thermal-safe)] flex items-center gap-2 shrink-0">
              <span>{uploadToast}</span>
              <button
                type="button"
                onClick={() => setUploadToast(null)}
                className="text-[var(--text-muted)] hover:text-[var(--text-primary)] transition"
                aria-label="Dismiss notification"
              >
                ×
              </button>
            </div>
          )}

          {uploadRibbonOpen && (
            <SensitivityRibbon
              threshold={threshold}
              onThresholdChange={setThreshold}
              invert={invertPolarity}
              onInvertToggle={() => {
                invertTouchedRef.current = true;
                setInvertPolarity((v) => !v);
              }}
              noiseCleanup={noiseCleanup}
              onNoiseCleanupToggle={() => setNoiseCleanup((v) => !v)}
              onApply={handleApplyCalibration}
              onCancel={handleCancelCalibration}
            />
          )}

          <FloatingCadToolbar
            activeTool={activeTool}
            onSelectTool={setActiveTool}
            brushSize={brushSize}
            onBrushSizeChange={setBrushSize}
            canUndo={undoStack.length > 0}
            canRedo={redoStack.length > 0}
            onUndo={handleUndo}
            onRedo={handleRedo}
            onClearEntries={() => handleClearType(CellType.SPAWN)}
            onClearExits={() => handleClearType(CellType.EXIT)}
            onClearCrowd={handleClearCrowd}
            onResetBlank={handleResetBlankFloor}
          />

          <BlueprintCanvas
            grid={grid}
            crowdMask={crowdMask}
            sourceImg={uploadRibbonOpen ? pendingUploadImg : null}
            activeTool={activeTool}
            brushSize={brushSize}
            validation={validation}
            liveAnalysis={liveAnalysis}
            showWalkableOverlay={showWalkableOverlay}
            onToggleWalkableOverlay={() => setShowWalkableOverlay((v) => !v)}
            focusIssue={focusIssue}
            demandValid={maxCrowd >= 10}
            onFixPreflightIssue={handleFixPreflightIssue}
            onSelectTool={setActiveTool}
            onBeginStroke={handleBeginStroke}
            onPaintCells={handlePaintCells}
            onEndStroke={handleEndStroke}
            onDropFile={(f) => {
              if (!canUploadCustomBlueprint) {
                openUpgradeModal(
                  'Upload Your Own Venue — Unlock custom blueprints with ₹399 Event Pass ($9) or ₹200/mo Pro.',
                  'event_pass'
                );
                return;
              }
              if (!user) {
                openAuthModal('STUDIO', 'Sign in to upload and trace custom blueprints.');
                return;
              }
              void handleUploadedFile(f);
            }}
          />

          <StudioMassingPreviewPiP grid={grid} onLaunchTwin={handleLaunch} />
        </main>

        {/* Phone (<640px) Clean Read-Only Floorplan Summary Card */}
        <main className="sm:hidden flex-1 overflow-y-auto p-3 space-y-3">
          <div className="rounded-[4px] panel-concrete p-4 space-y-2 text-xs">
            <div className="font-semibold text-[var(--text-primary)]">{venueName}</div>
            <div className="font-mono text-[var(--text-secondary)]">
              Walkable: {formatArea(liveAnalysis.walkableAreaM2, unitSystem)} · Min Throat:{' '}
              {liveAnalysis.minThroat ? formatLength(liveAnalysis.minThroat.minThroatMeters, unitSystem, 1) : 'Open'} ·{' '}
              Exits: {validation.exitCount}
            </div>
            {!validation.isValid && (
              <div className="p-2 rounded-[2px] bg-[var(--status-fail-bg)] text-[var(--status-fail)]">
                Blocking: {validation.blockingReason}
              </div>
            )}
          </div>
        </main>

        {/* Continuous 320px Right Inspector Rail + Collapsible Drawer (<1280px) */}
        <SetupInspectorRail
          cols={grid.cols}
          rows={grid.rows}
          widthMeters={widthMeters}
          onWidthMetersChange={setWidthMeters}
          asetTargetSec={asetTargetSec}
          onAsetTargetChange={setAsetTargetSec}
          minCrowd={minCrowd}
          maxCrowd={maxCrowd}
          onMinCrowdChange={setMinCrowd}
          onMaxCrowdChange={setMaxCrowd}
          flowScenario={flowScenario}
          onFlowScenarioChange={setFlowScenario}
          arrivalRatePerMin={arrivalRatePerMin}
          onArrivalRateChange={setArrivalRatePerMin}
          wavePattern={wavePattern}
          onWavePatternChange={setWavePattern}
          onFillAllWalkableFloor={handleFillAllWalkableFloor}
          onSelectTool={setActiveTool}
          validation={validation}
          liveAnalysis={liveAnalysis}
          scaleInputRef={scaleInputRef}
          mobileOpen={mobileInspectorOpen}
          onCloseMobile={() => setMobileInspectorOpen(false)}
          onLaunch={handleLaunch}
        />
      </div>

      <ImportWizardModal
        open={wizardOpen}
        initialWidthMeters={widthMeters}
        onClose={() => setWizardOpen(false)}
        onComplete={({ grid: importedGrid, widthMeters: wMeters, dataUrl, profile, launchNow }) => {
          setWizardOpen(false);
          setGrid(importedGrid);
          setCrowdMask(new Uint8Array(importedGrid.cols * importedGrid.rows));
          setVenueName(importedGrid.name);
          setWidthMeters(wMeters);
          setMinCrowd(profile.min);
          setMaxCrowd(profile.max);
          setArrivalRatePerMin(profile.rate);
          if (dataUrl) setOriginalBlueprintDataUrl(dataUrl);
          createCustomProject({
            name: importedGrid.name,
            industry: 'Transit',
            widthMeters: wMeters,
            cols: importedGrid.cols,
            rows: importedGrid.rows,
          });
          if (launchNow) {
            launchFromSetup(
              importedGrid,
              [profile.min, profile.max],
              profile.rate,
              'STEADY',
              'INFLOW',
              profile.max
            );
          }
        }}
      />
    </div>
  );
}
