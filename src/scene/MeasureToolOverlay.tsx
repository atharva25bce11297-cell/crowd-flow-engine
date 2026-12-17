import { Html } from '@react-three/drei';
import { ThreeEvent } from '@react-three/fiber';
import { useEffect, useMemo, useState } from 'react';
import * as THREE from 'three';
import { simEngine, useSimStore } from '../store/useSimStore';
import { formatLength } from '../utils/units';

/**
 * Autodesk Forma-style Interactive Floor-Plane Measure Tool (hotkey M, Esc to clear):
 * Click Point A -> live rubber-band dimension line -> Click Point B to lock architectural readout.
 */
export function MeasureToolOverlay() {
  const viewportTool = useSimStore((s) => s.viewportTool);
  const unitSystem = useSimStore((s) => s.unitSystem);
  const uiTheme = useSimStore((s) => s.uiTheme);
  const measurePoints = useSimStore((s) => s.measurePoints);
  const setMeasurePoints = useSimStore((s) => s.setMeasurePoints);
  const clearMeasurePoints = useSimStore((s) => s.clearMeasurePoints);
  const setViewportTool = useSimStore((s) => s.setViewportTool);
  const gridVersion = useSimStore((s) => s.gridVersion);

  const [hoverPt, setHoverPt] = useState<{ wx: number; wz: number } | null>(null);

  const isMeasureMode = viewportTool === 'MEASURE';
  const isDark = uiTheme === 'dark';

  // Esc clears measurement cleanly (and exits Measure mode if already clear)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      const st = useSimStore.getState();
      if (st.measurePoints.a || st.measurePoints.b) {
        e.stopPropagation();
        clearMeasurePoints();
        setHoverPt(null);
      } else if (st.viewportTool === 'MEASURE') {
        setViewportTool('ORBIT');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [clearMeasurePoints, setViewportTool]);

  const { cols, rows, widthMeters } = simEngine.grid;
  const metersPerCell = widthMeters / Math.max(1, cols);

  const activeA = measurePoints.a;
  const activeB = measurePoints.b ?? (isMeasureMode && activeA ? hoverPt : null);

  const lineGeo = useMemo(() => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(18), 3));
    return geo;
  }, []);

  useEffect(() => () => lineGeo.dispose(), [lineGeo]);

  const metrics = useMemo(() => {
    if (!activeA || !activeB) return null;
    const dx = activeB.wx - activeA.wx;
    const dz = activeB.wz - activeA.wz;
    const worldLen = Math.hypot(dx, dz);
    const distMeters = worldLen * metersPerCell;
    const midX = (activeA.wx + activeB.wx) * 0.5;
    const midZ = (activeA.wz + activeB.wz) * 0.5;

    // Perpendicular unit vector for architectural end ticks
    const tickHalf = 0.55;
    const ux = worldLen > 1e-4 ? -dz / worldLen : 0;
    const uz = worldLen > 1e-4 ? dx / worldLen : 1;

    const attr = lineGeo.getAttribute('position') as THREE.BufferAttribute;
    const y = 0.14;
    // Main dimension line (0..1)
    attr.setXYZ(0, activeA.wx, y, activeA.wz);
    attr.setXYZ(1, activeB.wx, y, activeB.wz);
    // Start end tick (2..3)
    attr.setXYZ(2, activeA.wx - ux * tickHalf, y, activeA.wz - uz * tickHalf);
    attr.setXYZ(3, activeA.wx + ux * tickHalf, y, activeA.wz + uz * tickHalf);
    // End tick (4..5)
    attr.setXYZ(4, activeB.wx - ux * tickHalf, y, activeB.wz - uz * tickHalf);
    attr.setXYZ(5, activeB.wx + ux * tickHalf, y, activeB.wz + uz * tickHalf);
    attr.needsUpdate = true;
    lineGeo.computeBoundingSphere();

    return {
      distMeters,
      midX,
      midZ,
      worldLen,
    };
  }, [activeA, activeB, metersPerCell, lineGeo, gridVersion]);

  const handlePointerMove = (e: ThreeEvent<PointerEvent>) => {
    if (!isMeasureMode) return;
    e.stopPropagation();
    setHoverPt({ wx: e.point.x, wz: e.point.z });
  };

  const handlePointerClick = (e: ThreeEvent<MouseEvent>) => {
    if (!isMeasureMode) return;
    e.stopPropagation();
    const pt = { wx: e.point.x, wz: e.point.z };
    if (!measurePoints.a || measurePoints.b) {
      // Click 1 or Click 3: begin new measurement from Point A
      setMeasurePoints(pt, null);
    } else {
      // Click 2: lock Point B
      setMeasurePoints(measurePoints.a, pt);
    }
  };

  const lineColor = isDark ? '#2DD4BF' : '#0F766E';
  const anchorColor = '#E85D2A';

  return (
    <group>
      {/* Floor-plane raycast catcher when Measure tool is active */}
      {isMeasureMode && (
        <mesh
          rotation={[-Math.PI / 2, 0, 0]}
          position={[0, 0.17, 0]}
          onPointerMove={handlePointerMove}
          onPointerOut={() => setHoverPt(null)}
          onClick={handlePointerClick}
        >
          <planeGeometry args={[cols + 36, rows + 36]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
      )}

      {/* Hover Reticle when awaiting Point A */}
      {isMeasureMode && hoverPt && !activeA && (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[hoverPt.wx, 0.14, hoverPt.wz]}>
          <ringGeometry args={[0.24, 0.36, 20]} />
          <meshBasicMaterial color={lineColor} side={THREE.DoubleSide} />
        </mesh>
      )}

      {/* Point A marker */}
      {activeA && (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[activeA.wx, 0.145, activeA.wz]}>
          <circleGeometry args={[0.22, 20]} />
          <meshBasicMaterial color={anchorColor} side={THREE.DoubleSide} />
        </mesh>
      )}

      {/* Point B marker */}
      {activeB && (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[activeB.wx, 0.145, activeB.wz]}>
          <circleGeometry args={[0.22, 20]} />
          <meshBasicMaterial color={measurePoints.b ? anchorColor : lineColor} side={THREE.DoubleSide} />
        </mesh>
      )}

      {/* Architectural dimension line + end ticks */}
      {metrics && (
        <>
          <lineSegments geometry={lineGeo}>
            <lineBasicMaterial color={lineColor} />
          </lineSegments>

          <Html
            position={[metrics.midX, 0.45, metrics.midZ]}
            center
            distanceFactor={38}
          >
            <div className="pointer-events-none px-2 py-0.5 rounded-[3px] bg-[var(--bg-panel-solid)] border border-[var(--thermal-safe)] text-[var(--text-primary)] text-[11px] font-mono font-semibold whitespace-nowrap tabular-nums shadow-md flex items-center gap-1.5">
              <span>{formatLength(metrics.distMeters, unitSystem, 1)}</span>
              {!measurePoints.b && (
                <span className="text-[9.5px] font-normal text-[var(--text-muted)]">
                  Click B
                </span>
              )}
            </div>
          </Html>
        </>
      )}
    </group>
  );
}
