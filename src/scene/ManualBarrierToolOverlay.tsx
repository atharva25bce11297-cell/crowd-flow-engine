import { Html } from '@react-three/drei';
import { ThreeEvent } from '@react-three/fiber';
import { useEffect, useState } from 'react';
import { HARDWARE_CATALOG, isHardwareSafeAtDensity } from '../constants/hardwareCatalog';
import { simEngine, useSimStore } from '../store/useSimStore';
import { CellType } from '../types';
import { gridToWorldX, gridToWorldZ, worldToGridX, worldToGridZ } from './coords';

/**
 * Interactive Floor-Plane Modular Barrier Placement Overlay:
 * Click walkable floor to snap real modular hardware (`2.0m Steel`, `1.5m Water`, `2.0m Stanchion`, `Marshal`),
 * press `R` to cycle orientation `0° / 30° / 45° / 90°`, `Esc` to exit tool.
 */
export function ManualBarrierToolOverlay() {
  const viewportTool = useSimStore((s) => s.viewportTool);
  const selectedManualHardware = useSimStore((s) => s.selectedManualHardware);
  const manualBarrierAngleDeg = useSimStore((s) => s.manualBarrierAngleDeg);
  const setViewportTool = useSimStore((s) => s.setViewportTool);
  const cycleManualBarrierAngle = useSimStore((s) => s.cycleManualBarrierAngle);
  const placeCustomModularHardwareAt = useSimStore((s) => s.placeCustomModularHardwareAt);

  const [hoverPt, setHoverPt] = useState<{ wx: number; wz: number } | null>(null);

  const isPlaceMode = viewportTool === 'PLACE_CUSTOM_BARRIER';

  useEffect(() => {
    if (!isPlaceMode) {
      setHoverPt(null);
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'r' || e.key === 'R') {
        e.preventDefault();
        cycleManualBarrierAngle();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        setViewportTool('ORBIT');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isPlaceMode, cycleManualBarrierAngle, setViewportTool]);

  if (!isPlaceMode) return null;

  const { cols, rows, cells, widthMeters } = simEngine.grid;
  const cellMeters = widthMeters / Math.max(1, cols);
  const spec = HARDWARE_CATALOG[selectedManualHardware];
  const worldSpan = Math.max(0.8, (spec.unitLengthM || 0.8) / Math.max(0.25, cellMeters));
  const yawRad = -((90 + manualBarrierAngleDeg) * Math.PI) / 180;

  let ghostWalkable = false;
  let ghostSafe = true;
  let localDensity = 0;
  let snapWx = 0;
  let snapWz = 0;

  if (hoverPt) {
    const gx = Math.max(2, Math.min(cols - 3, worldToGridX(hoverPt.wx, cols)));
    const gz = Math.max(2, Math.min(rows - 3, worldToGridZ(hoverPt.wz, rows)));
    const idx = gz * cols + gx;
    ghostWalkable = cells[idx] === CellType.FLOOR;
    localDensity = simEngine.densityGrid[idx] ?? 0;
    ghostSafe = isHardwareSafeAtDensity(selectedManualHardware, localDensity);
    snapWx = gridToWorldX(gx + 0.5, cols);
    snapWz = gridToWorldZ(gz + 0.5, rows);
  }

  const ghostColor = !ghostWalkable || !ghostSafe ? '#E85D2A' : '#2E6F5E';

  const handlePointerMove = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    setHoverPt({ wx: e.point.x, wz: e.point.z });
  };

  const handleClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    placeCustomModularHardwareAt(e.point.x, e.point.z);
  };

  return (
    <group>
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, 0.18, 0]}
        onPointerMove={handlePointerMove}
        onPointerOut={() => setHoverPt(null)}
        onClick={handleClick}
      >
        <planeGeometry args={[cols + 36, rows + 36]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>

      {hoverPt && (
        <group position={[snapWx, 0.45, snapWz]} rotation={[0, yawRad, 0]}>
          {selectedManualHardware === 'directional_marshal' ? (
            <mesh>
              <cylinderGeometry args={[0.35, 0.35, 0.9, 16]} />
              <meshBasicMaterial color={ghostColor} transparent opacity={0.78} />
            </mesh>
          ) : (
            <mesh>
              <boxGeometry args={[worldSpan, 0.85, 0.42]} />
              <meshBasicMaterial color={ghostColor} transparent opacity={0.75} />
            </mesh>
          )}

          <Html position={[0, 1.0, 0]} center distanceFactor={36}>
            <div className="pointer-events-none px-2 py-0.5 rounded-[3px] bg-[var(--bg-panel-solid)] border border-[var(--border-strong)] text-[10px] font-mono whitespace-nowrap shadow-md text-[var(--text-primary)]">
              {spec.shortName} · {manualBarrierAngleDeg}°
              {!ghostWalkable
                ? ' · Blocked'
                : !ghostSafe
                ? ` · ⚠ Tip-Over (${localDensity.toFixed(1)} ppl/m²)`
                : ' · Click to Place (R Rotate)'}
            </div>
          </Html>
        </group>
      )}
    </group>
  );
}
